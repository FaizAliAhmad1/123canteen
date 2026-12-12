-- Migration 9: Student Menu RPC (excludes out-of-stock/inactive/archived & hides internal stock) and RLS update

-- 1. Enforce stock_quantity > 0 for student SELECTs on menu_items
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
      and stock_quantity > 0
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

-- 2. Student-safe menu & operational status RPC (SECURITY INVOKER, never returns internal stock_quantity)
create or replace function public.get_student_canteen_menu(p_canteen_id uuid)
returns jsonb
language plpgsql
stable
security invoker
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
  v_categories jsonb;
  v_items jsonb;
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
    raise exception 'Only students with completed onboarding can access the student menu'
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

  -- Active categories that have at least one visible orderable item, sorted by display_order
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', mc.id,
        'name', mc.name,
        'display_order', mc.display_order
      )
      order by mc.display_order asc, mc.name asc
    ),
    '[]'::jsonb
  ) into v_categories
  from public.menu_categories mc
  where mc.canteen_id = p_canteen_id
    and mc.is_active = true
    and exists (
      select 1
      from public.menu_items mi
      where mi.canteen_id = p_canteen_id
        and mi.category_id = mc.id
        and mi.is_archived = false
        and mi.is_available = true
        and mi.stock_quantity > 0
    );

  -- Orderable food items (never exposes stock_quantity or admin fields)
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', mi.id,
        'category_id', mi.category_id,
        'category_name', mc.name,
        'category_display_order', mc.display_order,
        'name', mi.name,
        'description', mi.description,
        'image_url', mi.image_url,
        'price', mi.price
      )
      order by mc.display_order asc, mi.name asc
    ),
    '[]'::jsonb
  ) into v_items
  from public.menu_items mi
  join public.menu_categories mc
    on mc.id = mi.category_id
   and mc.canteen_id = mi.canteen_id
  where mi.canteen_id = p_canteen_id
    and mc.is_active = true
    and mi.is_archived = false
    and mi.is_available = true
    and mi.stock_quantity > 0;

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
    'categories', v_categories,
    'items', v_items
  );
end;
$$;

revoke all on function public.get_student_canteen_menu(uuid) from public, anon;
grant execute on function public.get_student_canteen_menu(uuid) to authenticated;
