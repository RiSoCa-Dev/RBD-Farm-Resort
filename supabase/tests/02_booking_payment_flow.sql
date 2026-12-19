-- End-to-end booking lifecycle, conflict prevention, guest access, payments and balances.
do $$
declare
  v_today date := public.resort_today();
  v_date date := public.resort_today() + 10;
  v_pool1 uuid := tests.pool('pool-1');
  v_pool2 uuid := tests.pool('pool-2');
  v_whole uuid := tests.period('whole_day');
  v_day uuid := tests.period('slot', '07:00');
  v_key uuid := gen_random_uuid();
  r jsonb; r2 jsonb; g jsonb;
  v_id uuid; v_ref text; v_token text;
  v_pay_id uuid;
  v_status text;
  v_avail text;
  v_count integer;
  v_bal record;
begin
  -- 1. Customer submits a reservation (anonymous)
  perform tests.anon_claims();
  set local role anon;
  r := public.create_booking(v_pool1, v_date, v_whole, 12, '  Juan   Dela Cruz ', '0917 123 4567', 'Juan@Example.com',
                             'Birthday party', 'gcash', v_key);
  v_ref := r ->> 'reference'; v_token := r ->> 'access_token'; v_id := (r ->> 'id')::uuid;
  perform tests.assert(v_ref ~ '^RBD-[A-Z0-9]{8}$', 'booking reference format');
  perform tests.assert(r ->> 'status' = 'awaiting_payment', 'online booking awaits payment, got ' || (r ->> 'status'));
  perform tests.assert((r ->> 'total_amount')::numeric = 4500, 'price from pool base price');
  perform tests.assert((r ->> 'reservation_fee')::numeric = 1000, 'reservation fee from settings');
  perform tests.assert(char_length(v_token) = 48, 'access token returned once');

  -- 2. Idempotent retry returns the same booking, without a token
  r2 := public.create_booking(v_pool1, v_date, v_whole, 12, 'Juan Dela Cruz', '09171234567', 'juan@example.com', '', 'gcash', v_key);
  perform tests.assert(r2 ->> 'reference' = v_ref and (r2 ->> 'duplicate')::boolean, 'idempotent retry');
  perform tests.assert(r2 ->> 'access_token' is null, 'token not re-issued');

  -- 3. Double booking is rejected (same period and overlapping slot)
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com')$q$,
    v_pool1, v_date, v_whole), '%SLOT_TAKEN%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com')$q$,
    v_pool1, v_date, v_day), '%INVALID_PERIOD%');
  reset role;
  -- Staff may book time slots, but an overlapping slot is still rejected
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com', '', 'cash', null, 'phone')$q$,
    v_pool1, v_date, v_day), '%SLOT_TAKEN%');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  -- Day-swim slots are not offered online in whole_day mode
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com')$q$,
    v_pool2, v_date, v_day), '%INVALID_PERIOD%');

  reset role;
end $$;

do $$
declare
  v_date date := public.resort_today() + 10;
  v_pool1 uuid := tests.pool('pool-1');
  v_pool2 uuid := tests.pool('pool-2');
  v_whole uuid := tests.period('whole_day');
  v_id uuid; v_ref text; v_token text;
  r jsonb; g jsonb;
  v_pay_id uuid;
  v_count integer;
  v_status text;
  v_bal record;
begin
  select id, reference into v_id, v_ref from public.bookings where pool_id = v_pool1 and booking_date = v_date;

  perform tests.anon_claims();
  set local role anon;
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 31, 'Maria Santos', '09181112222', 'maria@example.com')$q$,
    v_pool2, v_date, v_whole), '%CAPACITY_EXCEEDED%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com')$q$,
    v_pool2, public.resort_today() - 1, v_whole), '%DATE_NOT_ALLOWED%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'M', '09181112222', 'maria@example.com')$q$,
    v_pool2, v_date, v_whole), '%INVALID_INPUT%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '123', 'maria@example.com')$q$,
    v_pool2, v_date, v_whole), '%INVALID_INPUT%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'not-an-email')$q$,
    v_pool2, v_date, v_whole), '%INVALID_INPUT%');
  perform tests.expect_error(format($q$select public.create_booking(%L, %L, %L, 5, 'Maria Santos', '09181112222', 'maria@example.com', '', 'bank_transfer')$q$,
    v_pool2, v_date, v_whole), '%payment method%');

  -- 5. Availability reflects real records and never leaks customer data
  select status into v_status from public.get_public_availability(v_date, v_date, v_pool1) where period_id = v_whole;
  perform tests.assert(v_status = 'booked', 'availability shows booked, got ' || coalesce(v_status, 'null'));
  select status into v_status from public.get_public_availability(v_date, v_date, v_pool2) where period_id = v_whole;
  perform tests.assert(v_status = 'available', 'other pool still available');
  select count(*) into v_count from public.get_public_availability(public.resort_today() - 1, public.resort_today() - 1, v_pool2) where status = 'past';
  perform tests.assert(v_count = 1, 'past dates marked past');
  perform tests.expect_error('select * from public.get_public_availability(current_date, current_date + 100)', '%INVALID_RANGE%');

  -- 6. Guest lookup requires reference + email (or private token)
  perform tests.expect_error(format('select public.get_guest_booking(%L, null, null)', v_ref), '%NOT_FOUND%');
  perform tests.expect_error(format('select public.get_guest_booking(%L, %L, null)', v_ref, 'other@example.com'), '%NOT_FOUND%');
  g := public.get_guest_booking(lower(v_ref), 'JUAN@example.com', null);
  perform tests.assert(g ->> 'reference' = v_ref, 'guest lookup by reference + email');
  perform tests.assert((g ->> 'balance_due')::numeric = 4500, 'initial balance');
  perform tests.assert(g ->> 'customer_name' = 'Juan Dela Cruz', 'name normalised');
  reset role;

  -- 7. Customer submits GCash proof (server/service role only)
  set local role service_role;
  r := public.submit_customer_payment(v_id, 1000, 'gcash', 'reservation_fee', 'GC-REF-123456',
                                      'bookings/' || v_id || '/proof.png', 'image/png', 2048, repeat('a', 64));
  v_pay_id := (r ->> 'payment_id')::uuid;
  perform tests.assert((select status from public.bookings where id = v_id) = 'payment_verification', 'booking awaits verification');
  perform tests.assert((select status from public.payments where id = v_pay_id) = 'pending', 'uploaded proof is NOT marked paid');
  perform tests.expect_error(format($q$select public.submit_customer_payment(%L, 3600, 'gcash', 'balance', 'GC-1', 'x/y.png', 'image/png', 10, %L)$q$,
    v_id, repeat('b', 64)), '%OVERPAYMENT%');
  perform tests.expect_error(format($q$select public.submit_customer_payment(%L, 100, 'gcash', 'partial', '', null, null, null, null)$q$, v_id),
    '%proof of payment%');
  reset role;

  -- 8. Receptionist cannot verify; cashier can
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format('select public.review_payment(%L, true)', v_pay_id), '%PERMISSION_DENIED%');
  reset role;

  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.expect_error(format('select public.review_payment(%L, false, null)', v_pay_id), '%reason is required%');
  r := public.review_payment(v_pay_id, true, 'Matched GCash transaction');
  perform tests.assert(r ->> 'status' = 'verified', 'payment verified');
  perform tests.assert(r ->> 'receipt_number' ~ '^OR-[0-9]{4}-[0-9]{6}$', 'receipt issued');
  perform tests.assert(r ->> 'booking_status' = 'confirmed', 'fee verified auto-confirms booking');
  perform tests.expect_error(format('select public.review_payment(%L, true)', v_pay_id), '%ALREADY_REVIEWED%');

  select * into v_bal from public.booking_balances where booking_id = v_id;
  perform tests.assert(v_bal.net_paid = 1000 and v_bal.balance_due = 3500 and v_bal.payment_state = 'partial', 'balance after fee');

  -- 9. Cash balance at the counter, recorded and auto-verified by the cashier
  perform tests.expect_error(format($q$select public.record_payment(%L, 3500.01, 'cash', 'balance')$q$, v_id), '%OVERPAYMENT%');
  perform tests.expect_error(format($q$select public.record_payment(%L, 10.555, 'cash', 'balance')$q$, v_id), '%INVALID_INPUT%');
  r := public.record_payment(v_id, 3500, 'cash', 'balance', null, 'Paid at front desk');
  perform tests.assert(r ->> 'status' = 'verified' and r ->> 'receipt_number' is not null, 'cash recorded and receipted');
  select * into v_bal from public.booking_balances where booking_id = v_id;
  perform tests.assert(v_bal.balance_due = 0 and v_bal.payment_state = 'paid', 'fully paid');
  reset role;

  -- 10. Payments are immutable, even for the database owner
  perform tests.expect_error(format('update public.payments set amount = 1 where id = %L', v_pay_id), '%IMMUTABLE_RECORD%');
  perform tests.expect_error(format('delete from public.payments where id = %L', v_pay_id), '%IMMUTABLE_RECORD%');
  perform tests.expect_error(format($q$update public.payments set status = 'rejected' where id = %L$q$, v_pay_id), '%IMMUTABLE_RECORD%');
  perform tests.expect_error('delete from public.booking_status_history', '%IMMUTABLE_RECORD%');

  -- 11. Guest view shows the updated balance and history
  perform tests.anon_claims();
  set local role anon;
  g := public.get_guest_booking(v_ref, 'juan@example.com', null);
  perform tests.assert(g ->> 'status' = 'confirmed' and (g ->> 'balance_due')::numeric = 0, 'guest sees confirmed and paid');
  perform tests.assert(jsonb_array_length(g -> 'payments') = 2, 'guest sees both payments');
  perform tests.assert(jsonb_array_length(g -> 'history') = 3, 'status history recorded: ' || (g -> 'history')::text);
  reset role;

  -- 12. Cannot check in before the booking date
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'checked_in')$q$, v_id), '%only be checked in on the booking date%');
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'cancelled', 'x')$q$, v_id), '%PERMISSION_DENIED%');
  reset role;
end $$;

-- Walk-in today: create, confirm with override, check in, complete, calendar visibility.
do $$
declare
  v_pool3 uuid := tests.pool('pool-3');
  v_whole uuid := tests.period('whole_day');
  r jsonb; v_id uuid; v_count integer;
begin
  perform tests.claims('reception@test.local');
  set local role authenticated;
  r := public.create_booking(v_pool3, public.resort_today(), v_whole, 8, 'Pedro Walkin', '09190000000', 'pedro@example.com',
                             '', 'cash', null, 'walk_in', 'Arrived without reservation');
  v_id := (r ->> 'id')::uuid;
  perform tests.assert(r ->> 'status' = 'pending', 'walk-in starts pending');
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'confirmed')$q$, v_id), '%PERMISSION_DENIED%');
  select count(*) into v_count from public.bookings where id = v_id;
  perform tests.assert(v_count = 1, 'receptionist sees booking');
  reset role;

  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'confirmed')$q$, v_id), '%FEE_NOT_PAID%');
  perform public.change_booking_status(v_id, 'confirmed', 'Walk-in will pay in full at the counter');
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'completed')$q$, v_id), '%INVALID_TRANSITION%');
  reset role;

  perform tests.claims('staff@test.local');
  set local role authenticated;
  select count(*) into v_count from public.bookings where id = v_id and status = 'confirmed';
  perform tests.assert(v_count = 1, 'staff sees confirmed booking on calendar');
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'checked_in')$q$, v_id), '%PERMISSION_DENIED%');
  reset role;

  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform public.change_booking_status(v_id, 'checked_in');
  perform public.change_booking_status(v_id, 'completed');
  perform tests.assert((select status from public.bookings where id = v_id) = 'completed', 'booking completed');
  perform tests.assert((select count(*) from public.booking_status_history where booking_id = v_id) = 4, 'four status changes recorded');
  perform tests.assert((select changed_by_label from public.booking_status_history where booking_id = v_id and to_status = 'checked_in') = 'Rita Reception',
    'status change records who');
  reset role;
end $$;

-- Cancellation and hold expiry release availability.
do $$
declare
  v_date date := public.resort_today() + 20;
  v_pool2 uuid := tests.pool('pool-2');
  v_whole uuid := tests.period('whole_day');
  r jsonb; v_id uuid; v_status text;
begin
  perform tests.anon_claims();
  set local role anon;
  r := public.create_booking(v_pool2, v_date, v_whole, 20, 'Liza Cancel', '09201234567', 'liza@example.com');
  v_id := (r ->> 'id')::uuid;
  -- Customer cancels an unpaid booking: released immediately
  perform tests.expect_error(format($q$select public.guest_request_cancellation(%L, 'wrong@example.com', null, 'Change of plans')$q$, r ->> 'reference'), '%NOT_FOUND%');
  perform tests.assert(public.guest_request_cancellation(r ->> 'reference', null, r ->> 'access_token', 'Change of plans') ->> 'result' = 'cancelled',
    'unpaid booking cancelled by customer');
  select status into v_status from public.get_public_availability(v_date, v_date, v_pool2) where period_id = v_whole;
  perform tests.assert(v_status = 'available', 'cancellation releases availability');

  -- Re-book, then let the hold expire
  r := public.create_booking(v_pool2, v_date, v_whole, 20, 'Hold Expiry', '09201234568', 'hold@example.com');
  v_id := (r ->> 'id')::uuid;
  reset role;
  update public.bookings set hold_expires_at = now() - interval '1 minute' where id = v_id;
  perform tests.assert(public.expire_stale_holds() = 1, 'one hold expired');
  perform tests.assert((select status from public.bookings where id = v_id) = 'cancelled', 'expired hold cancelled');

  -- Staff cancellation with reason also releases the slot
  set local role anon;
  r := public.create_booking(v_pool2, v_date, v_whole, 20, 'Staff Cancel', '09201234569', 'staffcancel@example.com');
  v_id := (r ->> 'id')::uuid;
  reset role;
  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'cancelled')$q$, v_id), '%reason is required%');
  perform public.change_booking_status(v_id, 'cancelled', 'Customer called to cancel');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  select status into v_status from public.get_public_availability(v_date, v_date, v_pool2) where period_id = v_whole;
  perform tests.assert(v_status = 'available', 'staff cancellation releases availability');
  reset role;
end $$;
