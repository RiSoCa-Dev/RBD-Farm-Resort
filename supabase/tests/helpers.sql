-- Test helpers (loaded by run-db-tests.sh after migrations; never deployed).
create schema if not exists tests;
grant usage on schema tests to anon, authenticated, service_role;

create or replace function tests.assert(p_cond boolean, p_message text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then
    raise exception 'ASSERTION FAILED: %', p_message;
  end if;
end $$;

-- Execute SQL and require it to fail with a message matching p_pattern (ILIKE).
create or replace function tests.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm ilike p_pattern then
      return;
    end if;
    raise exception 'ASSERTION FAILED: expected error like "%" but got "%" for: %', p_pattern, sqlerrm, p_sql;
  end;
  raise exception 'ASSERTION FAILED: expected error like "%" but statement succeeded: %', p_pattern, p_sql;
end $$;

create or replace function tests.create_user(p_email text, p_roles public.app_role[], p_name text default 'Test User')
returns uuid language plpgsql security definer as $$
declare v_id uuid;
begin
  insert into auth.users (email, raw_user_meta_data) values (p_email, jsonb_build_object('full_name', p_name)) returning id into v_id;
  insert into public.user_roles (user_id, role) select v_id, r from unnest(p_roles) r;
  return v_id;
end $$;

create or replace function tests.user_id(p_email text) returns uuid language sql security definer as $$
  select id from auth.users where email = p_email
$$;

-- Switch the session to act as a given user (call, then SET ROLE in the caller).
create or replace function tests.claims(p_email text) returns text language sql security definer as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', id, 'role', 'authenticated', 'email', email)::text, false)
  from auth.users where email = p_email
$$;

create or replace function tests.anon_claims() returns text language sql as $$
  select set_config('request.jwt.claims', '{"role":"anon"}', false)
$$;

create or replace function tests.pool(p_slug text) returns uuid language sql security definer as $$
  select id from public.pools where slug = p_slug
$$;

create or replace function tests.period(p_kind text, p_start time default null) returns uuid language sql security definer as $$
  select id from public.booking_periods where kind = p_kind and (p_start is null or start_time = p_start) order by sort_order limit 1
$$;

create or replace function tests.booking(p_reference text) returns uuid language sql security definer as $$
  select id from public.bookings where reference = p_reference
$$;

grant execute on all functions in schema tests to anon, authenticated, service_role;

-- Test fixtures: staff accounts for each role, published pools, GCash configured.
select tests.create_user('admin@test.local', array['super_admin']::public.app_role[], 'Ana Admin');
select tests.create_user('manager@test.local', array['manager']::public.app_role[], 'Mario Manager');
select tests.create_user('reception@test.local', array['receptionist']::public.app_role[], 'Rita Reception');
select tests.create_user('cashier@test.local', array['cashier']::public.app_role[], 'Carlo Cashier');
select tests.create_user('staff@test.local', array['staff']::public.app_role[], 'Sam Staff');
select tests.create_user('customer@test.local', array[]::public.app_role[], 'Cora Customer');
