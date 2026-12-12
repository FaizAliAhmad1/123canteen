-- Migration 11: Phase 8 Order Preparation Timestamp, Optimistic Concurrency Status Guard, Orders Workspace RPC, and Operational Settings RPCs

-- 1. Add preparation start timestamp to orders
alter table public.orders
  add column if not exists preparing_at timestamptz;

-- 2. Recreate update_order_status and convenience wrappers cleanly:
--    - Adds p_expected_current_status optimistic concurrency guard (raises 40001 on stale interface)
--    - Enforces staff rejection/cancellation reason requirement
--    - Blocks staff cancellation once food preparation has started (preparing / ready_for_pickup)
--    - Records monotonic clock_timestamp() for accepted_at, preparing_at, ready_at, completed_at, and paid_at
drop function if exists public.cancel_order(uuid, text);
drop function if exists public.reject_order(uuid, text);
drop function if exists public.complete_order(uuid);
drop function if exists public.update_order_status(uuid, public.order_status, text);

create or replace function public.update_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default null,
  p_expected_current_status public.order_status default null
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_order public.orders%rowtype;
  v_is_staff boolean;
  v_is_owner boolean;
  v_clean_reason text;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_order_id is null or p_new_status is null then
    raise exception 'Order ID and target status are required' using errcode = '22023';
  end if;

  select *
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  v_is_staff := private.is_canteen_staff(v_order.canteen_id);
  v_is_owner := (v_order.student_id = v_user_id);

  if not v_is_staff and not v_is_owner then
    raise exception 'Not authorized to modify this order' using errcode = '42501';
  end if;

  if p_expected_current_status is not null and v_order.order_status <> p_expected_current_status then
    raise exception 'Order % was already updated to "%" by another session. Refresh to view the latest status.',
      v_order.order_number, v_order.order_status
      using errcode = '40001';
  end if;

  if v_order.order_status in ('completed', 'cancelled', 'rejected') then
    raise exception 'Orders in terminal status (%) cannot transition to %',
      v_order.order_status, p_new_status
      using errcode = 'P0001';
  end if;

  if v_order.order_status = p_new_status then
    raise exception 'Order is already in status %', p_new_status using errcode = 'P0001';
  end if;

  v_clean_reason := nullif(trim(coalesce(p_reason, '')), '');

  if p_new_status = 'cancelled' then
    if not v_is_staff then
      if v_order.order_status <> 'placed' then
        raise exception 'Students can only cancel orders before the canteen accepts them'
          using errcode = '42501';
      end if;
    else
      if v_order.order_status not in ('placed', 'accepted') then
        raise exception 'Cannot cancel an order after food preparation has started'
          using errcode = 'P0001';
      end if;
      if v_clean_reason is null then
        raise exception 'A cancellation reason is required' using errcode = '22023';
      end if;
    end if;

    perform private.restore_order_stock_once(v_order.id);

    update public.orders
    set
      order_status = 'cancelled',
      cancellation_reason = coalesce(v_clean_reason, cancellation_reason)
    where id = v_order.id
    returning * into v_order;

    return v_order;
  end if;

  if p_new_status = 'rejected' then
    if not v_is_staff then
      raise exception 'Only authorized canteen staff can reject orders' using errcode = '42501';
    end if;

    if v_order.order_status <> 'placed' then
      raise exception 'Only newly placed orders can be rejected' using errcode = 'P0001';
    end if;

    if v_clean_reason is null then
      raise exception 'A rejection reason is required' using errcode = '22023';
    end if;

    perform private.restore_order_stock_once(v_order.id);

    update public.orders
    set
      order_status = 'rejected',
      cancellation_reason = v_clean_reason
    where id = v_order.id
    returning * into v_order;

    return v_order;
  end if;

  if not v_is_staff then
    raise exception 'Only authorized canteen staff can advance order status' using errcode = '42501';
  end if;

  if v_order.order_status = 'placed' and p_new_status = 'accepted' then
    update public.orders
    set
      order_status = 'accepted',
      accepted_at = pg_catalog.clock_timestamp()
    where id = v_order.id
    returning * into v_order;
    return v_order;

  elsif v_order.order_status = 'accepted' and p_new_status = 'preparing' then
    update public.orders
    set
      order_status = 'preparing',
      preparing_at = pg_catalog.clock_timestamp()
    where id = v_order.id
    returning * into v_order;
    return v_order;

  elsif v_order.order_status = 'preparing' and p_new_status = 'ready_for_pickup' then
    update public.orders
    set
      order_status = 'ready_for_pickup',
      ready_at = pg_catalog.clock_timestamp()
    where id = v_order.id
    returning * into v_order;
    return v_order;

  elsif v_order.order_status = 'ready_for_pickup' and p_new_status = 'completed' then
    if v_order.payment_status <> 'paid' then
      raise exception 'Cannot complete an unpaid order; record counter payment first'
        using errcode = 'P0001';
    end if;

    update public.orders
    set
      order_status = 'completed',
      completed_at = pg_catalog.clock_timestamp()
    where id = v_order.id
    returning * into v_order;
    return v_order;

  else
    raise exception 'Invalid order status transition from % to %',
      v_order.order_status, p_new_status
      using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.cancel_order(
  p_order_id uuid,
  p_reason text default null
)
returns public.orders
language sql
security definer
set search_path = ''
as $$
  select public.update_order_status(p_order_id, 'cancelled'::public.order_status, p_reason, null);
$$;

create or replace function public.reject_order(
  p_order_id uuid,
  p_reason text default null
)
returns public.orders
language sql
security definer
set search_path = ''
as $$
  select public.update_order_status(p_order_id, 'rejected'::public.order_status, p_reason, null);
$$;

create or replace function public.complete_order(
  p_order_id uuid
)
returns public.orders
language sql
security definer
set search_path = ''
as $$
  select public.update_order_status(p_order_id, 'completed'::public.order_status, null, null);
$$;

revoke all on function public.update_order_status(uuid, public.order_status, text, public.order_status) from public, anon;
revoke all on function public.cancel_order(uuid, text) from public, anon;
revoke all on function public.reject_order(uuid, text) from public, anon;
revoke all on function public.complete_order(uuid) from public, anon;

grant execute on function public.update_order_status(uuid, public.order_status, text, public.order_status) to authenticated;
grant execute on function public.cancel_order(uuid, text) to authenticated;
grant execute on function public.reject_order(uuid, text) to authenticated;
grant execute on function public.complete_order(uuid) to authenticated;

-- 3. Canteen Orders Workspace & Kitchen Summary RPC (SECURITY INVOKER, strictly scoped to authorized staff)
create or replace function public.get_canteen_orders_workspace(
  p_canteen_id uuid,
  p_status text default 'placed',
  p_search text default null,
  p_date_preset text default 'today',
  p_date_from date default null,
  p_date_to date default null,
  p_pickup_slot_start timestamptz default null,
  p_sort text default 'pickup_asc',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_canteen record;
  v_settings record;
  v_tz text;
  v_local_now timestamp;
  v_local_today date;
  v_local_time time;
  v_effective_open boolean := false;
  v_status_reason text := 'settings_missing';
  v_slot_duration integer := 15;
  v_search_pattern text;
  v_safe_limit integer;
  v_safe_offset integer;
  v_summary_counts jsonb;
  v_kitchen_summary jsonb;
  v_pickup_slots jsonb := '[]'::jsonb;
  v_total_filtered_count integer := 0;
  v_orders jsonb := '[]'::jsonb;
  v_pickup_start_ts timestamp;
  v_pickup_end_ts timestamp;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to access orders for this canteen' using errcode = '42501';
  end if;

  select c.id, c.name, c.is_active, col.name as college_name
  into v_canteen
  from public.canteens c
  join public.colleges col on col.id = c.college_id
  where c.id = p_canteen_id;

  if not found then
    raise exception 'Canteen not found' using errcode = 'P0002';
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
  v_slot_duration := coalesce(v_settings.slot_duration_minutes, 15);
  v_local_now := pg_catalog.timezone(v_tz, pg_catalog.clock_timestamp());
  v_local_today := v_local_now::date;
  v_local_time := v_local_now::time;

  if v_settings.id is null then
    v_effective_open := false;
    v_status_reason := 'settings_missing';
  elsif not v_canteen.is_active then
    v_effective_open := false;
    v_status_reason := 'canteen_inactive';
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

  v_search_pattern := case
    when nullif(trim(coalesce(p_search, '')), '') is not null
      then '%' || trim(p_search) || '%'
    else null
  end;
  v_safe_limit := least(greatest(coalesce(p_limit, 25), 1), 100);
  v_safe_offset := greatest(coalesce(p_offset, 0), 0);

  -- Overall status counts (unresolved active queues include older dates automatically)
  select jsonb_build_object(
    'all', count(*)::integer,
    'placed', count(*) filter (where o.order_status = 'placed')::integer,
    'accepted', count(*) filter (where o.order_status = 'accepted')::integer,
    'preparing', count(*) filter (where o.order_status = 'preparing')::integer,
    'ready_for_pickup', count(*) filter (where o.order_status = 'ready_for_pickup')::integer,
    'completed', count(*) filter (where o.order_status = 'completed')::integer,
    'cancelled', count(*) filter (where o.order_status = 'cancelled')::integer,
    'rejected', count(*) filter (where o.order_status = 'rejected')::integer
  )
  into v_summary_counts
  from public.orders o
  where o.canteen_id = p_canteen_id;

  -- Kitchen Preparation Summary: strictly aggregates accepted & preparing orders (filtered by pickup slot when requested)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'menu_item_id', ks.menu_item_id,
        'item_name', ks.item_name,
        'accepted_qty', ks.accepted_qty,
        'preparing_qty', ks.preparing_qty,
        'total_remaining_qty', ks.accepted_qty + ks.preparing_qty
      )
      order by (ks.accepted_qty + ks.preparing_qty) desc, ks.item_name asc
    ),
    '[]'::jsonb
  )
  into v_kitchen_summary
  from (
    select
      oi.menu_item_id,
      oi.item_name,
      coalesce(sum(oi.quantity) filter (where o.order_status = 'accepted'), 0)::integer as accepted_qty,
      coalesce(sum(oi.quantity) filter (where o.order_status = 'preparing'), 0)::integer as preparing_qty
    from public.order_items oi
    join public.orders o on o.id = oi.order_id
    where o.canteen_id = p_canteen_id
      and o.order_status in ('accepted', 'preparing')
      and (
        p_pickup_slot_start is null
        or (
          o.requested_pickup_time >= p_pickup_slot_start
          and o.requested_pickup_time < p_pickup_slot_start + pg_catalog.make_interval(mins => v_slot_duration)
        )
      )
    group by oi.menu_item_id, oi.item_name
  ) ks;

  -- Scheduled pickup slots for today + active order counts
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
        (rs.local_start AT TIME ZONE v_tz) as slot_start,
        (rs.local_end AT TIME ZONE v_tz) as slot_end
      from raw_slots rs
      where (rs.local_end - rs.local_start) >= interval '1 minute'
    )
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'slot_start', us.slot_start,
          'slot_end', us.slot_end,
          'active_order_count', (
            select count(*)::integer
            from public.orders o
            where o.canteen_id = p_canteen_id
              and o.requested_pickup_time >= us.slot_start
              and o.requested_pickup_time < us.slot_end
              and o.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup')
          )
        )
        order by us.slot_start asc
      ),
      '[]'::jsonb
    )
    into v_pickup_slots
    from utc_slots us;
  end if;

  -- Total filtered count & paginated order payload
  with filtered_orders as (
    select
      o.*,
      p.full_name as student_name,
      col.name as student_college_name
    from public.orders o
    join public.profiles p on p.id = o.student_id
    join public.colleges col on col.id = p.college_id
    where o.canteen_id = p_canteen_id
      and (
        p_status is null
        or p_status = 'all'
        or o.order_status::text = p_status
      )
      and (
        v_search_pattern is null
        or o.order_number ilike v_search_pattern
        or p.full_name ilike v_search_pattern
      )
      and (
        p_pickup_slot_start is null
        or (
          o.requested_pickup_time >= p_pickup_slot_start
          and o.requested_pickup_time < p_pickup_slot_start + pg_catalog.make_interval(mins => v_slot_duration)
        )
      )
      and (
        case coalesce(p_date_preset, 'today')
          when 'all' then true
          when 'today' then (
            (pg_catalog.timezone(v_tz, o.created_at))::date = v_local_today
            or o.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup')
          )
          when 'yesterday' then (pg_catalog.timezone(v_tz, o.created_at))::date = v_local_today - 1
          when 'last_7_days' then (pg_catalog.timezone(v_tz, o.created_at))::date >= v_local_today - 6
          when 'custom' then (
            (pg_catalog.timezone(v_tz, o.created_at))::date >= coalesce(p_date_from, '1900-01-01'::date)
            and (pg_catalog.timezone(v_tz, o.created_at))::date <= coalesce(p_date_to, '2999-12-31'::date)
          )
          else true
        end
      )
  )
  select
    (select count(*)::integer from filtered_orders),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', ord_page.id,
            'order_number', ord_page.order_number,
            'order_status', ord_page.order_status,
            'payment_status', ord_page.payment_status,
            'payment_method', ord_page.payment_method,
            'total_amount', ord_page.total_amount,
            'requested_pickup_time', ord_page.requested_pickup_time,
            'pickup_slot_end', ord_page.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration),
            'cancellation_reason', ord_page.cancellation_reason,
            'created_at', ord_page.created_at,
            'accepted_at', ord_page.accepted_at,
            'preparing_at', ord_page.preparing_at,
            'ready_at', ord_page.ready_at,
            'completed_at', ord_page.completed_at,
            'paid_at', ord_page.paid_at,
            'student_name', ord_page.student_name,
            'college_name', ord_page.student_college_name,
            'is_overdue', (
              ord_page.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup')
              and pg_catalog.clock_timestamp() > (ord_page.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
            ),
            'is_approaching', (
              ord_page.order_status in ('placed', 'accepted', 'preparing')
              and pg_catalog.clock_timestamp() >= (ord_page.requested_pickup_time - interval '15 minutes')
              and pg_catalog.clock_timestamp() <= (ord_page.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
            ),
            'items', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', oi.id,
                    'menu_item_id', oi.menu_item_id,
                    'item_name', oi.item_name,
                    'quantity', oi.quantity,
                    'unit_price', oi.unit_price,
                    'subtotal', oi.subtotal
                  )
                  order by oi.created_at asc, oi.id asc
                )
                from public.order_items oi
                where oi.order_id = ord_page.id
              ),
              '[]'::jsonb
            )
          )
          order by
            case when p_sort = 'pickup_asc' then ord_page.requested_pickup_time end asc,
            case when p_sort = 'oldest' then ord_page.created_at end asc,
            case when p_sort = 'newest' then ord_page.created_at end desc,
            case when p_sort = 'ready_desc' then ord_page.ready_at end desc nulls last,
            ord_page.requested_pickup_time asc,
            ord_page.created_at asc
        )
        from (
          select *
          from filtered_orders fo
          order by
            case when p_sort = 'pickup_asc' then fo.requested_pickup_time end asc,
            case when p_sort = 'oldest' then fo.created_at end asc,
            case when p_sort = 'newest' then fo.created_at end desc,
            case when p_sort = 'ready_desc' then fo.ready_at end desc nulls last,
            fo.requested_pickup_time asc,
            fo.created_at asc
          limit v_safe_limit
          offset v_safe_offset
        ) ord_page
      ),
      '[]'::jsonb
    )
  into v_total_filtered_count, v_orders;

  return jsonb_build_object(
    'canteen', jsonb_build_object(
      'id', v_canteen.id,
      'name', v_canteen.name,
      'is_active', v_canteen.is_active,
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
      'slot_duration_minutes', v_slot_duration,
      'max_orders_per_slot', v_settings.max_orders_per_slot,
      'timezone', v_tz,
      'local_date', v_local_today,
      'server_now', pg_catalog.clock_timestamp()
    ),
    'summary_counts', v_summary_counts,
    'kitchen_summary', v_kitchen_summary,
    'pickup_slot_options', v_pickup_slots,
    'total_filtered_count', v_total_filtered_count,
    'orders', v_orders
  );
end;
$$;

revoke all on function public.get_canteen_orders_workspace(uuid, text, text, text, date, date, timestamptz, text, integer, integer) from public, anon;
grant execute on function public.get_canteen_orders_workspace(uuid, text, text, text, date, date, timestamptz, text, integer, integer) to authenticated;

-- 4. Atomic Quick Toggle Ordering Control RPC (SECURITY INVOKER)
create or replace function public.toggle_canteen_accepting_orders(
  p_canteen_id uuid,
  p_is_accepting_orders boolean
)
returns public.canteen_settings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_updated public.canteen_settings%rowtype;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null or p_is_accepting_orders is null then
    raise exception 'Canteen ID and ordering toggle state are required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to update operational status for this canteen' using errcode = '42501';
  end if;

  select *
  into v_updated
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id
  for update;

  if not found then
    raise exception 'Configure canteen ordering and pickup schedule first in Canteen Settings'
      using errcode = 'P0002';
  end if;

  update public.canteen_settings
  set is_accepting_orders = p_is_accepting_orders
  where id = v_updated.id
  returning * into v_updated;

  return v_updated;
end;
$$;

revoke all on function public.toggle_canteen_accepting_orders(uuid, boolean) from public, anon;
grant execute on function public.toggle_canteen_accepting_orders(uuid, boolean) to authenticated;

-- 5. Validated Operational Settings Update RPC (SECURITY INVOKER, locks settings row vs concurrent place_order)
create or replace function public.update_canteen_operational_settings(
  p_canteen_id uuid,
  p_is_accepting_orders boolean,
  p_ordering_start_time time,
  p_ordering_end_time time,
  p_pickup_start_time time,
  p_pickup_end_time time,
  p_slot_duration_minutes integer,
  p_max_orders_per_slot integer,
  p_timezone text default 'Asia/Kolkata'
)
returns public.canteen_settings
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_tz text;
  v_local_today date;
  v_existing public.canteen_settings%rowtype;
  v_saved public.canteen_settings%rowtype;
  v_outside_window_count integer := 0;
  v_over_cap_bucket record;
  v_pickup_start_secs integer;
  v_slot_secs integer;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to update settings for this canteen' using errcode = '42501';
  end if;

  if p_is_accepting_orders is null
     or p_ordering_start_time is null
     or p_ordering_end_time is null
     or p_pickup_start_time is null
     or p_pickup_end_time is null
     or p_slot_duration_minutes is null
     or p_max_orders_per_slot is null then
    raise exception 'All operational schedule and capacity fields are required' using errcode = '22023';
  end if;

  if p_ordering_end_time <= p_ordering_start_time then
    raise exception 'Ordering start time must be earlier than ordering end time' using errcode = '22023';
  end if;

  if p_pickup_end_time <= p_pickup_start_time then
    raise exception 'Pickup start time must be earlier than pickup end time' using errcode = '22023';
  end if;

  if p_slot_duration_minutes <= 0 or p_slot_duration_minutes > 180 then
    raise exception 'Pickup slot duration must be between 1 and 180 minutes' using errcode = '22023';
  end if;

  if extract(epoch from (p_pickup_end_time - p_pickup_start_time)) < (p_slot_duration_minutes * 60) then
    raise exception 'Pickup window must accommodate at least one full pickup slot' using errcode = '22023';
  end if;

  if p_max_orders_per_slot <= 0 or p_max_orders_per_slot > 500 then
    raise exception 'Maximum orders per slot must be a positive whole number (1 to 500)' using errcode = '22023';
  end if;

  v_tz := coalesce(nullif(trim(coalesce(p_timezone, '')), ''), 'Asia/Kolkata');
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = v_tz) then
    raise exception 'Invalid timezone identifier: %', v_tz using errcode = '22023';
  end if;

  v_local_today := (pg_catalog.timezone(v_tz, pg_catalog.clock_timestamp()))::date;

  -- Lock existing settings row to serialize cleanly against concurrent place_order transactions
  select *
  into v_existing
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id
  for update;

  -- Check if active unresolved today/future orders would fall outside the new pickup schedule
  select count(*)::integer
  into v_outside_window_count
  from public.orders o
  where o.canteen_id = p_canteen_id
    and o.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup')
    and (pg_catalog.timezone(v_tz, o.requested_pickup_time))::date >= v_local_today
    and (
      (pg_catalog.timezone(v_tz, o.requested_pickup_time))::time < p_pickup_start_time
      or (pg_catalog.timezone(v_tz, o.requested_pickup_time))::time >= p_pickup_end_time
    );

  if v_outside_window_count > 0 then
    raise exception 'Cannot shrink pickup hours while % active order(s) are scheduled outside the new pickup window. Resolve those orders first.',
      v_outside_window_count
      using errcode = 'P0001';
  end if;

  -- Check if lowering capacity or changing slot duration would cause active buckets to exceed max_orders_per_slot
  v_pickup_start_secs := floor(extract(epoch from p_pickup_start_time))::integer;
  v_slot_secs := p_slot_duration_minutes * 60;

  select
    bucket_date,
    bucket_index,
    booked_count
  into v_over_cap_bucket
  from (
    select
      (pg_catalog.timezone(v_tz, o.requested_pickup_time))::date as bucket_date,
      ((floor(extract(epoch from (pg_catalog.timezone(v_tz, o.requested_pickup_time))::time))::integer - v_pickup_start_secs) / v_slot_secs) as bucket_index,
      count(*)::integer as booked_count,
      count(*) filter (where o.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup'))::integer as unresolved_count
    from public.orders o
    where o.canteen_id = p_canteen_id
      and o.order_status not in ('cancelled', 'rejected')
      and (pg_catalog.timezone(v_tz, o.requested_pickup_time))::date >= v_local_today
    group by 1, 2
  ) b
  where b.unresolved_count > 0
    and b.booked_count > p_max_orders_per_slot
  order by b.booked_count desc
  limit 1;

  if found then
    raise exception 'Cannot apply slot settings (% orders max) because an active pickup window already holds % order(s). Resolve affected orders or set capacity to at least %.',
      p_max_orders_per_slot, v_over_cap_bucket.booked_count, v_over_cap_bucket.booked_count
      using errcode = 'P0001';
  end if;

  if v_existing.id is not null then
    update public.canteen_settings
    set
      is_accepting_orders = p_is_accepting_orders,
      ordering_start_time = p_ordering_start_time,
      ordering_end_time = p_ordering_end_time,
      pickup_start_time = p_pickup_start_time,
      pickup_end_time = p_pickup_end_time,
      slot_duration_minutes = p_slot_duration_minutes,
      max_orders_per_slot = p_max_orders_per_slot,
      timezone = v_tz
    where id = v_existing.id
    returning * into v_saved;
  else
    insert into public.canteen_settings (
      canteen_id,
      is_accepting_orders,
      ordering_start_time,
      ordering_end_time,
      pickup_start_time,
      pickup_end_time,
      slot_duration_minutes,
      max_orders_per_slot,
      timezone
    )
    values (
      p_canteen_id,
      p_is_accepting_orders,
      p_ordering_start_time,
      p_ordering_end_time,
      p_pickup_start_time,
      p_pickup_end_time,
      p_slot_duration_minutes,
      p_max_orders_per_slot,
      v_tz
    )
    returning * into v_saved;
  end if;

  return v_saved;
end;
$$;

revoke all on function public.update_canteen_operational_settings(uuid, boolean, time, time, time, time, integer, integer, text) from public, anon;
grant execute on function public.update_canteen_operational_settings(uuid, boolean, time, time, time, time, integer, integer, text) to authenticated;
