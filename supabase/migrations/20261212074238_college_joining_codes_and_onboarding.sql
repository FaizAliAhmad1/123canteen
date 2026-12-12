-- Migration 6: College Joining Codes, Rate-Limited Onboarding, and Canteen Admin Provisioning

-- 1. Joining codes table in private schema (never exposed via PostgREST Data API)
create table private.college_joining_codes (
  id uuid primary key default gen_random_uuid(),
  college_id uuid not null references public.colleges(id) on delete cascade,
  code_hash text not null unique,
  code_hint text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  deactivated_at timestamptz,
  constraint college_joining_codes_hash_not_blank check (char_length(trim(code_hash)) > 0)
);

create unique index college_joining_codes_one_active_idx
  on private.college_joining_codes (college_id)
  where is_active = true;

-- 2. Persistent rate limiting table for invalid joining code attempts
create table private.joining_code_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  window_started_at timestamptz not null default now(),
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

create trigger joining_code_attempts_set_updated_at
  before update on private.joining_code_attempts
  for each row execute function private.set_updated_at();

-- 3. Cryptographically random non-sequential joining code generator
create or replace function private.generate_joining_code_value()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_bytes bytea;
  v_code text := '';
  v_idx integer;
  i integer;
begin
  v_bytes := extensions.gen_random_bytes(8);
  for i in 0..7 loop
    v_idx := (get_byte(v_bytes, i) % 32) + 1;
    v_code := v_code || substr(v_alphabet, v_idx, 1);
  end loop;

  return 'CB-' || substr(v_code, 1, 4) || '-' || substr(v_code, 5, 4);
end;
$$;

revoke all on function private.generate_joining_code_value() from public, anon, authenticated;

-- 4. Trusted administrative functions for joining code lifecycle
create or replace function private.create_or_rotate_college_joining_code(
  p_college_id uuid,
  p_custom_code text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_raw_code text;
  v_norm_code text;
  v_hash text;
  v_hint text;
begin
  if not exists (select 1 from public.colleges where id = p_college_id) then
    raise exception 'College % not found', p_college_id using errcode = 'P0002';
  end if;

  if p_custom_code is not null and char_length(trim(p_custom_code)) > 0 then
    v_raw_code := upper(trim(p_custom_code));
  else
    v_raw_code := private.generate_joining_code_value();
  end if;

  v_norm_code := upper(pg_catalog.regexp_replace(v_raw_code, '[^A-Za-z0-9]', '', 'g'));
  if char_length(v_norm_code) < 6 then
    raise exception 'Joining code must contain at least 6 alphanumeric characters' using errcode = '22023';
  end if;

  v_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_norm_code, 'UTF8'), 'sha256'),
    'hex'
  );
  v_hint := left(v_norm_code, 2) || '****' || right(v_norm_code, 2);

  update private.college_joining_codes
  set is_active = false,
      deactivated_at = pg_catalog.now()
  where college_id = p_college_id
    and is_active = true;

  insert into private.college_joining_codes (college_id, code_hash, code_hint, is_active)
  values (p_college_id, v_hash, v_hint, true);

  return v_raw_code;
end;
$$;

create or replace function private.deactivate_college_joining_code(p_college_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update private.college_joining_codes
  set is_active = false,
      deactivated_at = pg_catalog.now()
  where college_id = p_college_id
    and is_active = true;
end;
$$;

revoke all on function private.create_or_rotate_college_joining_code(uuid, text) from public, anon, authenticated;
revoke all on function private.deactivate_college_joining_code(uuid) from public, anon, authenticated;

-- 5. Trusted administrative functions for canteen admin provisioning & revocation
create or replace function private.provision_canteen_admin(
  p_user_id uuid,
  p_full_name text,
  p_email text,
  p_college_id uuid,
  p_canteen_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_canteen_college_id uuid;
begin
  if p_user_id is null or p_college_id is null or p_canteen_id is null then
    raise exception 'User ID, college ID, and canteen ID are required' using errcode = '22023';
  end if;

  if not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Auth user % does not exist', p_user_id using errcode = 'P0002';
  end if;

  select c.college_id into v_canteen_college_id
  from public.canteens c
  where c.id = p_canteen_id;

  if not found then
    raise exception 'Canteen % does not exist', p_canteen_id using errcode = 'P0002';
  end if;

  if v_canteen_college_id <> p_college_id then
    raise exception 'Canteen % does not belong to college %', p_canteen_id, p_college_id
      using errcode = '22023';
  end if;

  insert into public.profiles (id, full_name, email, college_id, role)
  values (
    p_user_id,
    trim(p_full_name),
    lower(trim(p_email)),
    p_college_id,
    'canteen_admin'
  )
  on conflict (id) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      college_id = excluded.college_id,
      role = 'canteen_admin';

  insert into public.canteen_staff (canteen_id, user_id)
  values (p_canteen_id, p_user_id)
  on conflict (canteen_id, user_id) do nothing;

  return p_user_id;
end;
$$;

create or replace function private.revoke_canteen_admin_assignment(
  p_user_id uuid,
  p_canteen_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_canteen_id is null then
    delete from public.canteen_staff where user_id = p_user_id;
  else
    delete from public.canteen_staff where user_id = p_user_id and canteen_id = p_canteen_id;
  end if;
end;
$$;

revoke all on function private.provision_canteen_admin(uuid, text, text, uuid, uuid) from public, anon, authenticated;
revoke all on function private.revoke_canteen_admin_assignment(uuid, uuid) from public, anon, authenticated;

-- 6. Student onboarding RPC (validates email verification, rate limit, and joining code; assigns student role)
create or replace function public.complete_student_onboarding(
  p_joining_code text,
  p_full_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_auth_user record;
  v_existing_profile public.profiles%rowtype;
  v_attempt private.joining_code_attempts%rowtype;
  v_full_name text;
  v_norm_code text;
  v_hash text;
  v_college record;
  v_new_profile public.profiles%rowtype;
  v_max_attempts constant integer := 5;
  v_window constant interval := interval '15 minutes';
  v_new_failed integer;
  v_locked_until timestamptz;
begin
  v_user_id := (select auth.uid());
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select u.id, u.email, u.email_confirmed_at, u.raw_user_meta_data
  into v_auth_user
  from auth.users u
  where u.id = v_user_id;

  if not found then
    raise exception 'Authenticated user record not found' using errcode = '42501';
  end if;

  if v_auth_user.email_confirmed_at is null then
    return jsonb_build_object(
      'success', false,
      'code', 'EMAIL_NOT_VERIFIED',
      'message', 'Please verify your email address before completing college onboarding.'
    );
  end if;

  -- Check if profile already exists (prevent changing college or role after registration)
  select * into v_existing_profile
  from public.profiles p
  where p.id = v_user_id;

  if found then
    return jsonb_build_object(
      'success', false,
      'code', 'ALREADY_ONBOARDED',
      'message', 'Your account is already assigned and cannot change college or role.'
    );
  end if;

  -- Lock persistent rate-limit record for this user
  insert into private.joining_code_attempts (user_id, failed_attempts, window_started_at)
  values (v_user_id, 0, pg_catalog.now())
  on conflict (user_id) do nothing;

  select * into v_attempt
  from private.joining_code_attempts jca
  where jca.user_id = v_user_id
  for update;

  if v_attempt.locked_until is not null and v_attempt.locked_until > pg_catalog.now() then
    return jsonb_build_object(
      'success', false,
      'code', 'RATE_LIMITED',
      'message', 'Too many invalid joining code attempts. Please try again later.',
      'locked_until', v_attempt.locked_until
    );
  end if;

  if v_attempt.window_started_at < pg_catalog.now() - v_window then
    update private.joining_code_attempts
    set failed_attempts = 0,
        window_started_at = pg_catalog.now(),
        locked_until = null
    where user_id = v_user_id
    returning * into v_attempt;
  end if;

  v_full_name := coalesce(
    nullif(trim(coalesce(p_full_name, '')), ''),
    nullif(trim(coalesce(v_auth_user.raw_user_meta_data->>'full_name', '')), '')
  );

  if v_full_name is null or char_length(v_full_name) < 2 then
    return jsonb_build_object(
      'success', false,
      'code', 'INVALID_NAME',
      'message', 'Please provide your full name (at least 2 characters).'
    );
  end if;

  v_norm_code := upper(pg_catalog.regexp_replace(coalesce(p_joining_code, ''), '[^A-Za-z0-9]', '', 'g'));

  if char_length(v_norm_code) < 6 then
    v_new_failed := v_attempt.failed_attempts + 1;
    v_locked_until := case when v_new_failed >= v_max_attempts then pg_catalog.now() + v_window else null end;

    update private.joining_code_attempts
    set failed_attempts = v_new_failed,
        locked_until = v_locked_until
    where user_id = v_user_id;

    return jsonb_build_object(
      'success', false,
      'code', case when v_locked_until is not null then 'RATE_LIMITED' else 'INVALID_CODE' end,
      'message', case
        when v_locked_until is not null then 'Too many invalid joining code attempts. Please try again later.'
        else 'Invalid or inactive college joining code.'
      end,
      'attempts_remaining', greatest(0, v_max_attempts - v_new_failed),
      'locked_until', v_locked_until
    );
  end if;

  v_hash := pg_catalog.encode(
    extensions.digest(pg_catalog.convert_to(v_norm_code, 'UTF8'), 'sha256'),
    'hex'
  );

  select c.id, c.name
  into v_college
  from private.college_joining_codes jc
  join public.colleges c on c.id = jc.college_id
  where jc.code_hash = v_hash
    and jc.is_active = true
    and c.is_active = true;

  if not found then
    v_new_failed := v_attempt.failed_attempts + 1;
    v_locked_until := case when v_new_failed >= v_max_attempts then pg_catalog.now() + v_window else null end;

    update private.joining_code_attempts
    set failed_attempts = v_new_failed,
        locked_until = v_locked_until
    where user_id = v_user_id;

    return jsonb_build_object(
      'success', false,
      'code', case when v_locked_until is not null then 'RATE_LIMITED' else 'INVALID_CODE' end,
      'message', case
        when v_locked_until is not null then 'Too many invalid joining code attempts. Please try again later.'
        else 'Invalid or inactive college joining code.'
      end,
      'attempts_remaining', greatest(0, v_max_attempts - v_new_failed),
      'locked_until', v_locked_until
    );
  end if;

  -- Valid joining code: reset rate-limit counter and create student profile
  update private.joining_code_attempts
  set failed_attempts = 0,
      locked_until = null
  where user_id = v_user_id;

  insert into public.profiles (id, full_name, email, college_id, role)
  values (
    v_user_id,
    v_full_name,
    lower(trim(v_auth_user.email)),
    v_college.id,
    'student'
  )
  returning * into v_new_profile;

  return jsonb_build_object(
    'success', true,
    'college', jsonb_build_object('id', v_college.id, 'name', v_college.name),
    'profile', jsonb_build_object(
      'id', v_new_profile.id,
      'full_name', v_new_profile.full_name,
      'email', v_new_profile.email,
      'college_id', v_new_profile.college_id,
      'role', v_new_profile.role
    )
  );
end;
$$;

revoke all on function public.complete_student_onboarding(text, text) from public, anon;
grant execute on function public.complete_student_onboarding(text, text) to authenticated;
