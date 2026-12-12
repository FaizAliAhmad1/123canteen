-- Migration 7: Canteen Dashboard Aggregation RPC and Supporting Partial Indexes

create index if not exists orders_canteen_paid_at_idx
  on public.orders (canteen_id, paid_at)
  where payment_status = 'paid';

create index if not exists orders_canteen_completed_at_idx
  on public.orders (canteen_id, completed_at)
  where order_status = 'completed';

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
  where mi.canteen_id = p_canteen_id;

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

revoke all on function public.get_canteen_dashboard_summary(uuid) from public, anon;
grant execute on function public.get_canteen_dashboard_summary(uuid) to authenticated;
