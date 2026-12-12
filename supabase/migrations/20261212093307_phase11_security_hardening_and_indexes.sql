-- Phase 11: Security Hardening (Stock Column Isolation + Create Menu Item RPC) & FK Covering Indexes

-- 1. Create controlled SECURITY DEFINER RPC for menu item creation (paired with stock_quantity column protection)
create or replace function public.create_menu_item(
  p_canteen_id uuid,
  p_category_id uuid,
  p_name text,
  p_description text default null,
  p_price numeric default 0,
  p_stock_quantity integer default 0,
  p_is_available boolean default true
)
returns public.menu_items
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_clean_name text;
  v_clean_desc text;
  v_category_exists boolean;
  v_created public.menu_items%rowtype;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_canteen_id is null or p_category_id is null then
    raise exception 'Canteen ID and category ID are required' using errcode = '22023';
  end if;

  if not (select private.is_canteen_staff(p_canteen_id)) then
    raise exception 'Not authorized to add food items for this canteen' using errcode = '42501';
  end if;

  v_clean_name := trim(coalesce(p_name, ''));
  if char_length(v_clean_name) = 0 then
    raise exception 'Food name cannot be empty' using errcode = '22023';
  end if;

  v_clean_desc := nullif(trim(coalesce(p_description, '')), '');

  if p_price is null or p_price < 0 then
    raise exception 'Price must be zero or greater' using errcode = '22023';
  end if;

  if p_stock_quantity is null or p_stock_quantity < 0 then
    raise exception 'Available stock must be zero or greater' using errcode = '22023';
  end if;

  select exists (
    select 1
    from public.menu_categories mc
    where mc.id = p_category_id
      and mc.canteen_id = p_canteen_id
  )
  into v_category_exists;

  if not coalesce(v_category_exists, false) then
    raise exception 'Selected category does not belong to this canteen' using errcode = '22023';
  end if;

  insert into public.menu_items (
    canteen_id,
    category_id,
    name,
    description,
    price,
    stock_quantity,
    is_available
  )
  values (
    p_canteen_id,
    p_category_id,
    v_clean_name,
    v_clean_desc,
    round(p_price, 2),
    p_stock_quantity,
    coalesce(p_is_available, true)
  )
  returning * into v_created;

  return v_created;
end;
$$;

revoke all on function public.create_menu_item(uuid, uuid, text, text, numeric, integer, boolean) from public, anon;
grant execute on function public.create_menu_item(uuid, uuid, text, text, numeric, integer, boolean) to authenticated;

-- 2. Elevate vetted menu/dashboard functions that check auth.uid() & role/staff authorization internally
alter function public.get_student_canteen_menu(uuid) security definer set search_path = '';
alter function public.get_canteen_menu_overview(uuid) security definer set search_path = '';
alter function public.get_canteen_dashboard_summary(uuid) security definer set search_path = '';
alter function public.adjust_menu_item_stock(uuid, text, integer) security definer set search_path = '';
alter function public.update_menu_item_details(uuid, uuid, text, text, numeric, integer, boolean, timestamptz, boolean) security definer set search_path = '';
alter function public.toggle_menu_item_availability(uuid, boolean) security definer set search_path = '';
alter function public.archive_menu_item(uuid, boolean) security definer set search_path = '';

-- 3. Restrict direct SELECT on menu_items.stock_quantity from authenticated PostgREST role
revoke select on public.menu_items from authenticated;
grant select (
  id,
  canteen_id,
  category_id,
  name,
  description,
  image_url,
  price,
  is_available,
  is_archived,
  archived_at,
  created_at,
  updated_at
) on public.menu_items to authenticated;

-- 4. Add covering partial indexes for orders.paid_by and orders.completed_by foreign keys
create index if not exists orders_paid_by_idx
  on public.orders (paid_by)
  where paid_by is not null;

create index if not exists orders_completed_by_idx
  on public.orders (completed_by)
  where completed_by is not null;
