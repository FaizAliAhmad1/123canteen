-- Migration 3: Transactional Order Functions, Token Generation, Stock Management, and Realtime

-- 1. Atomic daily token generator per canteen
create or replace function private.next_canteen_order_number(
  p_canteen_id uuid,
  p_token_date date
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_seq integer;
begin
  insert into private.canteen_token_counters (canteen_id, token_date, last_seq)
  values (p_canteen_id, p_token_date, 1)
  on conflict (canteen_id, token_date)
  do update set last_seq = private.canteen_token_counters.last_seq + 1
  returning last_seq into v_seq;

  return 'T-' || pg_catalog.to_char(p_token_date, 'YYMMDD') || '-' || pg_catalog.lpad(v_seq::text, 3, '0');
end;
$$;

revoke all on function private.next_canteen_order_number(uuid, date) from public, anon, authenticated;

-- 2. Idempotent stock restoration helper (restores reserved stock at most once)
create or replace function private.restore_order_stock_once(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_already_restored boolean;
begin
  select stock_restored
  into v_already_restored
  from public.orders
  where id = p_order_id
  for update;

  if not found or v_already_restored then
    return;
  end if;

  -- Lock affected menu_items in deterministic id order to prevent deadlocks
  perform 1
  from public.menu_items mi
  where mi.id in (
    select oi.menu_item_id
    from public.order_items oi
    where oi.order_id = p_order_id
      and oi.menu_item_id is not null
  )
  order by mi.id
  for update;

  update public.menu_items mi
  set stock_quantity = mi.stock_quantity + agg.qty
  from (
    select oi.menu_item_id, sum(oi.quantity)::integer as qty
    from public.order_items oi
    where oi.order_id = p_order_id
      and oi.menu_item_id is not null
    group by oi.menu_item_id
  ) agg
  where mi.id = agg.menu_item_id;

  update public.orders
  set stock_restored = true
  where id = p_order_id;
end;
$$;

revoke all on function private.restore_order_stock_once(uuid) from public, anon, authenticated;

-- 3. Atomic order placement function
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

  -- Serialize concurrent duplicate submissions with the same idempotency key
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

  -- Compute pickup slot bounds and verify slot capacity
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

  -- Validate item payload structure & quantities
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

  -- Materialize aggregated items into a transaction-local temp table sorted by menu_item_id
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

  -- Lock all requested menu_items in deterministic ID order to avoid deadlocks
  create temp table if not exists _locked_menu_items (
    id uuid primary key,
    name text not null,
    price numeric(10, 2) not null,
    stock_quantity integer not null,
    is_available boolean not null,
    category_active boolean not null,
    canteen_id uuid not null,
    req_quantity integer not null
  ) on commit drop;
  truncate table _locked_menu_items;

  insert into _locked_menu_items (
    id, name, price, stock_quantity, is_available, category_active, canteen_id, req_quantity
  )
  select
    mi.id,
    mi.name,
    mi.price,
    mi.stock_quantity,
    mi.is_available,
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
       or not is_available
       or not category_active
       or stock_quantity < req_quantity
    order by id
    limit 1
  loop
    if v_bad_item.canteen_id <> p_canteen_id then
      raise exception 'Menu item % does not belong to the selected canteen', v_bad_item.id
        using errcode = '22023';
    elsif not v_bad_item.category_active or not v_bad_item.is_available then
      raise exception 'Menu item "%" is currently unavailable', v_bad_item.name
        using errcode = 'P0001';
    else
      raise exception 'Insufficient stock for "%": requested %, available %',
        v_bad_item.name, v_bad_item.req_quantity, v_bad_item.stock_quantity
        using errcode = 'P0001';
    end if;
  end loop;

  -- Deduct reserved stock atomically
  update public.menu_items mi
  set stock_quantity = mi.stock_quantity - lmi.req_quantity
  from _locked_menu_items lmi
  where mi.id = lmi.id;

  -- Compute order total exclusively from DB unit prices
  select coalesce(sum(round(lmi.price * lmi.req_quantity, 2)), 0)::numeric(10, 2)
  into v_total_amount
  from _locked_menu_items lmi;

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

-- 4. Order status transition function (lifecycle, cancel, reject, complete)
create or replace function public.update_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default null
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
      -- MVP rule: students may cancel only before canteen accepts
      if v_order.order_status <> 'placed' then
        raise exception 'Students can only cancel orders before the canteen accepts them'
          using errcode = '42501';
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

    perform private.restore_order_stock_once(v_order.id);

    update public.orders
    set
      order_status = 'rejected',
      cancellation_reason = coalesce(v_clean_reason, cancellation_reason)
    where id = v_order.id
    returning * into v_order;

    return v_order;
  end if;

  -- Lifecycle progression: placed -> accepted -> preparing -> ready_for_pickup -> completed
  if not v_is_staff then
    raise exception 'Only authorized canteen staff can advance order status' using errcode = '42501';
  end if;

  if v_order.order_status = 'placed' and p_new_status = 'accepted' then
    update public.orders
    set
      order_status = 'accepted',
      accepted_at = pg_catalog.now()
    where id = v_order.id
    returning * into v_order;
    return v_order;

  elsif v_order.order_status = 'accepted' and p_new_status = 'preparing' then
    update public.orders
    set order_status = 'preparing'
    where id = v_order.id
    returning * into v_order;
    return v_order;

  elsif v_order.order_status = 'preparing' and p_new_status = 'ready_for_pickup' then
    update public.orders
    set
      order_status = 'ready_for_pickup',
      ready_at = pg_catalog.now()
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
      completed_at = pg_catalog.now()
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

-- 5. Dedicated convenience functions for cancel, reject, payment, and completion
create or replace function public.cancel_order(
  p_order_id uuid,
  p_reason text default null
)
returns public.orders
language sql
security definer
set search_path = ''
as $$
  select public.update_order_status(p_order_id, 'cancelled'::public.order_status, p_reason);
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
  select public.update_order_status(p_order_id, 'rejected'::public.order_status, p_reason);
$$;

create or replace function public.complete_order(
  p_order_id uuid
)
returns public.orders
language sql
security definer
set search_path = ''
as $$
  select public.update_order_status(p_order_id, 'completed'::public.order_status, null);
$$;

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_payment_method public.payment_method
)
returns public.orders
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_order public.orders%rowtype;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_order_id is null or p_payment_method is null then
    raise exception 'Order ID and payment method (cash or upi) are required' using errcode = '22023';
  end if;

  select *
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  if not private.is_canteen_staff(v_order.canteen_id) then
    raise exception 'Only authorized canteen staff can record payments' using errcode = '42501';
  end if;

  if v_order.order_status in ('cancelled', 'rejected') then
    raise exception 'Cannot record payment for a % order', v_order.order_status
      using errcode = 'P0001';
  end if;

  if v_order.payment_status = 'paid' then
    raise exception 'Order payment has already been recorded' using errcode = 'P0001';
  end if;

  update public.orders
  set
    payment_status = 'paid',
    payment_method = p_payment_method,
    paid_at = pg_catalog.now()
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

-- 6. Function execution grants (authenticated users only; authorization enforced inside)
revoke all on function public.place_order(uuid, timestamptz, text, jsonb) from public, anon;
revoke all on function public.update_order_status(uuid, public.order_status, text) from public, anon;
revoke all on function public.cancel_order(uuid, text) from public, anon;
revoke all on function public.reject_order(uuid, text) from public, anon;
revoke all on function public.complete_order(uuid) from public, anon;
revoke all on function public.record_order_payment(uuid, public.payment_method) from public, anon;

grant execute on function public.place_order(uuid, timestamptz, text, jsonb) to authenticated;
grant execute on function public.update_order_status(uuid, public.order_status, text) to authenticated;
grant execute on function public.cancel_order(uuid, text) to authenticated;
grant execute on function public.reject_order(uuid, text) to authenticated;
grant execute on function public.complete_order(uuid) to authenticated;
grant execute on function public.record_order_payment(uuid, public.payment_method) to authenticated;

-- 7. Prepare Supabase Realtime for orders table
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'orders'
    ) then
      alter publication supabase_realtime add table public.orders;
    end if;
  end if;
end;
$$;
