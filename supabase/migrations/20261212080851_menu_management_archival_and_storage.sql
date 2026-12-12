-- Migration 8: Menu Archival, Atomic Stock/Menu RPCs, and Storage Bucket & Policies

-- 1. Add archival columns to menu_items
alter table public.menu_items
  add column if not exists is_archived boolean not null default false,
  add column if not exists archived_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'menu_items_archived_consistency'
      and conrelid = 'public.menu_items'::regclass
  ) then
    alter table public.menu_items
      add constraint menu_items_archived_consistency check (
        (is_archived = false and archived_at is null)
        or
        (is_archived = true and archived_at is not null)
      );
  end if;
end;
$$;

drop index if exists public.menu_items_canteen_category_idx;
create index menu_items_canteen_category_idx
  on public.menu_items (canteen_id, category_id)
  where is_available = true and is_archived = false;

create index if not exists menu_items_canteen_archived_idx
  on public.menu_items (canteen_id, is_archived, created_at desc);

-- 2. Prevent deleting menu_items referenced by historical order_items
create or replace function private.prevent_deleting_ordered_menu_item()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.order_items oi where oi.menu_item_id = old.id) then
    raise exception 'Cannot permanently delete a menu item that appears in historical orders; archive it instead.'
      using errcode = '23503';
  end if;
  return old;
end;
$$;

drop trigger if exists menu_items_prevent_delete_if_ordered on public.menu_items;
create trigger menu_items_prevent_delete_if_ordered
  before delete on public.menu_items
  for each row execute function private.prevent_deleting_ordered_menu_item();

-- 3. Update menu_items RLS select policy so students never see archived items
drop policy if exists menu_items_select_policy on public.menu_items;
create policy menu_items_select_policy
  on public.menu_items
  for select
  to authenticated
  using (
    (select private.is_canteen_staff(canteen_id))
    or (
      is_archived = false
      and is_available = true
      and exists (
        select 1
        from public.menu_categories mc
        join public.canteens c on c.id = mc.canteen_id
        where mc.id = category_id
          and mc.canteen_id = menu_items.canteen_id
          and mc.is_active = true
          and c.is_active = true
          and c.college_id = (select private.current_user_college_id())
      )
    )
  );

-- 4. Update place_order so archived items cannot be ordered
create or replace function public.place_order(
  p_canteen_id uuid,
  p_requested_pickup_time timestamptz,
  p_idempotency_key text,
  p_items jsonb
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
  v_existing_order public.orders%rowtype;
  v_existing_items jsonb;
  v_local_now timestamp;
  v_local_pickup timestamp;
  v_pickup_minutes integer;
  v_slot_start_minutes integer;
  v_slot_local_start timestamp;
  v_slot_local_end timestamp;
  v_slot_start timestamptz;
  v_slot_end timestamptz;
  v_slot_count integer;
  v_item_count integer;
  v_requested_count integer;
  v_locked_count integer;
  v_total_amount numeric(10, 2) := 0;
  v_order_number text;
  v_new_order public.orders%rowtype;
  v_new_items jsonb;
  v_bad_item record;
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

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_user_id::text || ':' || trim(p_idempotency_key))
  );

  select *
  into v_existing_order
  from public.orders o
  where o.student_id = v_user_id
    and o.idempotency_key = trim(p_idempotency_key);

  if found then
    if v_existing_order.canteen_id <> p_canteen_id then
      raise exception 'Idempotency key already used for a different canteen' using errcode = '23505';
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

  v_local_now := pg_catalog.timezone(v_settings.timezone, pg_catalog.now());
  v_local_pickup := pg_catalog.timezone(v_settings.timezone, p_requested_pickup_time);

  if v_local_now::time < v_settings.ordering_start_time
     or v_local_now::time > v_settings.ordering_end_time then
    raise exception 'Ordering is closed outside canteen ordering hours' using errcode = 'P0001';
  end if;

  if p_requested_pickup_time < pg_catalog.now() - interval '1 minute' then
    raise exception 'Requested pickup time cannot be in the past' using errcode = '22023';
  end if;

  if v_local_pickup::date <> v_local_now::date then
    raise exception 'Pre-orders are only supported for today''s service window' using errcode = '22023';
  end if;

  if v_local_pickup::time < v_settings.pickup_start_time
     or v_local_pickup::time > v_settings.pickup_end_time then
    raise exception 'Requested pickup time is outside canteen pickup hours' using errcode = '22023';
  end if;

  v_pickup_minutes := (extract(hour from v_local_pickup)::integer * 60)
                      + extract(minute from v_local_pickup)::integer;
  v_slot_start_minutes := (v_pickup_minutes / v_settings.slot_duration_minutes)
                          * v_settings.slot_duration_minutes;
  v_slot_local_start := pg_catalog.date_trunc('day', v_local_pickup)
                        + pg_catalog.make_interval(mins => v_slot_start_minutes);
  v_slot_local_end := v_slot_local_start
                      + pg_catalog.make_interval(mins => v_settings.slot_duration_minutes);
  v_slot_start := v_slot_local_start AT TIME ZONE v_settings.timezone;
  v_slot_end := v_slot_local_end AT TIME ZONE v_settings.timezone;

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

  select count(*)::integer
  into v_item_count
  from jsonb_array_elements(p_items) as elem;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as elem
    where (elem->>'menu_item_id') is null
       or (elem->>'menu_item_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or (elem->>'quantity') is null
       or (elem->>'quantity') !~ '^[0-9]+$'
       or (elem->>'quantity')::integer <= 0
  ) then
    raise exception 'Each order item must specify a valid menu_item_id and a positive integer quantity'
      using errcode = '22023';
  end if;

  create temp table if not exists _order_req_items (
    menu_item_id uuid primary key,
    quantity integer not null
  ) on commit drop;
  truncate table _order_req_items;

  insert into _order_req_items (menu_item_id, quantity)
  select
    (elem->>'menu_item_id')::uuid,
    sum((elem->>'quantity')::integer)::integer
  from jsonb_array_elements(p_items) as elem
  group by (elem->>'menu_item_id')::uuid;

  select count(*)::integer into v_requested_count from _order_req_items;

  create temp table if not exists _locked_menu_items (
    id uuid primary key,
    name text not null,
    price numeric(10, 2) not null,
    stock_quantity integer not null,
    is_available boolean not null,
    is_archived boolean not null,
    category_active boolean not null,
    canteen_id uuid not null,
    req_quantity integer not null
  ) on commit drop;
  truncate table _locked_menu_items;

  insert into _locked_menu_items (
    id, name, price, stock_quantity, is_available, is_archived, category_active, canteen_id, req_quantity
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
    req.quantity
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

  update public.menu_items mi
  set stock_quantity = mi.stock_quantity - lmi.req_quantity
  from _locked_menu_items lmi
  where mi.id = lmi.id;

  select coalesce(sum(round(lmi.price * lmi.req_quantity, 2)), 0)::numeric(10, 2)
  into v_total_amount
  from _locked_menu_items lmi;

  v_order_number := private.next_canteen_order_number(p_canteen_id, v_local_pickup::date);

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

-- 5. Update dashboard summary RPC to exclude archived items from active menu counts
create or replace function public.get_canteen_dashboard_summary(p_canteen_id uuid)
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
  v_order_stats record;
  v_menu_stats record;
  v_recent_orders jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to access this canteen dashboard' using errcode = '42501';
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
  v_local_now := pg_catalog.timezone(v_tz, pg_catalog.now());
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

  select
    count(*) filter (where (pg_catalog.timezone(v_tz, o.created_at))::date = v_local_today)::integer as today_orders,
    count(*) filter (where o.order_status = 'placed')::integer as pending_orders,
    count(*) filter (where o.order_status = 'accepted')::integer as accepted_orders,
    count(*) filter (where o.order_status = 'preparing')::integer as preparing_orders,
    count(*) filter (where o.order_status = 'ready_for_pickup')::integer as ready_for_pickup_orders,
    count(*) filter (
      where o.order_status = 'completed'
        and (pg_catalog.timezone(v_tz, coalesce(o.completed_at, o.updated_at)))::date = v_local_today
    )::integer as completed_today_orders,
    coalesce(
      sum(o.total_amount) filter (
        where o.payment_status = 'paid'
          and o.paid_at is not null
          and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
      ),
      0
    )::numeric(10, 2) as today_revenue
  into v_order_stats
  from public.orders o
  where o.canteen_id = p_canteen_id;

  select
    count(*)::integer as total_items,
    count(*) filter (
      where not mi.is_available
         or mi.stock_quantity = 0
         or not mc.is_active
    )::integer as unavailable_items
  into v_menu_stats
  from public.menu_items mi
  join public.menu_categories mc
    on mc.id = mi.category_id
   and mc.canteen_id = mi.canteen_id
  where mi.canteen_id = p_canteen_id
    and not mi.is_archived;

  select coalesce(
    jsonb_agg(recent_row order by recent_row.created_at desc),
    '[]'::jsonb
  )
  into v_recent_orders
  from (
    select
      o.id,
      o.order_number,
      p.full_name as student_name,
      o.total_amount,
      o.order_status,
      o.payment_status,
      o.requested_pickup_time,
      o.created_at,
      coalesce(
        (
          select jsonb_agg(
            jsonb_build_object(
              'item_name', oi.item_name,
              'quantity', oi.quantity
            )
            order by oi.created_at asc, oi.id asc
          )
          from public.order_items oi
          where oi.order_id = o.id
        ),
        '[]'::jsonb
      ) as items
    from public.orders o
    join public.profiles p on p.id = o.student_id
    where o.canteen_id = p_canteen_id
    order by o.created_at desc
    limit 10
  ) as recent_row;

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
      'timezone', v_tz,
      'local_date', v_local_today
    ),
    'summary', jsonb_build_object(
      'today_orders', coalesce(v_order_stats.today_orders, 0),
      'pending_orders', coalesce(v_order_stats.pending_orders, 0),
      'accepted_orders', coalesce(v_order_stats.accepted_orders, 0),
      'preparing_orders', coalesce(v_order_stats.preparing_orders, 0),
      'ready_for_pickup_orders', coalesce(v_order_stats.ready_for_pickup_orders, 0),
      'completed_today_orders', coalesce(v_order_stats.completed_today_orders, 0),
      'today_revenue', coalesce(v_order_stats.today_revenue, 0),
      'total_items', coalesce(v_menu_stats.total_items, 0),
      'unavailable_items', coalesce(v_menu_stats.unavailable_items, 0)
    ),
    'recent_orders', v_recent_orders
  );
end;
$$;

-- 6. Menu management RPCs (SECURITY INVOKER — enforces RLS + explicit staff checks)

create or replace function public.get_canteen_menu_overview(p_canteen_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_summary jsonb;
  v_categories jsonb;
  v_items jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to manage this canteen menu' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'total_active_items', (
      select count(*)::integer
      from public.menu_items mi
      where mi.canteen_id = p_canteen_id and not mi.is_archived
    ),
    'available_items', (
      select count(*)::integer
      from public.menu_items mi
      join public.menu_categories mc on mc.id = mi.category_id and mc.canteen_id = mi.canteen_id
      where mi.canteen_id = p_canteen_id
        and not mi.is_archived
        and mc.is_active
        and mi.is_available
        and mi.stock_quantity > 0
    ),
    'manually_unavailable_items', (
      select count(*)::integer
      from public.menu_items mi
      where mi.canteen_id = p_canteen_id
        and not mi.is_archived
        and not mi.is_available
    ),
    'out_of_stock_items', (
      select count(*)::integer
      from public.menu_items mi
      where mi.canteen_id = p_canteen_id
        and not mi.is_archived
        and mi.stock_quantity = 0
    ),
    'archived_items', (
      select count(*)::integer
      from public.menu_items mi
      where mi.canteen_id = p_canteen_id
        and mi.is_archived
    ),
    'active_categories', (
      select count(*)::integer
      from public.menu_categories mc
      where mc.canteen_id = p_canteen_id
        and mc.is_active
    ),
    'total_categories', (
      select count(*)::integer
      from public.menu_categories mc
      where mc.canteen_id = p_canteen_id
    )
  ) into v_summary;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', mc.id,
        'canteen_id', mc.canteen_id,
        'name', mc.name,
        'display_order', mc.display_order,
        'is_active', mc.is_active,
        'created_at', mc.created_at,
        'updated_at', mc.updated_at,
        'active_item_count', (
          select count(*)::integer
          from public.menu_items mi
          where mi.category_id = mc.id
            and mi.canteen_id = mc.canteen_id
            and not mi.is_archived
        ),
        'total_item_count', (
          select count(*)::integer
          from public.menu_items mi
          where mi.category_id = mc.id
            and mi.canteen_id = mc.canteen_id
        )
      )
      order by mc.display_order asc, mc.name asc
    ),
    '[]'::jsonb
  ) into v_categories
  from public.menu_categories mc
  where mc.canteen_id = p_canteen_id;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', mi.id,
        'canteen_id', mi.canteen_id,
        'category_id', mi.category_id,
        'category_name', mc.name,
        'category_is_active', mc.is_active,
        'name', mi.name,
        'description', mi.description,
        'image_url', mi.image_url,
        'price', mi.price,
        'stock_quantity', mi.stock_quantity,
        'is_available', mi.is_available,
        'is_archived', mi.is_archived,
        'archived_at', mi.archived_at,
        'created_at', mi.created_at,
        'updated_at', mi.updated_at
      )
      order by mi.created_at desc, mi.name asc
    ),
    '[]'::jsonb
  ) into v_items
  from public.menu_items mi
  join public.menu_categories mc
    on mc.id = mi.category_id
   and mc.canteen_id = mi.canteen_id
  where mi.canteen_id = p_canteen_id;

  return jsonb_build_object(
    'summary', v_summary,
    'categories', v_categories,
    'items', v_items
  );
end;
$$;

create or replace function public.adjust_menu_item_stock(
  p_menu_item_id uuid,
  p_mode text,
  p_amount integer
)
returns public.menu_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_item public.menu_items%rowtype;
  v_next_stock integer;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_menu_item_id is null or p_amount is null then
    raise exception 'Menu item ID and stock amount are required' using errcode = '22023';
  end if;

  if p_mode not in ('set', 'delta') then
    raise exception 'Stock adjustment mode must be "set" or "delta"' using errcode = '22023';
  end if;

  select *
  into v_item
  from public.menu_items mi
  where mi.id = p_menu_item_id
  for update;

  if not found then
    raise exception 'Menu item not found or unauthorized' using errcode = 'P0002';
  end if;

  if not (select private.is_canteen_staff(v_item.canteen_id)) then
    raise exception 'Not authorized to manage stock for this canteen' using errcode = '42501';
  end if;

  if p_mode = 'set' then
    if p_amount < 0 then
      raise exception 'Stock quantity cannot be negative' using errcode = '22023';
    end if;
    v_next_stock := p_amount;
  else
    v_next_stock := v_item.stock_quantity + p_amount;
    if v_next_stock < 0 then
      raise exception 'Stock quantity cannot be negative (current: %, delta: %)',
        v_item.stock_quantity, p_amount
        using errcode = '22023';
    end if;
  end if;

  update public.menu_items
  set stock_quantity = v_next_stock
  where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.update_menu_item_details(
  p_menu_item_id uuid,
  p_category_id uuid,
  p_name text,
  p_description text,
  p_price numeric,
  p_stock_quantity integer,
  p_is_available boolean,
  p_expected_updated_at timestamptz default null,
  p_update_stock boolean default true
)
returns public.menu_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_item public.menu_items%rowtype;
  v_clean_name text;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  v_clean_name := trim(coalesce(p_name, ''));
  if char_length(v_clean_name) = 0 then
    raise exception 'Food name cannot be empty' using errcode = '22023';
  end if;

  if p_price is null or p_price < 0 then
    raise exception 'Price must be zero or greater' using errcode = '22023';
  end if;

  if p_update_stock and (p_stock_quantity is null or p_stock_quantity < 0) then
    raise exception 'Stock quantity cannot be negative' using errcode = '22023';
  end if;

  select *
  into v_item
  from public.menu_items mi
  where mi.id = p_menu_item_id
  for update;

  if not found then
    raise exception 'Menu item not found or unauthorized' using errcode = 'P0002';
  end if;

  if not (select private.is_canteen_staff(v_item.canteen_id)) then
    raise exception 'Not authorized to update this menu item' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.menu_categories mc
    where mc.id = p_category_id
      and mc.canteen_id = v_item.canteen_id
  ) then
    raise exception 'Selected category does not belong to this canteen' using errcode = '22023';
  end if;

  if p_update_stock
     and p_expected_updated_at is not null
     and v_item.updated_at <> p_expected_updated_at then
    raise exception 'This item was modified recently (stock or details changed). Refresh and review the latest values before saving.'
      using errcode = '40001';
  end if;

  update public.menu_items
  set
    category_id = p_category_id,
    name = v_clean_name,
    description = nullif(trim(coalesce(p_description, '')), ''),
    price = round(p_price, 2),
    stock_quantity = case when p_update_stock then p_stock_quantity else stock_quantity end,
    is_available = coalesce(p_is_available, is_available)
  where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.archive_menu_item(
  p_menu_item_id uuid,
  p_archive boolean
)
returns public.menu_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_item public.menu_items%rowtype;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select *
  into v_item
  from public.menu_items mi
  where mi.id = p_menu_item_id
  for update;

  if not found then
    raise exception 'Menu item not found or unauthorized' using errcode = 'P0002';
  end if;

  if not (select private.is_canteen_staff(v_item.canteen_id)) then
    raise exception 'Not authorized to archive or restore this menu item' using errcode = '42501';
  end if;

  update public.menu_items
  set
    is_archived = coalesce(p_archive, true),
    archived_at = case when coalesce(p_archive, true) then coalesce(archived_at, pg_catalog.now()) else null end
  where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.toggle_menu_item_availability(
  p_menu_item_id uuid,
  p_is_available boolean
)
returns public.menu_items
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_item public.menu_items%rowtype;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select *
  into v_item
  from public.menu_items mi
  where mi.id = p_menu_item_id
  for update;

  if not found then
    raise exception 'Menu item not found or unauthorized' using errcode = 'P0002';
  end if;

  if not (select private.is_canteen_staff(v_item.canteen_id)) then
    raise exception 'Not authorized to update item availability' using errcode = '42501';
  end if;

  update public.menu_items
  set is_available = p_is_available
  where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$$;

create or replace function public.reorder_menu_categories(
  p_canteen_id uuid,
  p_ordered_category_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_total_count integer;
  v_matched_count integer;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to reorder categories for this canteen' using errcode = '42501';
  end if;

  if p_ordered_category_ids is null or array_length(p_ordered_category_ids, 1) is null then
    raise exception 'Category order list cannot be empty' using errcode = '22023';
  end if;

  select count(*)::integer into v_total_count
  from public.menu_categories mc
  where mc.canteen_id = p_canteen_id;

  select count(*)::integer into v_matched_count
  from public.menu_categories mc
  where mc.canteen_id = p_canteen_id
    and mc.id = any(p_ordered_category_ids);

  if v_matched_count <> v_total_count or array_length(p_ordered_category_ids, 1) <> v_total_count then
    raise exception 'Category order list must include every category belonging to this canteen exactly once'
      using errcode = '22023';
  end if;

  update public.menu_categories mc
  set display_order = ord.pos
  from (
    select cat_id, pos::integer
    from unnest(p_ordered_category_ids) with ordinality as t(cat_id, pos)
  ) ord
  where mc.id = ord.cat_id
    and mc.canteen_id = p_canteen_id;
end;
$$;

revoke all on function public.get_canteen_menu_overview(uuid) from public, anon;
revoke all on function public.adjust_menu_item_stock(uuid, text, integer) from public, anon;
revoke all on function public.update_menu_item_details(uuid, uuid, text, text, numeric, integer, boolean, timestamptz, boolean) from public, anon;
revoke all on function public.archive_menu_item(uuid, boolean) from public, anon;
revoke all on function public.toggle_menu_item_availability(uuid, boolean) from public, anon;
revoke all on function public.reorder_menu_categories(uuid, uuid[]) from public, anon;

grant execute on function public.get_canteen_menu_overview(uuid) to authenticated;
grant execute on function public.adjust_menu_item_stock(uuid, text, integer) to authenticated;
grant execute on function public.update_menu_item_details(uuid, uuid, text, text, numeric, integer, boolean, timestamptz, boolean) to authenticated;
grant execute on function public.archive_menu_item(uuid, boolean) to authenticated;
grant execute on function public.toggle_menu_item_availability(uuid, boolean) to authenticated;
grant execute on function public.reorder_menu_categories(uuid, uuid[]) to authenticated;

-- 7. Supabase Storage bucket & RLS policies for food images
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'menu-images',
  'menu-images',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function private.can_view_canteen_menu_image(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_folder text;
  v_canteen_id uuid;
begin
  v_folder := (storage.foldername(p_object_name))[1];
  if v_folder is null or v_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  v_canteen_id := v_folder::uuid;

  if private.is_canteen_staff(v_canteen_id) then
    return true;
  end if;

  return exists (
    select 1
    from public.canteens c
    join public.colleges col on col.id = c.college_id
    where c.id = v_canteen_id
      and c.is_active = true
      and col.is_active = true
      and col.id = private.current_user_college_id()
  );
end;
$$;

create or replace function private.can_manage_canteen_menu_image(p_object_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_canteen_folder text;
  v_item_folder text;
begin
  v_canteen_folder := (storage.foldername(p_object_name))[1];
  v_item_folder := (storage.foldername(p_object_name))[2];

  if v_canteen_folder is null
     or v_item_folder is null
     or v_canteen_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
     or v_item_folder !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;

  return private.is_canteen_staff(v_canteen_folder::uuid);
end;
$$;

revoke all on function private.can_view_canteen_menu_image(text) from public, anon;
revoke all on function private.can_manage_canteen_menu_image(text) from public, anon;
grant execute on function private.can_view_canteen_menu_image(text) to authenticated;
grant execute on function private.can_manage_canteen_menu_image(text) to authenticated;

drop policy if exists menu_images_select_policy on storage.objects;
create policy menu_images_select_policy
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'menu-images'
    and (select private.can_view_canteen_menu_image(name))
  );

drop policy if exists menu_images_insert_policy on storage.objects;
create policy menu_images_insert_policy
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'menu-images'
    and (select private.can_manage_canteen_menu_image(name))
  );

drop policy if exists menu_images_update_policy on storage.objects;
create policy menu_images_update_policy
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'menu-images'
    and (select private.can_manage_canteen_menu_image(name))
  )
  with check (
    bucket_id = 'menu-images'
    and (select private.can_manage_canteen_menu_image(name))
  );

drop policy if exists menu_images_delete_policy on storage.objects;
create policy menu_images_delete_policy
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'menu-images'
    and (select private.can_manage_canteen_menu_image(name))
  );
