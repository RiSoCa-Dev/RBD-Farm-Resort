-- Expenses, refunds and report calculations.
do $$
declare
  v_today date := public.resort_today();
  v_cat uuid := (select id from public.expense_categories where name = 'Electricity');
  v_exp uuid;
  v_booking uuid;
  v_payment uuid;
  r jsonb;
  v_expected_received numeric;
  v_expected_expenses numeric;
  v_expected_refunds numeric;
begin
  -- Cashier records expenses
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  insert into public.expenses (title, category_id, amount, expense_date, payment_method, vendor)
  values ('December electric bill', v_cat, 8250.75, v_today, 'cash', 'Power Co') returning id into v_exp;
  insert into public.expenses (title, category_id, amount, expense_date, payment_method)
  values ('Chlorine', (select id from public.expense_categories where name = 'Pool maintenance'), 1200, v_today, 'gcash');
  perform tests.assert((select recorded_by from public.expenses where id = v_exp) = tests.user_id('cashier@test.local'), 'recorded_by stamped');
  -- Editing is allowed and audited
  update public.expenses set amount = 8300.75 where id = v_exp;
  reset role;
  perform tests.assert(exists (select 1 from public.audit_logs where entity_type = 'expenses' and entity_id = v_exp::text and action = 'update'
    and actor_id = tests.user_id('cashier@test.local')), 'expense edit audited with actor');
  set local role authenticated;
  -- Cashier lacks expenses.void
  perform tests.expect_error(format($q$update public.expenses set status = 'voided', void_reason = 'Duplicate' where id = %L$q$, v_exp), '%PERMISSION_DENIED%');
  perform tests.expect_error(format('delete from public.expenses where id = %L', v_exp), '%permission denied%');
  reset role;

  -- Super admin voids an expense with a reason
  perform tests.claims('admin@test.local');
  set local role authenticated;
  insert into public.expenses (title, category_id, amount, expense_date, payment_method)
  values ('Duplicate entry', v_cat, 999, v_today, 'cash') returning id into v_exp;
  perform tests.expect_error(format($q$update public.expenses set status = 'voided' where id = %L$q$, v_exp), '%expenses_void_reason%');
  update public.expenses set status = 'voided', void_reason = 'Entered twice' where id = v_exp;
  perform tests.assert((select voided_by from public.expenses where id = v_exp) = tests.user_id('admin@test.local'), 'voided_by stamped');
  perform tests.expect_error(format('update public.expenses set amount = 1 where id = %L', v_exp), '%IMMUTABLE_RECORD%');
  reset role;

  -- Receptionist cannot see expenses at all
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from public.expenses) = 0, 'receptionist sees no expenses');
  perform tests.expect_error($q$insert into public.expenses (title, category_id, amount, expense_date, payment_method) values ('x', gen_random_uuid(), 1, current_date, 'cash')$q$,
    '%row-level security%');
  reset role;

  -- Refund part of a verified payment
  select b.id, p.id into v_booking, v_payment from public.bookings b join public.payments p on p.booking_id = b.id
  where p.status = 'verified' and p.method = 'cash' and p.amount = 3600 limit 1;
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.create_refund(%L, 999999, 'cash', 'Too much')$q$, v_booking), '%OVERREFUND%');
  perform tests.expect_error(format($q$select public.create_refund(%L, 100, 'cash', '')$q$, v_booking), '%reason%');
  perform public.create_refund(v_booking, 500, 'cash', 'Goodwill refund for late pool opening', v_payment);
  perform tests.assert((select net_paid from public.booking_balances where booking_id = v_booking) = 4000, 'refund reduces net paid');
  reset role;
  perform tests.expect_error('delete from public.refunds', '%IMMUTABLE_RECORD%');

  -- Report matches raw transaction records
  select coalesce(sum(amount), 0) into v_expected_received from public.payments where status = 'verified';
  select coalesce(sum(amount), 0) into v_expected_expenses from public.expenses where status = 'active';
  select coalesce(sum(amount), 0) into v_expected_refunds from public.refunds;

  perform tests.claims('cashier@test.local');
  set local role authenticated;
  r := public.financial_report(v_today - 30, v_today + 60);
  perform tests.assert((r #>> '{totals,payments_received}')::numeric = v_expected_received,
    'payments received = verified payments: ' || (r #>> '{totals,payments_received}') || ' vs ' || v_expected_received);
  perform tests.assert((r #>> '{totals,expenses_paid}')::numeric = v_expected_expenses, 'expenses exclude voided');
  perform tests.assert((r #>> '{totals,refunds}')::numeric = v_expected_refunds, 'refunds total');
  perform tests.assert((r #>> '{totals,net_cash_movement}')::numeric = v_expected_received - v_expected_refunds - v_expected_expenses, 'net cash');
  perform tests.assert((r #>> '{totals,pending_payments}')::numeric = (select coalesce(sum(amount), 0) from public.payments where status = 'pending'),
    'pending payments are separate from revenue');
  perform tests.assert((r #>> '{totals,booking_sales}')::numeric =
    (select sum(total_amount) from public.bookings where status in ('confirmed', 'checked_in', 'completed') and booking_date between v_today - 30 and v_today + 60),
    'booking sales from confirmed bookings only');
  perform tests.assert((r #>> '{totals,outstanding_receivables}')::numeric =
    (select sum(bb.balance_due) from public.booking_balances bb join public.bookings b on b.id = bb.booking_id
     where b.status in ('confirmed', 'checked_in', 'completed')), 'receivables');
  perform tests.assert((select sum((x ->> 'amount')::numeric) from jsonb_array_elements(r -> 'by_method') x) = v_expected_received, 'by method sums to total');
  perform tests.assert((select sum((x ->> 'received')::numeric) from jsonb_array_elements(r -> 'series') x) = v_expected_received, 'series sums to total');

  r := public.dashboard_summary(v_today, v_today);
  perform tests.assert(r -> 'financial' is not null and r -> 'financial' <> 'null'::jsonb, 'cashier sees financial dashboard');
  reset role;

  -- Admins (manager role) see financial reports; receptionists do not
  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.assert(public.financial_report(current_date, current_date) is not null, 'admin sees financial report');
  reset role;
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error($q$select public.financial_report(current_date, current_date)$q$, '%PERMISSION_DENIED%');
  r := public.dashboard_summary(v_today - 7, v_today);
  perform tests.assert(r -> 'financial' = 'null'::jsonb, 'receptionist dashboard hides money');
  perform tests.assert((r #>> '{ops,todays_bookings}')::integer >= 1, 'today bookings counted');
  reset role;
end $$;
