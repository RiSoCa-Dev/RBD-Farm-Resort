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

-- Fixtures: three exclusive pools with a whole-day package, matching the
-- scenarios in suites 01-06. The six real facilities are tested in 07-09.
insert into public.pools (slug, name, kind, capacity_min, capacity_max, base_price, deposit_percent, is_active, is_published, sort_order) values
  ('pool-1', 'Pool 1', 'private_pool', 10, 15, 4500, 20, true, false, 101),
  ('pool-2', 'Pool 2', 'private_pool', 20, 30, 9000, 20, true, false, 102),
  ('pool-3', 'Pool 3', 'private_pool', 8, 12, 3000, 20, true, false, 103);
insert into public.price_packages (pool_id, name, duration_minutes, price)
select id, 'Whole Day', 17 * 60, base_price from public.pools where slug like 'pool-_';
insert into public.price_packages (pool_id, name, duration_minutes, price)
select id, 'Day Swim', 10 * 60, base_price from public.pools where slug like 'pool-_';
insert into public.operating_hours (pool_id, day_of_week, open_time, close_time)
select id, d, '07:00', '00:00' from public.pools cross join generate_series(0, 6) d where slug like 'pool-_';
update public.website_settings set value = '["gcash", "cash"]' where key = 'booking.payment_methods';

create or replace function tests.sel(p_date date, p_package text, p_guests integer) returns jsonb language sql as $$
  select jsonb_build_object('date', p_date, 'package', p_package, 'start_time', '07:00', 'adults', p_guests)
$$;
create or replace function tests.package(p_pool uuid, p_name text) returns uuid language sql security definer as $$
  select id from public.price_packages where pool_id = p_pool and name = p_name
$$;
create or replace function tests.create_booking(p_pool uuid, p_date date, p_package text, p_guests integer, p_name text, p_mobile text, p_email text,
  p_requests text default '', p_method public.payment_method default 'gcash', p_key uuid default null, p_source public.booking_source default 'online', p_notes text default '')
returns jsonb language sql as $$
  select public.create_reservation(p_pool, tests.sel(p_date, p_package, p_guests) || jsonb_build_object('package_id', tests.package(p_pool, p_package)),
    jsonb_build_object('full_name', p_name, 'mobile', p_mobile, 'email', p_email),
    jsonb_build_object('special_requests', p_requests, 'internal_notes', p_notes), p_method, p_key, p_source)
$$;
create or replace function tests.update_booking(p_id uuid, p_pool uuid, p_date date, p_package text, p_guests integer, p_requests text, p_notes text,
  p_discount numeric default 0, p_reason text default null)
returns jsonb language sql as $$
  select public.update_reservation(p_id, p_pool, tests.sel(p_date, p_package, p_guests) || jsonb_build_object('package_id', tests.package(p_pool, p_package)),
    jsonb_build_object('special_requests', p_requests, 'internal_notes', p_notes), p_discount, p_reason)
$$;
create or replace function tests.day_status(p_pool uuid, p_date date) returns text language sql as $$
  select status from public.get_facility_calendar(p_pool, p_date, p_date)
$$;
create or replace function tests.facility(p_slug text) returns uuid language sql security definer as $$ select id from public.pools where slug = p_slug $$;
create or replace function tests.session(p_name text) returns uuid language sql security definer as $$ select id from public.booking_periods where name = p_name $$;
grant execute on all functions in schema tests to anon, authenticated, service_role;
