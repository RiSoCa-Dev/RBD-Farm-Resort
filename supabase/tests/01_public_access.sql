-- Public visitors: only published catalogue + public settings; no private data, no direct writes.
do $$
declare
  v_count integer;
begin
  -- Draft pools are hidden from the public until published.
  perform tests.anon_claims();
  set local role anon;
  select count(*) into v_count from public.pools;
  perform tests.assert(v_count = 6, 'only the six published facilities are visible to anon');
  reset role;

  update public.pools set is_published = true where slug in ('pool-1', 'pool-2', 'pool-3');
  update public.website_settings set value = '{"account_name": "RBD Farms", "account_number": "09170000000", "qr_image_url": null}'
    where key = 'booking.gcash';

  set local role anon;
  select count(*) into v_count from public.pools;
  perform tests.assert(v_count = 9, 'published pools visible to anon');
  select count(*) into v_count from public.amenities;
  perform tests.assert(v_count = 5, 'amenities visible to anon');
  select count(*) into v_count from public.website_settings where key = 'booking.auto_confirm_on_payment';
  perform tests.assert(v_count = 0, 'private settings hidden from anon');
  select count(*) into v_count from public.website_settings where key = 'hero.heading';
  perform tests.assert(v_count = 1, 'public settings visible to anon');
  select count(*) into v_count from public.customers;
  perform tests.assert(v_count = 0, 'anon cannot read customers');
  select count(*) into v_count from public.bookings;
  perform tests.assert(v_count = 0, 'anon cannot read bookings');
  select count(*) into v_count from public.payments;
  perform tests.assert(v_count = 0, 'anon cannot read payments');
  select count(*) into v_count from public.maintenance_schedules;
  perform tests.assert(v_count = 0, 'anon cannot read maintenance');

  perform tests.expect_error('select count(*) from public.audit_logs', '%permission denied%');
  perform tests.expect_error($q$insert into public.customers (full_name, mobile, email) values ('X Y', '09171234567', 'x@y.co')$q$, '%permission denied%');
  perform tests.expect_error($q$update public.pools set base_price = 1$q$, '%permission denied%');
  perform tests.expect_error($q$update public.website_settings set value = '"hacked"' where key = 'hero.heading'$q$, '%permission denied%');
  perform tests.expect_error($q$select public.record_payment(gen_random_uuid(), 100, 'cash', 'partial')$q$, '%permission denied%');
  perform tests.expect_error($q$select public.submit_customer_payment(gen_random_uuid(), 100, 'gcash', 'partial', 'x', 'p', 'image/png', 1, 'x')$q$, '%permission denied%');
  perform tests.expect_error($q$select public.bootstrap_first_admin(gen_random_uuid(), 'x')$q$, '%permission denied%');
  perform tests.expect_error($q$select public.hit_rate_limit('x', 1, 1)$q$, '%permission denied%');
  perform tests.expect_error($q$select public.financial_report(current_date, current_date)$q$, '%permission denied%');
  perform tests.expect_error($q$select * from public.booking_balances$q$, '%permission denied%');
  -- Staff-only booking sources are refused for anonymous callers.
  perform tests.expect_error(format($q$select tests.create_booking(%L, current_date + 5, %L, 5, 'Eve Intruder', '09170000001', 'eve@x.co', '', 'gcash', null, 'walk_in')$q$,
    tests.pool('pool-1'), 'Whole Day'), '%PERMISSION_DENIED%');
  reset role;
end $$;
