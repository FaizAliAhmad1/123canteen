-- Migration 2: Least-Privilege Grants, Private RLS Helpers, and Row Level Security

-- 1. Grant usage on private schema only to authenticated (schema is not exposed via Data API)
grant usage on schema private to authenticated;

-- 2. Private SECURITY DEFINER helpers for non-recursive RLS evaluation
create or replace function private.current_user_college_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p.college_id
  from public.profiles p
  where p.id = (select auth.uid());
$$;

create or replace function private.is_canteen_staff(p_canteen_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.canteen_staff cs
    join public.profiles p on p.id = cs.user_id
    where cs.canteen_id = p_canteen_id
      and cs.user_id = (select auth.uid())
      and p.role = 'canteen_admin'
  );
$$;

create or replace function private.can_canteen_admin_view_student(p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orders o
    join public.canteen_staff cs on cs.canteen_id = o.canteen_id
    join public.profiles p on p.id = cs.user_id
    where o.student_id = p_student_id
      and cs.user_id = (select auth.uid())
      and p.role = 'canteen_admin'
  );
$$;

revoke all on function private.current_user_college_id() from public, anon;
revoke all on function private.is_canteen_staff(uuid) from public, anon;
revoke all on function private.can_canteen_admin_view_student(uuid) from public, anon;

grant execute on function private.current_user_college_id() to authenticated;
grant execute on function private.is_canteen_staff(uuid) to authenticated;
grant execute on function private.can_canteen_admin_view_student(uuid) to authenticated;

-- 3. Least-privilege table grants
revoke all on all tables in schema public from anon, authenticated;

grant select on public.colleges to authenticated;
grant select on public.canteens to authenticated;
grant update (name, is_active) on public.canteens to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;

grant select on public.canteen_staff to authenticated;

grant select, insert, update, delete on public.menu_categories to authenticated;
grant select, insert, update, delete on public.menu_items to authenticated;
grant select, insert, update on public.canteen_settings to authenticated;

-- Direct writes to orders & order_items are forbidden; mutations go through validated RPC functions
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;

-- 4. Enable Row Level Security on all application tables
alter table public.colleges enable row level security;
alter table public.canteens enable row level security;
alter table public.profiles enable row level security;
alter table public.canteen_staff enable row level security;
alter table public.menu_categories enable row level security;
alter table public.menu_items enable row level security;
alter table public.canteen_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- 5. RLS Policies

-- colleges
create policy colleges_select_policy
  on public.colleges
  for select
  to authenticated
  using (
    is_active = true
    and id = (select private.current_user_college_id())
  );

-- canteens
create policy canteens_select_policy
  on public.canteens
  for select
  to authenticated
  using (
    (is_active = true and college_id = (select private.current_user_college_id()))
    or (select private.is_canteen_staff(id))
  );

create policy canteens_update_policy
  on public.canteens
  for update
  to authenticated
  using ((select private.is_canteen_staff(id)))
  with check ((select private.is_canteen_staff(id)));

-- profiles
create policy profiles_select_policy
  on public.profiles
  for select
  to authenticated
  using (
    (select auth.uid()) = id
    or (select private.can_canteen_admin_view_student(id))
  );

create policy profiles_update_own_policy
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- canteen_staff
create policy canteen_staff_select_own_policy
  on public.canteen_staff
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- menu_categories
create policy menu_categories_select_policy
  on public.menu_categories
  for select
  to authenticated
  using (
    (select private.is_canteen_staff(canteen_id))
    or (
      is_active = true
      and exists (
        select 1
        from public.canteens c
        where c.id = canteen_id
          and c.is_active = true
          and c.college_id = (select private.current_user_college_id())
      )
    )
  );

create policy menu_categories_insert_policy
  on public.menu_categories
  for insert
  to authenticated
  with check ((select private.is_canteen_staff(canteen_id)));

create policy menu_categories_update_policy
  on public.menu_categories
  for update
  to authenticated
  using ((select private.is_canteen_staff(canteen_id)))
  with check ((select private.is_canteen_staff(canteen_id)));

create policy menu_categories_delete_policy
  on public.menu_categories
  for delete
  to authenticated
  using ((select private.is_canteen_staff(canteen_id)));

-- menu_items
create policy menu_items_select_policy
  on public.menu_items
  for select
  to authenticated
  using (
    (select private.is_canteen_staff(canteen_id))
    or (
      is_available = true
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

create policy menu_items_insert_policy
  on public.menu_items
  for insert
  to authenticated
  with check ((select private.is_canteen_staff(canteen_id)));

create policy menu_items_update_policy
  on public.menu_items
  for update
  to authenticated
  using ((select private.is_canteen_staff(canteen_id)))
  with check ((select private.is_canteen_staff(canteen_id)));

create policy menu_items_delete_policy
  on public.menu_items
  for delete
  to authenticated
  using ((select private.is_canteen_staff(canteen_id)));

-- canteen_settings
create policy canteen_settings_select_policy
  on public.canteen_settings
  for select
  to authenticated
  using (
    (select private.is_canteen_staff(canteen_id))
    or exists (
      select 1
      from public.canteens c
      where c.id = canteen_id
        and c.is_active = true
        and c.college_id = (select private.current_user_college_id())
    )
  );

create policy canteen_settings_insert_policy
  on public.canteen_settings
  for insert
  to authenticated
  with check ((select private.is_canteen_staff(canteen_id)));

create policy canteen_settings_update_policy
  on public.canteen_settings
  for update
  to authenticated
  using ((select private.is_canteen_staff(canteen_id)))
  with check ((select private.is_canteen_staff(canteen_id)));

-- orders
create policy orders_select_policy
  on public.orders
  for select
  to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.is_canteen_staff(canteen_id))
  );

-- order_items
create policy order_items_select_policy
  on public.order_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.orders o
      where o.id = order_id
        and (
          o.student_id = (select auth.uid())
          or (select private.is_canteen_staff(o.canteen_id))
        )
    )
  );
