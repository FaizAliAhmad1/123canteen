-- Migration 10: Phase 7 Student Cart Validation, Dynamic Pickup Slots, and Enhanced Order Placement

-- 1. Student cart validation RPC (revalidates prices, stock, availability, archival, category & canteen state without exposing raw inventory counts)
create or replace function public.validate_student_cart(
  p_canteen_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile record;
  v_canteen record;
  v_settings record;
  v_tz text;
  v_local_now timestamp;
  v_local_time time;
  v_effective_open boolean := false;
  v_status_reason text := 'settings_missing';
  v_items_json jsonb := '[]'::jsonb;
  v_total_amount numeric(10, 2) := 0;
  v_total_quantity integer := 0;
  v_has_blocking_issues boolean := false;
  v_has_price_changes boolean := false;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  select p.id, p.college_id, p.role
  into v_profile
  from public.profiles p
  where p.id = v_user_id;

  if not found or v_profile.role <> 'student' then
    raise exception 'Only students with completed onboarding can validate a cart'
      using errcode = '42501';
  end if;

  select c.id, c.name, c.college_id, c.is_active, col.name as college_name, col.is_active as college_active
  into v_canteen
  from public.canteens c
  join public.colleges col on col.id = c.college_id
  where c.id = p_canteen_id;

  if not found or not v_canteen.is_active or not v_canteen.college_active or v_canteen.college_id <> v_profile.college_id then
    raise exception 'You are not authorized to access this canteen' using errcode = '42501';
  end if;

  select
    cs.id,
    cs.is_accepting_orders,
    cs.ordering_start_time,
    cs.ordering_end_time,
    cs.pickup_start_time,
    cs.pickup_end_time,
    cs.max_orders_per_slot,
    cs.slot_duration_minutes,
    cs.timezone
  into v_settings
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id;

  v_tz := coalesce(nullif(trim(v_settings.timezone), ''), 'Asia/Kolkata');
  v_local_now := pg_catalog.timezone(v_tz, pg_catalog.now());
  v_local_time := v_local_now::time;

  if v_settings.id is null then
    v_effective_open := false;
    v_status_reason := 'settings_missing';
  elsif not v_settings.is_accepting_orders then
    v_effective_open := false;
    v_status_reason := 'paused_manually';
  elsif v_local_time < v_settings.ordering_start_time or v_local_time > v_settings.ordering_end_time then
    v_effective_open := false;
    v_status_reason := 'outside_ordering_hours';
  else
    v_effective_open := true;
    v_status_reason := 'open';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Cart items must be a JSON array' using errcode = '22023';
  end if;

  if jsonb_array_length(p_items) > 0 then
    if exists (
      select 1
      from jsonb_array_elements(p_items) as elem
      where (elem->>'menu_item_id') is null
         or (elem->>'menu_item_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or (elem->>'quantity') is null
         or (elem->>'quantity') !~ '^[0-9]+$'
         or (elem->>'quantity')::integer <= 0
         or (
           (elem ? 'expected_unit_price')
           and (elem->'expected_unit_price') <> 'null'::jsonb
           and (
             (elem->>'expected_unit_price') !~ '^[0-9]+(\.[0-9]{1,2})?$'
             or (elem->>'expected_unit_price')::numeric < 0
           )
         )
    ) then
      raise exception 'Each cart item requires a valid menu_item_id and positive integer quantity'
        using errcode = '22023';
    end if;

    with req as (
      select
        (elem->>'menu_item_id')::uuid as menu_item_id,
        sum((elem->>'quantity')::integer)::integer as requested_quantity,
        max(
          case
            when (elem ? 'expected_unit_price') and (elem->'expected_unit_price') <> 'null'::jsonb
              then round((elem->>'expected_unit_price')::numeric, 2)
            else null
          end
        ) as expected_unit_price,
        min(ord)::integer as first_pos
      from jsonb_array_elements(p_items) with ordinality as t(elem, ord)
      group by (elem->>'menu_item_id')::uuid
    ),
    evaluated as (
      select
        req.first_pos,
        req.menu_item_id,
        req.requested_quantity,
        req.expected_unit_price,
        mi.name as db_name,
        mi.image_url as db_image_url,
        mi.price as db_price,
        mc.name as category_name,
        case
          when mi.id is null or mi.canteen_id <> p_canteen_id then 'unavailable'
          when mi.is_archived then 'unavailable'
          when not mc.is_active then 'unavailable'
          when not mi.is_available then 'unavailable'
          when mi.stock_quantity <= 0 then 'unavailable'
          when mi.stock_quantity < req.requested_quantity then 'insufficient_stock'
          when req.expected_unit_price is not null and mi.price <> req.expected_unit_price then 'price_changed'
          else 'ok'
        end as status,
        case
          when mi.id is null or mi.canteen_id <> p_canteen_id then 'not_found'
          when mi.is_archived then 'archived'
          when not mc.is_active then 'category_inactive'
          when not mi.is_available then 'manually_unavailable'
          when mi.stock_quantity <= 0 then 'out_of_stock'
          when mi.stock_quantity < req.requested_quantity then 'insufficient_stock'
          when req.expected_unit_price is not null and mi.price <> req.expected_unit_price then 'price_changed'
          else 'ok'
        end as reason,
        case
          when mi.id is not null
            and mi.canteen_id = p_canteen_id
            and not mi.is_archived
            and mc.is_active
            and mi.is_available
            and mi.stock_quantity > 0
            and mi.stock_quantity < req.requested_quantity
            then mi.stock_quantity
          else null::integer
        end as max_allowed_quantity,
        case
          when mi.id is not null
            and mi.canteen_id = p_canteen_id
            and not mi.is_archived
            and mc.is_active
            and mi.is_available
            and mi.stock_quantity > 0
            then mi.price
          else null::numeric(10, 2)
        end as current_price
      from req
      left join public.menu_items mi on mi.id = req.menu_item_id
      left join public.menu_categories mc on mc.id = mi.category_id and mc.canteen_id = mi.canteen_id
    )
    select
      coalesce(
        jsonb_agg(
          jsonb_build_object(
            'menu_item_id', e.menu_item_id,
            'name', e.db_name,
            'category_name', e.category_name,
            'image_url', e.db_image_url,
            'requested_quantity', e.requested_quantity,
            'expected_unit_price', e.expected_unit_price,
            'current_price', e.current_price,
            'status', e.status,
            'reason', e.reason,
            'max_allowed_quantity', e.max_allowed_quantity,
            'effective_quantity',
              case
                when e.status in ('ok', 'price_changed') then e.requested_quantity
                when e.status = 'insufficient_stock' then coalesce(e.max_allowed_quantity, 0)
                else 0
              end,
            'line_subtotal',
              case
                when e.status in ('ok', 'price_changed') and e.current_price is not null
                  then round(e.current_price * e.requested_quantity, 2)
                when e.status = 'insufficient_stock' and e.current_price is not null and e.max_allowed_quantity is not null
                  then round(e.current_price * e.max_allowed_quantity, 2)
                else 0::numeric(10, 2)
              end
          )
          order by e.first_pos asc
        ),
        '[]'::jsonb
      ),
      coalesce(
        sum(
          case
            when e.status in ('ok', 'price_changed') and e.current_price is not null
              then round(e.current_price * e.requested_quantity, 2)
            else 0::numeric(10, 2)
          end
        ),
        0
      )::numeric(10, 2),
      coalesce(
        sum(
          case
            when e.status in ('ok', 'price_changed') then e.requested_quantity
            else 0
          end
        ),
        0
      )::integer,
      coalesce(bool_or(e.status in ('unavailable', 'insufficient_stock')), false),
      coalesce(bool_or(e.status = 'price_changed'), false)
    into
      v_items_json,
      v_total_amount,
      v_total_quantity,
      v_has_blocking_issues,
      v_has_price_changes
    from evaluated e;
  end if;

  return jsonb_build_object(
    'canteen', jsonb_build_object(
      'id', v_canteen.id,
      'name', v_canteen.name,
      'college_name', v_canteen.college_name
    ),
    'operational_status', jsonb_build_object(
      'configured', v_settings.id is not null,
      'is_accepting_orders', coalesce(v_settings.is_accepting_orders, false),
      'effective_accepting_orders', v_effective_open,
      'reason', v_status_reason,
      'ordering_start_time', v_settings.ordering_start_time,
      'ordering_end_time', v_settings.ordering_end_time,
      'pickup_start_time', v_settings.pickup_start_time,
      'pickup_end_time', v_settings.pickup_end_time,
      'timezone', v_tz
    ),
    'items', v_items_json,
    'total_amount', v_total_amount,
    'total_quantity', v_total_quantity,
    'has_blocking_issues', v_has_blocking_issues,
    'has_price_changes', v_has_price_changes
  );
end;
$$;

revoke all on function public.validate_student_cart(uuid, jsonb) from public, anon;
grant execute on function public.validate_student_cart(uuid, jsonb) to authenticated;

-- 2. Dynamic pickup time slot availability RPC (aggregated capacity only; zero other-student PII)
create or replace function public.get_student_pickup_slots(p_canteen_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile record;
  v_canteen record;
  v_settings record;
  v_tz text;
  v_local_now timestamp;
  v_local_today date;
  v_local_time time;
  v_effective_open boolean := false;
  v_status_reason text := 'settings_missing';
  v_pickup_start_ts timestamp;
  v_pickup_end_ts timestamp;
  v_slots jsonb := '[]'::jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  select p.id, p.college_id, p.role
  into v_profile
  from public.profiles p
  where p.id = v_user_id;

  if not found or v_profile.role <> 'student' then
    raise exception 'Only students with completed onboarding can view pickup slots'
      using errcode = '42501';
  end if;

  select c.id, c.name, c.college_id, c.is_active, col.is_active as college_active
  into v_canteen
  from public.canteens c
  join public.colleges col on col.id = c.college_id
  where c.id = p_canteen_id;

  if not found or not v_canteen.is_active or not v_canteen.college_active or v_canteen.college_id <> v_profile.college_id then
    raise exception 'You are not authorized to access this canteen' using errcode = '42501';
  end if;

  select
    cs.id,
    cs.is_accepting_orders,
    cs.ordering_start_time,
    cs.ordering_end_time,
    cs.pickup_start_time,
    cs.pickup_end_time,
    cs.max_orders_per_slot,
    cs.slot_duration_minutes,
    cs.timezone
  into v_settings
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id;

  v_tz := coalesce(nullif(trim(v_settings.timezone), ''), 'Asia/Kolkata');
  v_local_now := pg_catalog.timezone(v_tz, pg_catalog.now());
  v_local_today := v_local_now::date;
  v_local_time := v_local_now::time;

  if v_settings.id is null then
    v_effective_open := false;
    v_status_reason := 'settings_missing';
  elsif not v_settings.is_accepting_orders then
    v_effective_open := false;
    v_status_reason := 'paused_manually';
  elsif v_local_time < v_settings.ordering_start_time or v_local_time > v_settings.ordering_end_time then
    v_effective_open := false;
    v_status_reason := 'outside_ordering_hours';
  else
    v_effective_open := true;
    v_status_reason := 'open';
  end if;

  if v_settings.id is not null then
    v_pickup_start_ts := v_local_today::timestamp + v_settings.pickup_start_time;
    v_pickup_end_ts := v_local_today::timestamp + v_settings.pickup_end_time;

    with raw_slots as (
      select
        gs as slot_index,
        v_pickup_start_ts + pg_catalog.make_interval(mins => gs * v_settings.slot_duration_minutes) as local_start,
        least(
          v_pickup_end_ts,
          v_pickup_start_ts + pg_catalog.make_interval(mins => (gs + 1) * v_settings.slot_duration_minutes)
        ) as local_end
      from pg_catalog.generate_series(
        0,
        greatest(
          0,
          floor(
            extract(epoch from (v_pickup_end_ts - v_pickup_start_ts))
            / (v_settings.slot_duration_minutes * 60.0)
          )::integer
        )
      ) as gs
      where v_pickup_start_ts + pg_catalog.make_interval(mins => gs * v_settings.slot_duration_minutes) < v_pickup_end_ts
    ),
    utc_slots as (
      select
        rs.slot_index,
        rs.local_start,
        rs.local_end,
        (rs.local_start AT TIME ZONE v_tz) as slot_start,
        (rs.local_end AT TIME ZONE v_tz) as slot_end
      from raw_slots rs
      where (rs.local_end - rs.local_start) >= interval '1 minute'
    ),
    slot_usage as (
      select
        us.slot_index,
        us.slot_start,
        us.slot_end,
        count(o.id)::integer as booked_count
      from utc_slots us
      left join public.orders o
        on o.canteen_id = p_canteen_id
       and o.requested_pickup_time >= us.slot_start
       and o.requested_pickup_time < us.slot_end
       and o.order_status not in ('cancelled', 'rejected')
      where us.slot_start > pg_catalog.now()
      group by us.slot_index, us.slot_start, us.slot_end
      order by us.slot_index asc
    )
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'slot_start', su.slot_start,
          'slot_end', su.slot_end,
          'is_full', (su.booked_count >= v_settings.max_orders_per_slot),
          'is_available', (su.booked_count < v_settings.max_orders_per_slot)
        )
        order by su.slot_start asc
      ),
      '[]'::jsonb
    )
    into v_slots
    from slot_usage su;
  end if;

  return jsonb_build_object(
    'operational_status', jsonb_build_object(
      'configured', v_settings.id is not null,
      'is_accepting_orders', coalesce(v_settings.is_accepting_orders, false),
      'effective_accepting_orders', v_effective_open,
      'reason', v_status_reason,
      'ordering_start_time', v_settings.ordering_start_time,
      'ordering_end_time', v_settings.ordering_end_time,
      'pickup_start_time', v_settings.pickup_start_time,
      'pickup_end_time', v_settings.pickup_end_time,
      'slot_duration_minutes', v_settings.slot_duration_minutes,
      'max_orders_per_slot', v_settings.max_orders_per_slot,
      'timezone', v_tz
    ),
    'slots', v_slots
  );
end;
$$;

revoke all on function public.get_student_pickup_slots(uuid) from public, anon;
grant execute on function public.get_student_pickup_slots(uuid) to authenticated;

-- 3. Upgrade place_order:
--    - Preserves Phase 2 single-transaction atomicity, deterministic row locking, token generation, & idempotency
--    - Adds anchored pickup slot bucket math matching get_student_pickup_slots
--    - Adds strict idempotency content check (rejects key reuse with different canteen, pickup time, items, or expected total)
--    - Adds confirmed price validation (expected_unit_price per item & optional p_expected_total)
drop function if exists public.place_order(uuid, timestamptz, text, jsonb);

create or replace function public.place_order(
  p_canteen_id uuid,
  p_requested_pickup_time timestamptz,
  p_idempotency_key text,
  p_items jsonb,
  p_expected_total numeric(10, 2) default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile record;
  v_canteen record;
  v_settings record;
  v_tz text;
  v_existing_order public.orders%rowtype;
  v_existing_items jsonb;
  v_existing_count integer;
  v_matching_count integer;
  v_local_now timestamp;
  v_local_pickup timestamp;
  v_pickup_start_secs integer;
  v_pickup_secs integer;
  v_slot_secs integer;
  v_slot_index integer;
  v_slot_local_start timestamp;
  v_slot_local_end timestamp;
  v_slot_start timestamptz;
  v_slot_end timestamptz;
  v_slot_count integer;
  v_requested_count integer;
  v_locked_count integer;
  v_total_amount numeric(10, 2) := 0;
  v_order_number text;
  v_new_order public.orders%rowtype;
  v_new_items jsonb;
  v_bad_item record;
  v_price_mismatch record;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.id, p.college_id, p.role
  into v_profile
  from public.profiles p
  where p.id = v_user_id;

  if not found then
    raise exception 'User profile not found' using errcode = '42501';
  end if;

  if v_profile.role <> 'student' then
    raise exception 'Only students can place pre-orders' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if p_requested_pickup_time is null then
    raise exception 'Requested pickup time is required' using errcode = '22023';
  end if;

  if p_idempotency_key is null or char_length(trim(p_idempotency_key)) = 0 then
    raise exception 'Idempotency key is required' using errcode = '22023';
  end if;

  if p_expected_total is not null and p_expected_total < 0 then
    raise exception 'Confirmed expected total cannot be negative' using errcode = '22023';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item' using errcode = '22023';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as elem
    where (elem->>'menu_item_id') is null
       or (elem->>'menu_item_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (elem->>'quantity') is null
       or (elem->>'quantity') !~ '^[0-9]+$'
       or (elem->>'quantity')::integer <= 0
       or (
         (elem ? 'expected_unit_price')
         and (elem->'expected_unit_price') <> 'null'::jsonb
         and (
           (elem->>'expected_unit_price') !~ '^[0-9]+(\.[0-9]{1,2})?$'
           or (elem->>'expected_unit_price')::numeric < 0
         )
       )
  ) then
    raise exception 'Each order item must specify a valid menu_item_id and a positive integer quantity'
      using errcode = '22023';
  end if;

  -- Serialize concurrent duplicate submissions with the same idempotency key
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_user_id::text || ':' || trim(p_idempotency_key))
  );

  -- Materialize aggregated items into a transaction-local temp table sorted by menu_item_id
  create temp table if not exists _order_req_items (
    menu_item_id uuid primary key,
    quantity integer not null,
    expected_unit_price numeric(10, 2)
  ) on commit drop;
  truncate table _order_req_items;

  if exists (
    select 1
    from (
      select
        (elem->>'menu_item_id')::uuid as mid,
        count(distinct round((elem->>'expected_unit_price')::numeric, 2))
          filter (where (elem ? 'expected_unit_price') and (elem->'expected_unit_price') <> 'null'::jsonb) as distinct_prices
      from jsonb_array_elements(p_items) as elem
      group by (elem->>'menu_item_id')::uuid
    ) dup_check
    where dup_check.distinct_prices > 1
  ) then
    raise exception 'Conflicting expected prices supplied for the same menu item' using errcode = '22023';
  end if;

  insert into _order_req_items (menu_item_id, quantity, expected_unit_price)
  select
    (elem->>'menu_item_id')::uuid,
    sum((elem->>'quantity')::integer)::integer,
    max(
      case
        when (elem ? 'expected_unit_price') and (elem->'expected_unit_price') <> 'null'::jsonb
          then round((elem->>'expected_unit_price')::numeric, 2)
        else null
      end
    )
  from jsonb_array_elements(p_items) as elem
  group by (elem->>'menu_item_id')::uuid;

  select count(*)::integer into v_requested_count from _order_req_items;

  -- Strict idempotency check: return replay only when order payload matches; reject key reuse with different contents
  select *
  into v_existing_order
  from public.orders o
  where o.student_id = v_user_id
    and o.idempotency_key = trim(p_idempotency_key);

  if found then
    if v_existing_order.canteen_id <> p_canteen_id then
      raise exception 'Idempotency key already used for a different canteen' using errcode = '23505';
    end if;

    if v_existing_order.requested_pickup_time <> p_requested_pickup_time then
      raise exception 'Idempotency key already used with a different pickup time' using errcode = '23505';
    end if;

    select count(*)::integer
    into v_existing_count
    from public.order_items oi
    where oi.order_id = v_existing_order.id;

    select count(*)::integer
    into v_matching_count
    from public.order_items oi
    join _order_req_items req
      on req.menu_item_id = oi.menu_item_id
     and req.quantity = oi.quantity
    where oi.order_id = v_existing_order.id;

    if v_existing_count <> v_requested_count or v_matching_count <> v_requested_count then
      raise exception 'Idempotency key already used with different order items or quantities'
        using errcode = '23505';
    end if;

    if p_expected_total is not null and round(p_expected_total, 2) <> v_existing_order.total_amount then
      raise exception 'Idempotency key already used with a different order total'
        using errcode = '23505';
    end if;

    select coalesce(jsonb_agg(row_to_json(oi)), '[]'::jsonb)
    into v_existing_items
    from public.order_items oi
    where oi.order_id = v_existing_order.id;

    return jsonb_build_object(
      'idempotent_replay', true,
      'order', row_to_json(v_existing_order),
      'items', v_existing_items
    );
  end if;

  -- Validate college & canteen ownership and active flags
  select c.id, c.college_id, c.is_active, col.is_active as college_active
  into v_canteen
  from public.canteens c
  join public.colleges col on col.id = c.college_id
  where c.id = p_canteen_id;

  if not found then
    raise exception 'Canteen not found' using errcode = 'P0002';
  end if;

  if not v_canteen.college_active or not v_canteen.is_active then
    raise exception 'This canteen is currently inactive' using errcode = 'P0001';
  end if;

  if v_profile.college_id <> v_canteen.college_id then
    raise exception 'Students can only order from canteens in their own college' using errcode = '42501';
  end if;

  -- Lock canteen_settings row to serialize slot capacity checks
  select *
  into v_settings
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id
  for update;

  if not found then
    raise exception 'Canteen settings not configured' using errcode = 'P0001';
  end if;

  if not v_settings.is_accepting_orders then
    raise exception 'Canteen is not currently accepting orders' using errcode = 'P0001';
  end if;

  v_tz := coalesce(nullif(trim(v_settings.timezone), ''), 'Asia/Kolkata');
  v_local_now := pg_catalog.timezone(v_tz, pg_catalog.now());
  v_local_pickup := pg_catalog.timezone(v_tz, p_requested_pickup_time);

  if v_local_now::time < v_settings.ordering_start_time
     or v_local_now::time > v_settings.ordering_end_time then
    raise exception 'Ordering is closed outside canteen ordering hours' using errcode = 'P0001';
  end if;

  if p_requested_pickup_time < pg_catalog.now() - interval '1 minute' then
    raise exception 'Requested pickup time slot has expired' using errcode = '22023';
  end if;

  if v_local_pickup::date <> v_local_now::date then
    raise exception 'Pre-orders are only supported for today''s service window' using errcode = '22023';
  end if;

  if v_local_pickup::time < v_settings.pickup_start_time
     or v_local_pickup::time >= v_settings.pickup_end_time then
    raise exception 'Requested pickup time is outside canteen pickup hours' using errcode = '22023';
  end if;

  -- Compute anchored pickup slot bounds matching get_student_pickup_slots
  v_pickup_start_secs := floor(extract(epoch from v_settings.pickup_start_time))::integer;
  v_pickup_secs := floor(extract(epoch from v_local_pickup::time))::integer;
  v_slot_secs := v_settings.slot_duration_minutes * 60;
  v_slot_index := (v_pickup_secs - v_pickup_start_secs) / v_slot_secs;

  v_slot_local_start := (v_local_pickup::date::timestamp + v_settings.pickup_start_time)
                        + pg_catalog.make_interval(mins => v_slot_index * v_settings.slot_duration_minutes);
  v_slot_local_end := least(
                        v_local_pickup::date::timestamp + v_settings.pickup_end_time,
                        v_slot_local_start + pg_catalog.make_interval(mins => v_settings.slot_duration_minutes)
                      );
  v_slot_start := v_slot_local_start AT TIME ZONE v_tz;
  v_slot_end := v_slot_local_end AT TIME ZONE v_tz;

  select count(*)::integer
  into v_slot_count
  from public.orders o
  where o.canteen_id = p_canteen_id
    and o.requested_pickup_time >= v_slot_start
    and o.requested_pickup_time < v_slot_end
    and o.order_status not in ('cancelled', 'rejected');

  if v_slot_count >= v_settings.max_orders_per_slot then
    raise exception 'Selected pickup time slot is at full capacity' using errcode = 'P0001';
  end if;

  -- Lock all requested menu_items in deterministic ID order to avoid deadlocks
  create temp table if not exists _locked_menu_items (
    id uuid primary key,
    name text not null,
    price numeric(10, 2) not null,
    stock_quantity integer not null,
    is_available boolean not null,
    is_archived boolean not null,
    category_active boolean not null,
    canteen_id uuid not null,
    req_quantity integer not null,
    expected_unit_price numeric(10, 2)
  ) on commit drop;
  truncate table _locked_menu_items;

  insert into _locked_menu_items (
    id, name, price, stock_quantity, is_available, is_archived, category_active, canteen_id, req_quantity, expected_unit_price
  )
  select
    mi.id,
    mi.name,
    mi.price,
    mi.stock_quantity,
    mi.is_available,
    mi.is_archived,
    mc.is_active,
    mi.canteen_id,
    req.quantity,
    req.expected_unit_price
  from public.menu_items mi
  join public.menu_categories mc on mc.id = mi.category_id and mc.canteen_id = mi.canteen_id
  join _order_req_items req on req.menu_item_id = mi.id
  order by mi.id
  for update of mi;

  select count(*)::integer into v_locked_count from _locked_menu_items;

  if v_locked_count <> v_requested_count then
    raise exception 'One or more requested menu items do not exist' using errcode = 'P0002';
  end if;

  for v_bad_item in
    select *
    from _locked_menu_items
    where canteen_id <> p_canteen_id
       or is_archived
       or not is_available
       or not category_active
       or stock_quantity < req_quantity
    order by id
    limit 1
  loop
    if v_bad_item.canteen_id <> p_canteen_id then
      raise exception 'Menu item % does not belong to the selected canteen', v_bad_item.id
        using errcode = '22023';
    elsif v_bad_item.is_archived or not v_bad_item.category_active or not v_bad_item.is_available then
      raise exception 'Menu item "%" is currently unavailable', v_bad_item.name
        using errcode = 'P0001';
    else
      raise exception 'Insufficient stock for "%": requested %, available %',
        v_bad_item.name, v_bad_item.req_quantity, v_bad_item.stock_quantity
        using errcode = 'P0001';
    end if;
  end loop;

  -- Enforce confirmed price verification before deducting stock
  select id, name, price, expected_unit_price
  into v_price_mismatch
  from _locked_menu_items
  where expected_unit_price is not null
    and price <> expected_unit_price
  order by id
  limit 1;

  if found then
    raise exception 'Price for "%" has changed from % to %',
      v_price_mismatch.name, v_price_mismatch.expected_unit_price, v_price_mismatch.price
      using errcode = 'P0001';
  end if;

  -- Compute order total exclusively from DB unit prices
  select coalesce(sum(round(lmi.price * lmi.req_quantity, 2)), 0)::numeric(10, 2)
  into v_total_amount
  from _locked_menu_items lmi;

  if p_expected_total is not null and round(p_expected_total, 2) <> v_total_amount then
    raise exception 'Order total has changed from confirmed amount % to %',
      round(p_expected_total, 2), v_total_amount
      using errcode = 'P0001';
  end if;

  -- Deduct reserved stock atomically
  update public.menu_items mi
  set stock_quantity = mi.stock_quantity - lmi.req_quantity
  from _locked_menu_items lmi
  where mi.id = lmi.id;

  -- Generate unique human-readable pickup token for this canteen
  v_order_number := private.next_canteen_order_number(p_canteen_id, v_local_pickup::date);

  -- Create unpaid order and item snapshots
  insert into public.orders (
    canteen_id,
    student_id,
    order_number,
    total_amount,
    order_status,
    payment_status,
    payment_method,
    requested_pickup_time,
    idempotency_key
  )
  values (
    p_canteen_id,
    v_user_id,
    v_order_number,
    v_total_amount,
    'placed',
    'unpaid',
    null,
    p_requested_pickup_time,
    trim(p_idempotency_key)
  )
  returning * into v_new_order;

  insert into public.order_items (
    order_id,
    menu_item_id,
    item_name,
    quantity,
    unit_price,
    subtotal
  )
  select
    v_new_order.id,
    lmi.id,
    lmi.name,
    lmi.req_quantity,
    lmi.price,
    round(lmi.price * lmi.req_quantity, 2)
  from _locked_menu_items lmi
  order by lmi.id;

  select coalesce(jsonb_agg(row_to_json(oi)), '[]'::jsonb)
  into v_new_items
  from public.order_items oi
  where oi.order_id = v_new_order.id;

  return jsonb_build_object(
    'idempotent_replay', false,
    'order', row_to_json(v_new_order),
    'items', v_new_items
  );
end;
$$;

revoke all on function public.place_order(uuid, timestamptz, text, jsonb, numeric) from public, anon;
grant execute on function public.place_order(uuid, timestamptz, text, jsonb, numeric) to authenticated;
