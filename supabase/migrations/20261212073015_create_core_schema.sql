-- Migration 1: Core Schema, Constraints, Indexes, and Integrity Triggers

-- 1. Private schema for internal helper functions and atomic counters (not exposed via Data API)
create schema if not exists private;
revoke all on schema private from public, anon;

-- 2. Custom enum types
create type public.user_role as enum ('student', 'canteen_admin');

create type public.order_status as enum (
  'placed',
  'accepted',
  'preparing',
  'ready_for_pickup',
  'completed',
  'cancelled',
  'rejected'
);

create type public.payment_status as enum ('unpaid', 'paid');

create type public.payment_method as enum ('cash', 'upi');

-- 3. Shared updated_at trigger function
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

-- 4. Tables

-- colleges
create table public.colleges (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint colleges_name_not_blank check (char_length(trim(name)) > 0),
  constraint colleges_address_not_blank check (char_length(trim(address)) > 0),
  constraint colleges_name_unique unique (name)
);

-- canteens
create table public.canteens (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete restrict,
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint canteens_name_not_blank check (char_length(trim(name)) > 0),
  constraint canteens_college_name_unique unique (college_id, name)
);

create index canteens_college_id_idx on public.canteens (college_id);

-- profiles (linked to auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  college_id uuid not null references public.colleges(id) on delete restrict,
  role public.user_role not null default 'student',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_not_blank check (char_length(trim(full_name)) > 0),
  constraint profiles_email_not_blank check (char_length(trim(email)) > 0),
  constraint profiles_email_unique unique (email)
);

create index profiles_college_id_idx on public.profiles (college_id);
create index profiles_role_idx on public.profiles (role);

-- canteen_staff (controls which canteens an admin can manage)
create table public.canteen_staff (
  id uuid primary key default gen_random_uuid(),
  canteen_id uuid not null references public.canteens(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint canteen_staff_canteen_user_unique unique (canteen_id, user_id)
);

create index canteen_staff_user_id_idx on public.canteen_staff (user_id);

-- menu_categories
create table public.menu_categories (
  id uuid primary key default gen_random_uuid(),
  canteen_id uuid not null references public.canteens(id) on delete cascade,
  name text not null,
  display_order integer not null default 0 check (display_order >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_categories_name_not_blank check (char_length(trim(name)) > 0),
  constraint menu_categories_canteen_name_unique unique (canteen_id, name),
  constraint menu_categories_id_canteen_unique unique (id, canteen_id)
);

create index menu_categories_canteen_display_idx
  on public.menu_categories (canteen_id, display_order, name);

-- menu_items
create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  canteen_id uuid not null references public.canteens(id) on delete cascade,
  category_id uuid not null,
  name text not null,
  description text,
  image_url text,
  price numeric(10, 2) not null check (price >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_available boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint menu_items_name_not_blank check (char_length(trim(name)) > 0),
  constraint menu_items_category_canteen_fkey
    foreign key (category_id, canteen_id)
    references public.menu_categories(id, canteen_id)
    on delete restrict
);

create index menu_items_canteen_category_idx
  on public.menu_items (canteen_id, category_id)
  where is_available = true;
create index menu_items_category_id_idx on public.menu_items (category_id);

-- canteen_settings (1-to-1 with canteens)
create table public.canteen_settings (
  id uuid primary key default gen_random_uuid(),
  canteen_id uuid not null unique references public.canteens(id) on delete cascade,
  is_accepting_orders boolean not null default true,
  ordering_start_time time not null default '08:00:00',
  ordering_end_time time not null default '16:00:00',
  pickup_start_time time not null default '08:30:00',
  pickup_end_time time not null default '17:00:00',
  max_orders_per_slot integer not null default 30 check (max_orders_per_slot > 0),
  slot_duration_minutes integer not null default 15 check (slot_duration_minutes > 0 and slot_duration_minutes <= 180),
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint canteen_settings_ordering_window_valid check (ordering_end_time > ordering_start_time),
  constraint canteen_settings_pickup_window_valid check (pickup_end_time > pickup_start_time),
  constraint canteen_settings_timezone_not_blank check (char_length(trim(timezone)) > 0)
);

-- orders
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  canteen_id uuid not null references public.canteens(id) on delete restrict,
  student_id uuid not null references public.profiles(id) on delete restrict,
  order_number text not null,
  total_amount numeric(10, 2) not null check (total_amount >= 0),
  order_status public.order_status not null default 'placed',
  payment_status public.payment_status not null default 'unpaid',
  payment_method public.payment_method,
  requested_pickup_time timestamptz not null,
  idempotency_key text not null,
  cancellation_reason text,
  stock_restored boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  ready_at timestamptz,
  completed_at timestamptz,
  paid_at timestamptz,
  constraint orders_order_number_not_blank check (char_length(trim(order_number)) > 0),
  constraint orders_idempotency_key_not_blank check (char_length(trim(idempotency_key)) > 0),
  constraint orders_canteen_order_number_unique unique (canteen_id, order_number),
  constraint orders_student_idempotency_unique unique (student_id, idempotency_key),
  constraint orders_payment_consistency check (
    (payment_status = 'unpaid' and payment_method is null and paid_at is null)
    or
    (payment_status = 'paid' and payment_method is not null and paid_at is not null)
  ),
  constraint orders_completed_requires_paid check (
    order_status <> 'completed' or payment_status = 'paid'
  )
);

create index orders_canteen_status_created_idx
  on public.orders (canteen_id, order_status, created_at desc);
create index orders_student_created_idx
  on public.orders (student_id, created_at desc);
create index orders_canteen_pickup_idx
  on public.orders (canteen_id, requested_pickup_time)
  where order_status not in ('cancelled', 'rejected');

-- order_items (snapshots food name & price at order time)
create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  menu_item_id uuid references public.menu_items(id) on delete set null,
  item_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  subtotal numeric(10, 2) not null check (subtotal >= 0 and subtotal = round(unit_price * quantity, 2)),
  created_at timestamptz not null default now(),
  constraint order_items_item_name_not_blank check (char_length(trim(item_name)) > 0)
);

create index order_items_order_id_idx on public.order_items (order_id);
create index order_items_menu_item_id_idx on public.order_items (menu_item_id);

-- Atomic daily token counter per canteen
create table private.canteen_token_counters (
  canteen_id uuid not null references public.canteens(id) on delete cascade,
  token_date date not null,
  last_seq integer not null default 0 check (last_seq >= 0),
  primary key (canteen_id, token_date)
);

-- 5. updated_at triggers
create trigger colleges_set_updated_at
  before update on public.colleges
  for each row execute function private.set_updated_at();

create trigger canteens_set_updated_at
  before update on public.canteens
  for each row execute function private.set_updated_at();

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

create trigger menu_categories_set_updated_at
  before update on public.menu_categories
  for each row execute function private.set_updated_at();

create trigger menu_items_set_updated_at
  before update on public.menu_items
  for each row execute function private.set_updated_at();

create trigger canteen_settings_set_updated_at
  before update on public.canteen_settings
  for each row execute function private.set_updated_at();

create trigger orders_set_updated_at
  before update on public.orders
  for each row execute function private.set_updated_at();

-- 6. Integrity triggers (immutable ownership & non-empty order enforcement)

-- Prevent authenticated users from escalating role or reassigning college_id / id / email
create or replace function private.guard_profile_immutable_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id is distinct from old.id
      or new.role is distinct from old.role
      or new.college_id is distinct from old.college_id
      or new.email is distinct from old.email then
      raise exception 'Students and canteen admins cannot modify id, email, role, or college assignment'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger profiles_guard_immutable_fields
  before update on public.profiles
  for each row execute function private.guard_profile_immutable_fields();

-- Prevent reassigning canteen_id on existing canteens / categories / items / settings
create or replace function private.guard_canteen_ownership_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'canteens' then
    if new.college_id is distinct from old.college_id then
      raise exception 'Cannot move a canteen to another college' using errcode = '42501';
    end if;
  elsif tg_table_name in ('menu_categories', 'menu_items', 'canteen_settings') then
    if new.canteen_id is distinct from old.canteen_id then
      raise exception 'Cannot move record to another canteen' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger canteens_guard_college_immutable
  before update on public.canteens
  for each row execute function private.guard_canteen_ownership_immutable();

create trigger menu_categories_guard_canteen_immutable
  before update on public.menu_categories
  for each row execute function private.guard_canteen_ownership_immutable();

create trigger menu_items_guard_canteen_immutable
  before update on public.menu_items
  for each row execute function private.guard_canteen_ownership_immutable();

create trigger canteen_settings_guard_canteen_immutable
  before update on public.canteen_settings
  for each row execute function private.guard_canteen_ownership_immutable();

-- Ensure every order contains at least one food item at commit time
create or replace function private.ensure_order_has_items()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_order_id uuid;
begin
  v_order_id := case when tg_table_name = 'orders' then new.id else old.order_id end;

  if exists (select 1 from public.orders where id = v_order_id) then
    if not exists (select 1 from public.order_items where order_id = v_order_id) then
      raise exception 'Order % must contain at least one food item', v_order_id
        using errcode = '23514';
    end if;
  end if;

  return null;
end;
$$;

create constraint trigger orders_require_items_after_insert
  after insert on public.orders
  deferrable initially deferred
  for each row execute function private.ensure_order_has_items();

create constraint trigger order_items_require_nonempty_order_after_delete
  after delete on public.order_items
  deferrable initially deferred
  for each row execute function private.ensure_order_has_items();
