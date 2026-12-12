-- Migration: Self-service College Canteen Onboarding RPC
-- Allows newly registered canteen admins to create/link their college, canteen, and profile.

create or replace function public.complete_canteen_onboarding(
  p_college_name text,
  p_canteen_name text,
  p_full_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_user_email text;
  v_meta_name text;
  v_full_name text;
  v_college_name text := trim(coalesce(p_college_name, ''));
  v_canteen_name text := trim(coalesce(p_canteen_name, ''));
  v_college_id uuid;
  v_canteen_id uuid;
  v_joining_code text;
  v_existing_role public.user_role;
begin
  if v_user_id is null then
    return jsonb_build_object(
      'success', false,
      'code', 'UNAUTHENTICATED',
      'message', 'You must be signed in to complete onboarding.'
    );
  end if;

  select p.role
  into v_existing_role
  from public.profiles p
  where p.id = v_user_id;

  if v_existing_role is not null then
    return jsonb_build_object(
      'success', false,
      'code', 'ALREADY_ONBOARDED',
      'role', v_existing_role::text,
      'message', 'Your account is already onboarded.'
    );
  end if;

  if char_length(v_college_name) < 2 then
    return jsonb_build_object(
      'success', false,
      'code', 'INVALID_COLLEGE_NAME',
      'message', 'Please enter a valid college name (at least 2 characters).'
    );
  end if;

  if char_length(v_canteen_name) < 2 then
    return jsonb_build_object(
      'success', false,
      'code', 'INVALID_CANTEEN_NAME',
      'message', 'Please enter a valid canteen name (at least 2 characters).'
    );
  end if;

  select
    u.email,
    coalesce(u.raw_user_meta_data ->> 'full_name', '')
  into v_user_email, v_meta_name
  from auth.users u
  where u.id = v_user_id;

  v_full_name := coalesce(nullif(trim(p_full_name), ''), nullif(trim(v_meta_name), ''), split_part(coalesce(v_user_email, 'Canteen Admin'), '@', 1));

  -- Find existing college by case-insensitive name, or create a new one
  select c.id
  into v_college_id
  from public.colleges c
  where lower(trim(c.name)) = lower(v_college_name)
  limit 1;

  if v_college_id is null then
    insert into public.colleges (name, address, is_active)
    values (v_college_name, 'Campus Address', true)
    returning id into v_college_id;

    v_joining_code := private.create_or_rotate_college_joining_code(v_college_id);
  end if;

  insert into public.canteens (college_id, name, is_active)
  values (v_college_id, v_canteen_name, true)
  returning id into v_canteen_id;

  insert into public.profiles (id, college_id, email, full_name, role)
  values (v_user_id, v_college_id, coalesce(v_user_email, ''), v_full_name, 'canteen_admin');

  insert into public.canteen_staff (user_id, canteen_id)
  values (v_user_id, v_canteen_id)
  on conflict (user_id, canteen_id) do nothing;

  return jsonb_build_object(
    'success', true,
    'college_id', v_college_id,
    'canteen_id', v_canteen_id,
    'joining_code', v_joining_code,
    'role', 'canteen_admin'
  );
end;
$$;

revoke all on function public.complete_canteen_onboarding(text, text, text) from public, anon;
grant execute on function public.complete_canteen_onboarding(text, text, text) to authenticated;

create or replace function public.get_canteen_joining_code_hint()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_hint text;
begin
  if v_user_id is null then
    return jsonb_build_object('success', false, 'code', 'UNAUTHENTICATED');
  end if;

  select p.college_id
  into v_college_id
  from public.profiles p
  where p.id = v_user_id and p.role = 'canteen_admin';

  if v_college_id is null then
    return jsonb_build_object('success', false, 'code', 'FORBIDDEN');
  end if;

  select coalesce(cjc.code_plain, cjc.code_hint)
  into v_hint
  from private.college_joining_codes cjc
  where cjc.college_id = v_college_id and cjc.is_active = true
  limit 1;

  return jsonb_build_object('success', true, 'code_hint', v_hint);
end;
$$;

revoke all on function public.get_canteen_joining_code_hint() from public, anon;
grant execute on function public.get_canteen_joining_code_hint() to authenticated;

create or replace function public.rotate_canteen_joining_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_college_id uuid;
  v_code text;
begin
  if v_user_id is null then
    return jsonb_build_object('success', false, 'code', 'UNAUTHENTICATED');
  end if;

  select p.college_id
  into v_college_id
  from public.profiles p
  where p.id = v_user_id and p.role = 'canteen_admin';

  if v_college_id is null then
    return jsonb_build_object('success', false, 'code', 'FORBIDDEN');
  end if;

  v_code := private.create_or_rotate_college_joining_code(v_college_id);

  return jsonb_build_object('success', true, 'joining_code', v_code);
end;
$$;

revoke all on function public.rotate_canteen_joining_code() from public, anon;
grant execute on function public.rotate_canteen_joining_code() to authenticated;
