-- Migration 12: Phase 9 Realtime Publication for canteen_settings & Student Order History/Tracking RPCs

-- 1. Add canteen_settings to supabase_realtime so students see live ordering pause/resume & hours changes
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

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'canteen_settings'
    ) then
      alter publication supabase_realtime add table public.canteen_settings;
    end if;
  end if;
end;
$$;

-- 2. Student Orders Feed RPC (Active Orders sorted by pickup time + Paginated Filterable Order History)
--    SECURITY DEFINER ensures historical canteen names & order items remain accessible even if a canteen/menu item is later deactivated,
--    while strictly enforcing o.student_id = auth.uid() and student role.
create or replace function public.get_student_orders_feed(
  p_history_status text default 'all',
  p_history_date_range text default 'all',
  p_history_limit integer default 15,
  p_history_offset integer default 0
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
  v_status_filter text;
  v_date_filter text;
  v_safe_limit integer;
  v_safe_offset integer;
  v_active_orders jsonb := '[]'::jsonb;
  v_history_total integer := 0;
  v_history_orders jsonb := '[]'::jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select p.id, p.role
  into v_profile
  from public.profiles p
  where p.id = v_user_id;

  if not found or v_profile.role <> 'student' then
    raise exception 'Only students can access student orders' using errcode = '42501';
  end if;

  v_status_filter := coalesce(nullif(trim(p_history_status), ''), 'all');
  if v_status_filter not in ('all', 'completed', 'cancelled', 'rejected') then
    v_status_filter := 'all';
  end if;

  v_date_filter := coalesce(nullif(trim(p_history_date_range), ''), 'all');
  if v_date_filter not in ('all', 'last_7_days', 'last_30_days') then
    v_date_filter := 'all';
  end if;

  v_safe_limit := least(greatest(coalesce(p_history_limit, 15), 1), 50);
  v_safe_offset := greatest(coalesce(p_history_offset, 0), 0);

  -- Active orders across any authorized canteen, sorted by requested pickup time
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'canteen_id', o.canteen_id,
        'canteen_name', c.name,
        'canteen_is_active', c.is_active,
        'timezone', coalesce(nullif(trim(cs.timezone), ''), 'Asia/Kolkata'),
        'slot_duration_minutes', coalesce(cs.slot_duration_minutes, 15),
        'pickup_slot_end', o.requested_pickup_time + pg_catalog.make_interval(mins => coalesce(cs.slot_duration_minutes, 15)),
        'order_number', o.order_number,
        'total_amount', o.total_amount,
        'order_status', o.order_status,
        'payment_status', o.payment_status,
        'payment_method', o.payment_method,
        'requested_pickup_time', o.requested_pickup_time,
        'cancellation_reason', o.cancellation_reason,
        'created_at', o.created_at,
        'updated_at', o.updated_at,
        'accepted_at', o.accepted_at,
        'preparing_at', o.preparing_at,
        'ready_at', o.ready_at,
        'completed_at', o.completed_at,
        'paid_at', o.paid_at,
        'items', coalesce(
          (
            select jsonb_agg(
              jsonb_build_object(
                'id', oi.id,
                'order_id', oi.order_id,
                'menu_item_id', oi.menu_item_id,
                'item_name', oi.item_name,
                'quantity', oi.quantity,
                'unit_price', oi.unit_price,
                'subtotal', oi.subtotal,
                'created_at', oi.created_at
              )
              order by oi.created_at asc, oi.id asc
            )
            from public.order_items oi
            where oi.order_id = o.id
          ),
          '[]'::jsonb
        )
      )
      order by
        case when o.order_status = 'ready_for_pickup' then 0 else 1 end asc,
        o.requested_pickup_time asc,
        o.created_at asc
    ),
    '[]'::jsonb
  )
  into v_active_orders
  from public.orders o
  join public.canteens c on c.id = o.canteen_id
  left join public.canteen_settings cs on cs.canteen_id = o.canteen_id
  where o.student_id = v_user_id
    and o.order_status in ('placed', 'accepted', 'preparing', 'ready_for_pickup');

  -- Filtered historical orders count & paginated rows (newest to oldest)
  with filtered_history as (
    select
      o.*,
      c.name as canteen_name,
      c.is_active as canteen_is_active,
      coalesce(nullif(trim(cs.timezone), ''), 'Asia/Kolkata') as tz,
      coalesce(cs.slot_duration_minutes, 15) as slot_dur
    from public.orders o
    join public.canteens c on c.id = o.canteen_id
    left join public.canteen_settings cs on cs.canteen_id = o.canteen_id
    where o.student_id = v_user_id
      and o.order_status in ('completed', 'cancelled', 'rejected')
      and (v_status_filter = 'all' or o.order_status::text = v_status_filter)
      and (
        v_date_filter = 'all'
        or (v_date_filter = 'last_7_days' and o.created_at >= pg_catalog.clock_timestamp() - interval '7 days')
        or (v_date_filter = 'last_30_days' and o.created_at >= pg_catalog.clock_timestamp() - interval '30 days')
      )
  )
  select
    (select count(*)::integer from filtered_history),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', h.id,
            'canteen_id', h.canteen_id,
            'canteen_name', h.canteen_name,
            'canteen_is_active', h.canteen_is_active,
            'timezone', h.tz,
            'slot_duration_minutes', h.slot_dur,
            'pickup_slot_end', h.requested_pickup_time + pg_catalog.make_interval(mins => h.slot_dur),
            'order_number', h.order_number,
            'total_amount', h.total_amount,
            'order_status', h.order_status,
            'payment_status', h.payment_status,
            'payment_method', h.payment_method,
            'requested_pickup_time', h.requested_pickup_time,
            'cancellation_reason', h.cancellation_reason,
            'created_at', h.created_at,
            'updated_at', h.updated_at,
            'accepted_at', h.accepted_at,
            'preparing_at', h.preparing_at,
            'ready_at', h.ready_at,
            'completed_at', h.completed_at,
            'paid_at', h.paid_at,
            'items', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'id', oi.id,
                    'order_id', oi.order_id,
                    'menu_item_id', oi.menu_item_id,
                    'item_name', oi.item_name,
                    'quantity', oi.quantity,
                    'unit_price', oi.unit_price,
                    'subtotal', oi.subtotal,
                    'created_at', oi.created_at
                  )
                  order by oi.created_at asc, oi.id asc
                )
                from public.order_items oi
                where oi.order_id = h.id
              ),
              '[]'::jsonb
            )
          )
          order by h.created_at desc, h.id desc
        )
        from (
          select *
          from filtered_history fh
          order by fh.created_at desc, fh.id desc
          limit v_safe_limit
          offset v_safe_offset
        ) h
      ),
      '[]'::jsonb
    )
  into v_history_total, v_history_orders;

  return jsonb_build_object(
    'active_orders', v_active_orders,
    'history_total_count', v_history_total,
    'history_orders', v_history_orders
  );
end;
$$;

revoke all on function public.get_student_orders_feed(text, text, integer, integer) from public, anon;
grant execute on function public.get_student_orders_feed(text, text, integer, integer) to authenticated;

-- 3. Single Student Order Detail RPC (strictly scoped to student_id = auth.uid(), preserves canteen name even if canteen becomes inactive)
create or replace function public.get_student_order_detail(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_profile record;
  v_result jsonb;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_order_id is null then
    raise exception 'Order ID is required' using errcode = '22023';
  end if;

  select p.id, p.role
  into v_profile
  from public.profiles p
  where p.id = v_user_id;

  if not found or v_profile.role <> 'student' then
    raise exception 'Only students can view student order details' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', o.id,
    'canteen_id', o.canteen_id,
    'canteen_name', c.name,
    'canteen_is_active', c.is_active,
    'timezone', coalesce(nullif(trim(cs.timezone), ''), 'Asia/Kolkata'),
    'slot_duration_minutes', coalesce(cs.slot_duration_minutes, 15),
    'pickup_slot_end', o.requested_pickup_time + pg_catalog.make_interval(mins => coalesce(cs.slot_duration_minutes, 15)),
    'order_number', o.order_number,
    'total_amount', o.total_amount,
    'order_status', o.order_status,
    'payment_status', o.payment_status,
    'payment_method', o.payment_method,
    'requested_pickup_time', o.requested_pickup_time,
    'cancellation_reason', o.cancellation_reason,
    'created_at', o.created_at,
    'updated_at', o.updated_at,
    'accepted_at', o.accepted_at,
    'preparing_at', o.preparing_at,
    'ready_at', o.ready_at,
    'completed_at', o.completed_at,
    'paid_at', o.paid_at,
    'items', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', oi.id,
            'order_id', oi.order_id,
            'menu_item_id', oi.menu_item_id,
            'item_name', oi.item_name,
            'quantity', oi.quantity,
            'unit_price', oi.unit_price,
            'subtotal', oi.subtotal,
            'created_at', oi.created_at
          )
          order by oi.created_at asc, oi.id asc
        )
        from public.order_items oi
        where oi.order_id = o.id
      ),
      '[]'::jsonb
    )
  )
  into v_result
  from public.orders o
  join public.canteens c on c.id = o.canteen_id
  left join public.canteen_settings cs on cs.canteen_id = o.canteen_id
  where o.id = p_order_id
    and o.student_id = v_user_id;

  return v_result;
end;
$$;

revoke all on function public.get_student_order_detail(uuid) from public, anon;
grant execute on function public.get_student_order_detail(uuid) to authenticated;
