-- Migration 13: Phase 10 Order Token Verification, Atomic Pay at Pickup & Completion, Staff Attribution, Revenue Breakdown, & Payment History

-- 1. Staff accountability & idempotent pickup completion tracking on orders
alter table public.orders
  add column if not exists paid_by uuid references public.profiles(id) on delete set null,
  add column if not exists completed_by uuid references public.profiles(id) on delete set null,
  add column if not exists pickup_idempotency_key text;

create unique index if not exists orders_canteen_pickup_idempotency_idx
  on public.orders (canteen_id, pickup_idempotency_key)
  where pickup_idempotency_key is not null;

-- 2. Allow assigned canteen staff to read colleague display names for payment/completion attribution
create or replace function private.can_canteen_admin_view_colleague(p_target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.canteen_staff cs1
    join public.canteen_staff cs2 on cs1.canteen_id = cs2.canteen_id
    join public.profiles p on p.id = cs1.user_id
    where cs1.user_id = (select auth.uid())
      and cs2.user_id = p_target_user_id
      and p.role = 'canteen_admin'
  );
$$;

revoke all on function private.can_canteen_admin_view_colleague(uuid) from public, anon;
grant execute on function private.can_canteen_admin_view_colleague(uuid) to authenticated;

drop policy if exists profiles_select_policy on public.profiles;
create policy profiles_select_policy
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select private.can_canteen_admin_view_student(id))
    or (select private.can_canteen_admin_view_colleague(id))
  );

-- 3. Update record_order_payment to enforce ready_for_pickup status, track paid_by, and support optimistic concurrency
drop function if exists public.record_order_payment(uuid, public.payment_method);

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_payment_method public.payment_method,
  p_expected_updated_at timestamptz default null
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

  if v_order.order_status = 'completed' then
    raise exception 'Order % has already been collected and completed', v_order.order_number
      using errcode = '40001';
  end if;

  if v_order.order_status <> 'ready_for_pickup' then
    raise exception 'Order % must be Ready for Pickup before recording counter payment', v_order.order_number
      using errcode = 'P0001';
  end if;

  if v_order.payment_status = 'paid' then
    raise exception 'Order payment has already been recorded' using errcode = '40001';
  end if;

  if p_expected_updated_at is not null and v_order.updated_at <> p_expected_updated_at then
    raise exception 'Order % was already updated by another staff session. Refresh before collecting payment.',
      v_order.order_number
      using errcode = '40001';
  end if;

  update public.orders
  set
    payment_status = 'paid',
    payment_method = p_payment_method,
    paid_at = pg_catalog.clock_timestamp(),
    paid_by = v_user_id
  where id = v_order.id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.record_order_payment(uuid, public.payment_method, timestamptz) from public, anon;
grant execute on function public.record_order_payment(uuid, public.payment_method, timestamptz) to authenticated;

-- 4. Update update_order_status completion branch so completed_by is also recorded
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
      completed_at = pg_catalog.clock_timestamp(),
      completed_by = v_user_id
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

-- 5. Single atomic transactional Pickup Completion + Payment Recording RPC (with idempotent recovery)
create or replace function public.complete_pickup_order(
  p_order_id uuid,
  p_payment_method public.payment_method default null,
  p_pickup_idempotency_key text default null,
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_order public.orders%rowtype;
  v_clean_key text;
  v_now timestamptz;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_order_id is null then
    raise exception 'Order ID is required' using errcode = '22023';
  end if;

  v_clean_key := nullif(trim(coalesce(p_pickup_idempotency_key, '')), '');

  select *
  into v_order
  from public.orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;

  if not private.is_canteen_staff(v_order.canteen_id) then
    raise exception 'Only authorized canteen staff can complete pickup orders' using errcode = '42501';
  end if;

  -- Idempotent network recovery for an already-completed order using the same pickup completion key
  if v_order.order_status = 'completed' then
    if v_clean_key is not null and v_order.pickup_idempotency_key = v_clean_key then
      return jsonb_build_object(
        'idempotent_replay', true,
        'order', row_to_json(v_order)
      );
    end if;
    raise exception 'Order % has already been collected and completed', v_order.order_number
      using errcode = '40001';
  end if;

  if v_order.order_status in ('cancelled', 'rejected') then
    raise exception 'Cannot collect a % order', v_order.order_status
      using errcode = 'P0001';
  end if;

  if v_order.order_status <> 'ready_for_pickup' then
    raise exception 'Order % is currently "%" and is not ready for collection yet',
      v_order.order_number, v_order.order_status
      using errcode = 'P0001';
  end if;

  if p_expected_updated_at is not null and v_order.updated_at <> p_expected_updated_at then
    raise exception 'Order % was already updated by another staff session. Refresh to verify latest status.',
      v_order.order_number
      using errcode = '40001';
  end if;

  v_now := pg_catalog.clock_timestamp();

  if v_order.payment_status = 'unpaid' then
    if p_payment_method is null then
      raise exception 'Payment method (cash or upi) is required to complete an unpaid order'
        using errcode = '22023';
    end if;

    update public.orders
    set
      payment_status = 'paid',
      payment_method = p_payment_method,
      paid_at = v_now,
      paid_by = v_user_id,
      order_status = 'completed',
      completed_at = v_now,
      completed_by = v_user_id,
      pickup_idempotency_key = coalesce(v_clean_key, pickup_idempotency_key)
    where id = v_order.id
    returning * into v_order;
  else
    -- Already paid earlier: complete handover without modifying original payment details or re-charging
    if p_payment_method is not null and p_payment_method <> v_order.payment_method then
      raise exception 'Order payment was already recorded via %; complete handover without re-charging.',
        upper(v_order.payment_method::text)
        using errcode = '40001';
    end if;

    update public.orders
    set
      order_status = 'completed',
      completed_at = v_now,
      completed_by = v_user_id,
      pickup_idempotency_key = coalesce(v_clean_key, pickup_idempotency_key)
    where id = v_order.id
    returning * into v_order;
  end if;

  return jsonb_build_object(
    'idempotent_replay', false,
    'order', row_to_json(v_order)
  );
end;
$$;

revoke all on function public.complete_pickup_order(uuid, public.payment_method, text, timestamptz) from public, anon;
grant execute on function public.complete_pickup_order(uuid, public.payment_method, text, timestamptz) to authenticated;

-- 6. Extend Dashboard Summary RPC with Cash/UPI breakdown, paid count, and outstanding ready amount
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
    )::numeric(10, 2) as today_revenue,
    coalesce(
      sum(o.total_amount) filter (
        where o.payment_status = 'paid'
          and o.payment_method = 'cash'
          and o.paid_at is not null
          and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
      ),
      0
    )::numeric(10, 2) as today_cash_revenue,
    coalesce(
      sum(o.total_amount) filter (
        where o.payment_status = 'paid'
          and o.payment_method = 'upi'
          and o.paid_at is not null
          and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
      ),
      0
    )::numeric(10, 2) as today_upi_revenue,
    count(*) filter (
      where o.payment_status = 'paid'
        and o.paid_at is not null
        and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
    )::integer as today_paid_orders,
    coalesce(
      sum(o.total_amount) filter (
        where o.order_status = 'ready_for_pickup'
          and o.payment_status = 'unpaid'
      ),
      0
    )::numeric(10, 2) as ready_unpaid_amount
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
    and mi.is_archived = false;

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
      'today_cash_revenue', coalesce(v_order_stats.today_cash_revenue, 0),
      'today_upi_revenue', coalesce(v_order_stats.today_upi_revenue, 0),
      'today_paid_orders', coalesce(v_order_stats.today_paid_orders, 0),
      'ready_unpaid_amount', coalesce(v_order_stats.ready_unpaid_amount, 0),
      'total_items', coalesce(v_menu_stats.total_items, 0),
      'unavailable_items', coalesce(v_menu_stats.unavailable_items, 0)
    ),
    'recent_orders', v_recent_orders
  );
end;
$$;

-- 7. Pickup Counter Workspace & Exact Token Verification RPC (SECURITY INVOKER)
create or replace function public.get_canteen_pickup_workspace(
  p_canteen_id uuid,
  p_token_query text default null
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
  v_slot_duration integer := 15;
  v_local_today date;
  v_clean_token text;
  v_stats jsonb;
  v_verified_order jsonb := null;
  v_ready_orders jsonb := '[]'::jsonb;
  v_recent_completed jsonb := '[]'::jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to access pickup counter for this canteen' using errcode = '42501';
  end if;

  select c.id, c.name, c.is_active, col.name as college_name
  into v_canteen
  from public.canteens c
  join public.colleges col on col.id = c.college_id
  where c.id = p_canteen_id;

  if not found then
    raise exception 'Canteen not found' using errcode = 'P0002';
  end if;

  select cs.slot_duration_minutes, cs.timezone
  into v_settings
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id;

  v_tz := coalesce(nullif(trim(v_settings.timezone), ''), 'Asia/Kolkata');
  v_slot_duration := coalesce(v_settings.slot_duration_minutes, 15);
  v_local_today := (pg_catalog.timezone(v_tz, pg_catalog.clock_timestamp()))::date;
  v_clean_token := nullif(trim(coalesce(p_token_query, '')), '');

  -- Pickup Counter Statistics
  select jsonb_build_object(
    'ready_for_pickup_count', count(*) filter (where o.order_status = 'ready_for_pickup')::integer,
    'collected_today_count', count(*) filter (
      where o.order_status = 'completed'
        and (pg_catalog.timezone(v_tz, coalesce(o.completed_at, o.updated_at)))::date = v_local_today
    )::integer,
    'payments_collected_today_amount', coalesce(
      sum(o.total_amount) filter (
        where o.payment_status = 'paid'
          and o.paid_at is not null
          and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
      ),
      0
    )::numeric(10, 2),
    'payments_collected_today_count', count(*) filter (
      where o.payment_status = 'paid'
        and o.paid_at is not null
        and (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
    )::integer,
    'overdue_pickup_count', count(*) filter (
      where o.order_status = 'ready_for_pickup'
        and pg_catalog.clock_timestamp() > (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
    )::integer
  )
  into v_stats
  from public.orders o
  where o.canteen_id = p_canteen_id;

  -- Exact token lookup scoped strictly to selected canteen
  if v_clean_token is not null then
    select jsonb_build_object(
      'id', o.id,
      'canteen_id', o.canteen_id,
      'canteen_name', v_canteen.name,
      'order_number', o.order_number,
      'order_status', o.order_status,
      'payment_status', o.payment_status,
      'payment_method', o.payment_method,
      'total_amount', o.total_amount,
      'requested_pickup_time', o.requested_pickup_time,
      'pickup_slot_end', o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration),
      'cancellation_reason', o.cancellation_reason,
      'created_at', o.created_at,
      'updated_at', o.updated_at,
      'accepted_at', o.accepted_at,
      'preparing_at', o.preparing_at,
      'ready_at', o.ready_at,
      'completed_at', o.completed_at,
      'paid_at', o.paid_at,
      'student_name', stu.full_name,
      'college_name', col.name,
      'paid_by_name', payer.full_name,
      'completed_by_name', completer.full_name,
      'is_overdue', (
        o.order_status = 'ready_for_pickup'
        and pg_catalog.clock_timestamp() > (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
      ),
      'overdue_minutes', case
        when o.order_status = 'ready_for_pickup'
          and pg_catalog.clock_timestamp() > (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
          then greatest(1, floor(extract(epoch from (pg_catalog.clock_timestamp() - (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration)))) / 60)::integer)
        else 0
      end,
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
          where oi.order_id = o.id
        ),
        '[]'::jsonb
      )
    )
    into v_verified_order
    from public.orders o
    join public.profiles stu on stu.id = o.student_id
    join public.colleges col on col.id = stu.college_id
    left join public.profiles payer on payer.id = o.paid_by
    left join public.profiles completer on completer.id = o.completed_by
    where o.canteen_id = p_canteen_id
      and lower(trim(o.order_number)) = lower(v_clean_token)
    limit 1;
  end if;

  -- Active Ready for Pickup list sorted by requested pickup time
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'canteen_id', o.canteen_id,
        'canteen_name', v_canteen.name,
        'order_number', o.order_number,
        'order_status', o.order_status,
        'payment_status', o.payment_status,
        'payment_method', o.payment_method,
        'total_amount', o.total_amount,
        'requested_pickup_time', o.requested_pickup_time,
        'pickup_slot_end', o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration),
        'created_at', o.created_at,
        'updated_at', o.updated_at,
        'ready_at', o.ready_at,
        'paid_at', o.paid_at,
        'student_name', stu.full_name,
        'college_name', col.name,
        'paid_by_name', payer.full_name,
        'is_overdue', (
          pg_catalog.clock_timestamp() > (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
        ),
        'overdue_minutes', case
          when pg_catalog.clock_timestamp() > (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration))
            then greatest(1, floor(extract(epoch from (pg_catalog.clock_timestamp() - (o.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration)))) / 60)::integer)
          else 0
        end,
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
            where oi.order_id = o.id
          ),
          '[]'::jsonb
        )
      )
      order by o.requested_pickup_time asc, o.ready_at asc nulls last, o.created_at asc
    ),
    '[]'::jsonb
  )
  into v_ready_orders
  from public.orders o
  join public.profiles stu on stu.id = o.student_id
  join public.colleges col on col.id = stu.college_id
  left join public.profiles payer on payer.id = o.paid_by
  where o.canteen_id = p_canteen_id
    and o.order_status = 'ready_for_pickup';

  -- Recently completed orders (latest 15)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', comp.id,
        'order_number', comp.order_number,
        'order_status', comp.order_status,
        'payment_status', comp.payment_status,
        'payment_method', comp.payment_method,
        'total_amount', comp.total_amount,
        'requested_pickup_time', comp.requested_pickup_time,
        'pickup_slot_end', comp.requested_pickup_time + pg_catalog.make_interval(mins => v_slot_duration),
        'created_at', comp.created_at,
        'completed_at', comp.completed_at,
        'paid_at', comp.paid_at,
        'student_name', comp.student_name,
        'college_name', comp.college_name,
        'paid_by_name', comp.paid_by_name,
        'completed_by_name', comp.completed_by_name,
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
            where oi.order_id = comp.id
          ),
          '[]'::jsonb
        )
      )
      order by comp.completed_at desc nulls last, comp.updated_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_completed
  from (
    select
      o.*,
      stu.full_name as student_name,
      col.name as college_name,
      payer.full_name as paid_by_name,
      completer.full_name as completed_by_name
    from public.orders o
    join public.profiles stu on stu.id = o.student_id
    join public.colleges col on col.id = stu.college_id
    left join public.profiles payer on payer.id = o.paid_by
    left join public.profiles completer on completer.id = o.completed_by
    where o.canteen_id = p_canteen_id
      and o.order_status = 'completed'
    order by o.completed_at desc nulls last, o.updated_at desc
    limit 15
  ) comp;

  return jsonb_build_object(
    'canteen', jsonb_build_object(
      'id', v_canteen.id,
      'name', v_canteen.name,
      'college_name', v_canteen.college_name
    ),
    'timezone', v_tz,
    'slot_duration_minutes', v_slot_duration,
    'server_now', pg_catalog.clock_timestamp(),
    'token_searched', v_clean_token,
    'stats', v_stats,
    'verified_order', v_verified_order,
    'ready_orders', v_ready_orders,
    'recent_completed_orders', v_recent_completed
  );
end;
$$;

revoke all on function public.get_canteen_pickup_workspace(uuid, text) from public, anon;
grant execute on function public.get_canteen_pickup_workspace(uuid, text) to authenticated;

-- 8. Canteen Payment History RPC (filtered & paginated over orders.payment_status = 'paid')
create or replace function public.get_canteen_payment_history(
  p_canteen_id uuid,
  p_date_preset text default 'today',
  p_date_from date default null,
  p_date_to date default null,
  p_payment_method text default 'all',
  p_search text default null,
  p_limit integer default 20,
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
  v_tz text;
  v_local_today date;
  v_method_filter text;
  v_search_pattern text;
  v_safe_limit integer;
  v_safe_offset integer;
  v_summary jsonb;
  v_total_count integer := 0;
  v_payments jsonb := '[]'::jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null then
    raise exception 'Canteen ID is required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to view payment history for this canteen' using errcode = '42501';
  end if;

  select coalesce(nullif(trim(cs.timezone), ''), 'Asia/Kolkata')
  into v_tz
  from public.canteen_settings cs
  where cs.canteen_id = p_canteen_id;

  v_tz := coalesce(v_tz, 'Asia/Kolkata');
  v_local_today := (pg_catalog.timezone(v_tz, pg_catalog.clock_timestamp()))::date;

  v_method_filter := coalesce(nullif(trim(p_payment_method), ''), 'all');
  if v_method_filter not in ('all', 'cash', 'upi') then
    v_method_filter := 'all';
  end if;

  v_search_pattern := case
    when nullif(trim(coalesce(p_search, '')), '') is not null
      then '%' || trim(p_search) || '%'
    else null
  end;
  v_safe_limit := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_safe_offset := greatest(coalesce(p_offset, 0), 0);

  with date_filtered as (
    select
      o.id,
      o.order_number,
      o.total_amount,
      o.payment_status,
      o.payment_method,
      o.order_status,
      o.paid_at,
      stu.full_name as student_name,
      payer.full_name as recorded_by_name
    from public.orders o
    join public.profiles stu on stu.id = o.student_id
    left join public.profiles payer on payer.id = o.paid_by
    where o.canteen_id = p_canteen_id
      and o.payment_status = 'paid'
      and o.paid_at is not null
      and (
        v_search_pattern is null
        or o.order_number ilike v_search_pattern
        or stu.full_name ilike v_search_pattern
      )
      and (
        case coalesce(p_date_preset, 'today')
          when 'all' then true
          when 'today' then (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today
          when 'yesterday' then (pg_catalog.timezone(v_tz, o.paid_at))::date = v_local_today - 1
          when 'last_7_days' then (pg_catalog.timezone(v_tz, o.paid_at))::date >= v_local_today - 6
          when 'custom' then (
            (pg_catalog.timezone(v_tz, o.paid_at))::date >= coalesce(p_date_from, '1900-01-01'::date)
            and (pg_catalog.timezone(v_tz, o.paid_at))::date <= coalesce(p_date_to, '2999-12-31'::date)
          )
          else true
        end
      )
  ),
  method_filtered as (
    select *
    from date_filtered df
    where v_method_filter = 'all' or df.payment_method::text = v_method_filter
  )
  select
    jsonb_build_object(
      'total_amount', coalesce(sum(df.total_amount), 0)::numeric(10, 2),
      'total_count', count(*)::integer,
      'cash_amount', coalesce(sum(df.total_amount) filter (where df.payment_method = 'cash'), 0)::numeric(10, 2),
      'cash_count', count(*) filter (where df.payment_method = 'cash')::integer,
      'upi_amount', coalesce(sum(df.total_amount) filter (where df.payment_method = 'upi'), 0)::numeric(10, 2),
      'upi_count', count(*) filter (where df.payment_method = 'upi')::integer
    ),
    (select count(*)::integer from method_filtered),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.id,
            'order_number', p.order_number,
            'student_name', p.student_name,
            'total_amount', p.total_amount,
            'payment_method', p.payment_method,
            'payment_status', p.payment_status,
            'order_status', p.order_status,
            'paid_at', p.paid_at,
            'recorded_by_name', p.recorded_by_name
          )
          order by p.paid_at desc, p.id desc
        )
        from (
          select *
          from method_filtered mf
          order by mf.paid_at desc, mf.id desc
          limit v_safe_limit
          offset v_safe_offset
        ) p
      ),
      '[]'::jsonb
    )
  into v_summary, v_total_count, v_payments
  from date_filtered df;

  return jsonb_build_object(
    'timezone', v_tz,
    'summary', v_summary,
    'total_filtered_count', v_total_count,
    'payments', v_payments
  );
end;
$$;

revoke all on function public.get_canteen_payment_history(uuid, text, date, date, text, text, integer, integer) from public, anon;
grant execute on function public.get_canteen_payment_history(uuid, text, date, date, text, text, integer, integer) to authenticated;
