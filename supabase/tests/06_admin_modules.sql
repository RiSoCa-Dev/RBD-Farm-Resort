-- Admin modules that write tables directly through RLS (expenses, content,
-- settings, employees, pricing, exports).
do $$
declare
  v_cat uuid := (select id from public.expense_categories order by sort_order limit 1);
  v_exp uuid;
  v_count integer;
begin
  -- Receptionist cannot record expenses or change pricing
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$insert into public.expenses (title, category_id, amount, expense_date, payment_method)
    values ('Chlorine', %L, 500, current_date, 'cash')$q$, v_cat), '%row-level security%');
  perform tests.expect_error($q$insert into public.pricing_rules (name, price) values ('Cheap', 1)$q$, '%row-level security%');
  perform tests.expect_error($q$insert into public.employees (full_name, position) values ('X Person', 'Cashier')$q$, '%row-level security%');
  reset role;

  -- Cashier records an expense; recorded_by is stamped; it cannot be deleted
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  insert into public.expenses (title, category_id, amount, expense_date, payment_method, recorded_by)
  values ('Pool chemicals', v_cat, 1250.50, current_date, 'cash', tests.user_id('admin@test.local'))
  returning id into v_exp;
  perform tests.assert((select recorded_by from public.expenses where id = v_exp) = tests.user_id('cashier@test.local'), 'recorded_by is the real actor');
  perform tests.expect_error(format($q$delete from public.expenses where id = %L$q$, v_exp), '%permission denied%');
  reset role;
  perform tests.assert(exists (select 1 from public.expenses where id = v_exp), 'expenses cannot be deleted');

  -- Cashier (expenses.manage but no expenses.void) cannot void
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$update public.expenses set status = 'voided', void_reason = 'mistake' where id = %L$q$, v_exp), '%PERMISSION_DENIED%');
  reset role;
  perform tests.claims('manager@test.local');
  set local role authenticated;
  -- Manager can edit content settings but not booking rules
  update public.website_settings set value = '"Welcome to RBD"' where key = 'hero.heading';
  update public.website_settings set value = '1' where key = 'booking.reservation_fee';
  reset role;
  perform tests.assert((select value #>> '{}' from public.website_settings where key = 'hero.heading') = 'Welcome to RBD', 'manager can edit content');
  perform tests.assert((select (value #>> '{}')::numeric from public.website_settings where key = 'booking.reservation_fee') = 1000, 'manager cannot change the reservation fee');

  -- Manager can void with a reason; voided rows are frozen and leave totals
  perform tests.claims('manager@test.local');
  set local role authenticated;
  update public.expenses set status = 'voided', void_reason = 'Duplicate entry' where id = v_exp;
  perform tests.expect_error(format($q$update public.expenses set amount = 1 where id = %L$q$, v_exp), '%IMMUTABLE_RECORD%');
  reset role;
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.assert(
    ((public.financial_report(current_date, current_date) -> 'totals' ->> 'expenses_paid')::numeric)
      = (select coalesce(sum(amount), 0) from public.expenses where status = 'active' and expense_date = current_date),
    'voided expense excluded from totals');
  reset role;
  perform tests.assert((select voided_by from public.expenses where id = v_exp) = tests.user_id('manager@test.local'), 'voided_by stamped');

  -- Setting metadata (public/private flag) cannot be changed, even by a super admin
  perform tests.claims('admin@test.local');
  set local role authenticated;
  perform tests.expect_error($q$update public.website_settings set is_public = true where key = 'system.notify_email'$q$, '%NOT_ALLOWED%');
  -- Super admin manages pricing, holidays and employees
  insert into public.pricing_rules (name, pool_id, days_of_week, price, priority)
  values ('Weekend', tests.pool('pool-1'), array[0, 6]::smallint[], 5000, 10);
  insert into public.holidays (holiday_date, name) values ('2027-12-25', 'Christmas Day');
  insert into public.employees (full_name, position) values ('Maria Santos', 'Cashier');
  -- Export logging records the actor
  perform public.log_export('bookings', 3, '{"status":"confirmed"}');
  reset role;
  perform tests.assert(
    (select public.quote_price(tests.pool('pool-1'), '2027-01-02', tests.period('whole_day'))) = 5000,
    'weekend pricing rule applies on Saturday');
  perform tests.assert(
    (select public.quote_price(tests.pool('pool-1'), '2027-01-05', tests.period('whole_day'))) = 4500,
    'base price on a weekday');
  perform tests.assert(exists (select 1 from public.audit_logs where action = 'export' and actor_id = tests.user_id('admin@test.local')), 'export is logged with actor');
  perform tests.assert(exists (select 1 from public.audit_logs where entity_type = 'pricing_rules'), 'pricing changes are audited');

  -- Customers and anonymous visitors cannot log exports or read employees
  perform tests.claims('customer@test.local');
  set local role authenticated;
  perform tests.expect_error($q$select public.log_export('customers', 1, '{}')$q$, '%PERMISSION_DENIED%');
  select count(*) into v_count from public.employees;
  perform tests.assert(v_count = 0, 'customer cannot read employees');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  perform tests.expect_error($q$select public.log_export('customers', 1, '{}')$q$, '%permission denied%');
  reset role;
end $$;
