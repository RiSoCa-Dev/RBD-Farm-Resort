-- Role-based access control, account lifecycle, customer self-service and audit trail.
do $$
declare
  v_count integer;
  v_customer uuid := tests.user_id('customer@test.local');
  v_manager uuid := tests.user_id('manager@test.local');
  v_admin uuid := tests.user_id('admin@test.local');
  r jsonb;
begin
  -- Staff (lowest role): bookings visible for operations, but no customer, payment or finance data
  perform tests.claims('staff@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from public.customers) = 0, 'staff cannot list customers');
  perform tests.assert((select count(*) from public.payments) = 0, 'staff cannot list payments');
  perform tests.assert((select count(*) from public.payment_proofs) = 0, 'staff cannot list payment proofs');
  perform tests.assert((select count(*) from public.audit_logs) = 0, 'staff cannot read audit logs');
  perform tests.assert((select count(*) from public.employees) = 0, 'staff cannot read employees');
  perform tests.assert((select count(*) from public.bookings) > 0, 'staff can read bookings');
  perform tests.expect_error($q$select public.financial_report(current_date, current_date)$q$, '%PERMISSION_DENIED%');
  update public.website_settings set value = '"x"' where key = 'hero.heading';
  perform tests.assert((select value #>> '{}' from public.website_settings where key = 'hero.heading') <> 'x', 'staff cannot edit content');
  update public.pools set base_price = 1;
  perform tests.assert((select count(*) from public.pools where base_price = 1) = 0, 'staff cannot edit pools');
  reset role;

  -- Storage: private buckets only readable with the right permission
  insert into storage.objects (bucket_id, name) values ('payment-proofs', 'bookings/x/proof.png'), ('expense-receipts', 'x/receipt.pdf'),
    ('media', 'pools/a.png');
  perform tests.anon_claims();
  set local role anon;
  perform tests.assert((select count(*) from storage.objects where bucket_id in ('payment-proofs', 'expense-receipts')) = 0, 'anon cannot see private files');
  perform tests.assert((select count(*) from storage.objects where bucket_id = 'media') = 1, 'anon can see public media');
  reset role;
  perform tests.claims('staff@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from storage.objects where bucket_id in ('payment-proofs', 'expense-receipts')) = 0, 'staff cannot see private files');
  reset role;
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from storage.objects where bucket_id = 'payment-proofs') = 1, 'cashier can read payment proofs');
  perform tests.assert((select count(*) from storage.objects where bucket_id = 'expense-receipts') = 1, 'cashier can read receipts');
  reset role;
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from storage.objects where bucket_id = 'expense-receipts') = 0, 'receptionist cannot read receipts');
  reset role;

  -- Content: managers may edit content settings but not business settings
  perform tests.claims('manager@test.local');
  set local role authenticated;
  update public.website_settings set value = '"Welcome to RBD Farms"' where key = 'hero.heading';
  perform tests.assert((select value #>> '{}' from public.website_settings where key = 'hero.heading') = 'Welcome to RBD Farms', 'manager edits content');
  update public.website_settings set value = '1' where key = 'booking.reservation_fee';
  perform tests.assert(public.setting_numeric('booking.reservation_fee', 0) = 1000, 'manager cannot change the fee');
  perform tests.expect_error(format($q$select public.set_user_roles(%L, array['cashier']::public.app_role[])$q$, v_manager), '%PERMISSION_DENIED%');
  reset role;

  -- Super admin manages users; safeguards prevent lock-out
  perform tests.claims('admin@test.local');
  set local role authenticated;
  update public.website_settings set value = '1500' where key = 'booking.reservation_fee';
  perform tests.assert(public.setting_numeric('booking.reservation_fee', 0) = 1500, 'admin changes the fee');
  perform tests.assert((select updated_by from public.website_settings where key = 'booking.reservation_fee') = v_admin, 'settings stamped');
  update public.website_settings set value = '1000' where key = 'booking.reservation_fee';
  perform tests.expect_error(format($q$select public.set_user_roles(%L, array['manager']::public.app_role[])$q$, v_admin), '%cannot remove your own super admin%');
  perform tests.expect_error(format('select public.set_user_active(%L, false)', v_admin), '%cannot deactivate your own%');
  perform public.set_user_roles(v_manager, array['manager', 'cashier']::public.app_role[]);
  perform public.set_user_active(v_manager, false);
  reset role;

  -- A deactivated account loses every permission immediately
  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.assert(not public.has_permission('bookings.view'), 'deactivated user has no permissions');
  perform tests.assert((select count(*) from public.customers) = 0, 'deactivated user sees no customers');
  reset role;
  perform tests.claims('admin@test.local');
  set local role authenticated;
  perform public.set_user_active(v_manager, true);
  perform public.set_user_roles(v_manager, array['manager']::public.app_role[]);
  reset role;

  -- Users cannot escalate their own privileges
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error($q$insert into public.user_roles (user_id, role) values (auth.uid(), 'super_admin')$q$, '%permission denied%');
  perform tests.expect_error($q$update public.profiles set is_active = true where id = auth.uid()$q$, '%permission denied%');
  update public.profiles set full_name = 'Rita R.' where id = auth.uid();
  perform tests.assert((select full_name from public.profiles where id = auth.uid()) = 'Rita R.', 'user edits own name');
  reset role;

  -- Bootstrap cannot create a second super admin
  set local role service_role;
  perform tests.expect_error(format($q$select public.bootstrap_first_admin(%L, 'Sneaky')$q$, v_customer), '%ALREADY_INITIALIZED%');
  reset role;

  -- Signed-in customer sees only their own bookings
  perform tests.claims('customer@test.local');
  set local role authenticated;
  r := public.create_booking(tests.pool('pool-1'), public.resort_today() + 40, tests.period('whole_day'), 10, 'Cora Customer',
                             '09175550000', 'customer@test.local');
  perform tests.assert((select count(*) from public.bookings) = 1, 'customer sees exactly one booking');
  perform tests.assert((select count(*) from public.customers) = 1, 'customer sees own record only');
  perform tests.assert((select count(*) from public.payments) = 0, 'customer sees no other payments');
  perform tests.assert(not public.is_staff(), 'customer is not staff');
  reset role;

  -- Audit log captured key actions and is append-only
  select count(*) into v_count from public.audit_logs where action in ('booking.created', 'payment.verified', 'payment.recorded',
    'booking.status_changed', 'maintenance.scheduled', 'refund.created');
  perform tests.assert(v_count >= 10, 'audit trail populated: ' || v_count);
  perform tests.assert(exists (select 1 from public.audit_logs where entity_type = 'user_roles'), 'role changes audited');
  perform tests.expect_error('delete from public.audit_logs', '%IMMUTABLE_RECORD%');
  perform tests.expect_error($q$update public.audit_logs set summary = 'x'$q$, '%IMMUTABLE_RECORD%');

  -- Notifications reach only the audience that may see them
  perform tests.claims('staff@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from public.notifications where audience_permission = 'payments.verify') = 0, 'staff do not get payment alerts');
  perform public.mark_notifications_read(null);
  perform tests.assert((select count(*) from public.notification_reads) = (select count(*) from public.notifications), 'mark all read');
  reset role;
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.assert((select count(*) from public.notifications where audience_permission = 'payments.verify') > 0, 'cashier gets payment alerts');
  reset role;
end $$;
