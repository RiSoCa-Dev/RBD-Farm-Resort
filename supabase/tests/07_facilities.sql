-- The six real facilities: catalogue, pricing, capacity, conflicts, nights, events.
do $$
declare
  v_public uuid := tests.facility('public-pool');
  v_private uuid := tests.facility('private-pool');
  v_room uuid := tests.facility('room');
  v_events uuid := tests.facility('events');
  v_morning uuid := tests.session('Morning Session');
  v_basic uuid := tests.package(tests.facility('private-pool'), 'Private Basic');
  v_event uuid := tests.package(tests.facility('events'), 'Standard Event Area');
  v_date date := public.resort_today() + 14;
  v_who jsonb := '{"full_name":"Lea Santos","mobile":"09170001234"}';
  q jsonb; r jsonb; o jsonb; v_id uuid;
begin
  perform tests.anon_claims();
  set local role anon;
  perform tests.assert((select count(*) from public.pools where slug in ('public-pool', 'private-pool', 'room', 'events', 'fishpond', 'parking')) = 6, 'six facilities published');
  perform tests.assert((select count(*) from public.pools where kind = 'room') = 1, 'exactly one room');

  -- Public pool: 2 adults + 2 children = 500, toddlers free, 30% deposit
  q := public.quote_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 2, 'children', 2));
  perform tests.assert((q ->> 'total')::numeric = 500, 'spec example is 500, got ' || (q ->> 'total'));
  perform tests.assert((q ->> 'deposit')::numeric = 150 and (q ->> 'balance')::numeric = 350, '30 percent deposit');
  q := public.quote_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 1, 'children', 0, 'toddlers', 2));
  perform tests.assert((q ->> 'total')::numeric = 150 and (q ->> 'guests')::integer = 3, 'toddlers are free but counted');
  -- A price sent by the browser is ignored
  q := public.quote_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 2, 'total', 1, 'price', 1));
  perform tests.assert((q ->> 'total')::numeric = 300, 'client price ignored');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","period_id":"%s","adults":0,"children":2}')$q$, v_public, v_date, v_morning), '%at least one adult%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","adults":2}')$q$, v_public, v_date), '%choose a swimming session%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"nope","adults":2}')$q$, v_public), '%INVALID_INPUT%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","period_id":"%s","adults":-2}')$q$, v_public, v_date, v_morning), '%INVALID_INPUT%');

  -- Capacity is shared across bookings in a session
  r := public.create_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 60), v_who);
  r := public.create_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 30, 'children', 5), v_who);
  o := public.get_day_options(v_public, v_date);
  perform tests.assert((o #>> '{sessions,0,remaining}')::integer = 5 and o #>> '{sessions,0,status}' = 'limited', 'five places left');
  perform tests.expect_error(format($q$select public.create_reservation(%L, '{"date":"%s","period_id":"%s","adults":6}', '{"full_name":"Too Many","mobile":"09170001234"}')$q$,
    v_public, v_date, v_morning), '%only 5 place%');
  r := public.create_reservation(v_public, jsonb_build_object('date', v_date, 'period_id', v_morning, 'adults', 5), v_who);
  perform tests.assert(public.get_day_options(v_public, v_date) #>> '{sessions,0,status}' = 'full', 'session full');
  perform tests.assert(tests.day_status(v_public, v_date) = 'available', 'other sessions still open');

  -- Private pool: package, extra hours, start times
  q := public.quote_reservation(v_private, jsonb_build_object('date', v_date, 'package_id', v_basic, 'start_time', '09:00', 'extra_hours', 2, 'adults', 8));
  perform tests.assert((q ->> 'total')::numeric = 3900, 'basic 2500 + 2 extra hours at 700');
  r := public.create_reservation(v_private, jsonb_build_object('date', v_date, 'package_id', v_basic, 'start_time', '09:00', 'adults', 8), v_who);
  perform tests.assert(r ->> 'reference' ~ ('^RBD-' || extract(year from public.resort_today()) || '-[0-9]{6}$'), 'numbered reference');
  perform tests.expect_error(format($q$select public.create_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"11:00","adults":4}', '{"full_name":"Late Comer","mobile":"09170009999"}')$q$,
    v_private, v_date, v_basic), '%SLOT_TAKEN%');
  r := public.create_reservation(v_private, jsonb_build_object('date', v_date, 'package_id', v_basic, 'start_time', '12:00', 'adults', 4), v_who);
  perform tests.assert(r ->> 'reference' is not null, 'back-to-back slot allowed');
  o := public.get_day_options(v_private, v_date, 180);
  perform tests.assert((select x ->> 'status' from jsonb_array_elements(o -> 'slots') x where (x ->> 'start_at')::timestamptz = (v_date + time '10:00') at time zone 'Asia/Manila') = 'booked', 'overlapping start shown booked');
  perform tests.assert((select x ->> 'status' from jsonb_array_elements(o -> 'slots') x where (x ->> 'start_at')::timestamptz = (v_date + time '15:00') at time zone 'Asia/Manila') = 'available', 'later start open');
  perform tests.assert(tests.day_status(v_private, v_date) = 'limited', 'partly booked day');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"21:00","adults":4}')$q$, v_private, v_date, v_basic), '%outside opening hours%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"15:17","adults":4}')$q$, v_private, v_date, v_basic), '%listed start times%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"15:00","extra_hours":9,"adults":4}')$q$, v_private, v_date, v_basic), '%extra hours%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"15:00","adults":21}')$q$, v_private, v_date, v_basic), '%CAPACITY_EXCEEDED%');

  -- Room: nights, extra guests, no overlap, same-day turnover
  q := public.quote_reservation(v_room, jsonb_build_object('date', v_date, 'end_date', v_date + 2, 'adults', 3));
  perform tests.assert((q ->> 'total')::numeric = 4200, 'two nights + one extra guest = 4200, got ' || (q ->> 'total'));
  r := public.create_reservation(v_room, jsonb_build_object('date', v_date, 'end_date', v_date + 2, 'adults', 2), v_who);
  perform tests.expect_error(format($q$select public.create_reservation(%L, '{"date":"%s","end_date":"%s","adults":2}', '{"full_name":"Overlap Guest","mobile":"09170009999"}')$q$,
    v_room, v_date + 1, v_date + 3), '%SLOT_TAKEN%');
  r := public.create_reservation(v_room, jsonb_build_object('date', v_date + 2, 'end_date', v_date + 3, 'adults', 2), v_who);
  perform tests.assert(r ->> 'reference' is not null, 'check-in on the previous guest''s check-out day');
  perform tests.assert(tests.day_status(v_room, v_date + 1) = 'full' and tests.day_status(v_room, v_date + 3) = 'available', 'room nights');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","end_date":"%s","adults":2}')$q$, v_room, v_date, v_date), '%check-out must be after%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","end_date":"%s","adults":5}')$q$, v_room, v_date + 10, v_date + 11), '%CAPACITY_EXCEEDED%');

  -- Events need an event type and cannot overlap
  perform tests.expect_error(format($q$select public.create_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"10:00","adults":50}', '{"full_name":"Party Host","mobile":"09170009999"}')$q$,
    v_events, v_date, v_event), '%what kind of event%');
  r := public.create_reservation(v_events, jsonb_build_object('date', v_date, 'package_id', v_event, 'start_time', '10:00', 'extra_hours', 1, 'adults', 50), v_who,
    '{"event_type":"Birthday","setup_requirements":"Long tables"}');
  perform tests.assert((r ->> 'total_amount')::numeric = 4200, 'event 3500 + 700');
  perform tests.expect_error(format($q$select public.create_reservation(%L, '{"date":"%s","package_id":"%s","start_time":"14:00","adults":10}', '{"full_name":"Party Host","mobile":"09170009999"}', '{"event_type":"Reunion"}')$q$,
    v_events, v_date, v_event), '%SLOT_TAKEN%');

  -- Informational facilities can't be booked
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","adults":2}')$q$, tests.facility('fishpond'), v_date), '%NOT_BOOKABLE%');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","adults":2}')$q$, tests.facility('parking'), v_date), '%NOT_BOOKABLE%');
  -- Staff mode is refused to visitors; internal helpers and codes are private
  perform tests.expect_error(format($q$select public.get_facility_calendar(%L, current_date, current_date, true)$q$, v_public), '%PERMISSION_DENIED%');
  perform tests.expect_error('select * from public.booking_checkins', '%permission denied%');
  perform tests.expect_error('select * from public.booking_counters', '%permission denied%');
  perform tests.expect_error('select public._next_reference()', '%permission denied%');
  perform tests.expect_error('select * from public.claim_reminders()', '%permission denied%');
  reset role;

  -- Weekend percentage rule, special closing, session capacity, promotions
  insert into public.pricing_rules (name, pool_id, mode, percent, price, target, days_of_week, priority)
    values ('Weekend +20%', v_public, 'percent', 20, 0, 'base', array[extract(dow from v_date + 1)]::smallint[], 5);
  insert into public.special_dates (special_date, is_closed, note) values (v_date + 2, true, 'Resort holiday');
  insert into public.special_dates (pool_id, special_date, capacity) values (v_public, v_date + 3, 10);
  insert into public.promotions (name, kind, value, pool_id) values ('Opening promo', 'percent', 10, v_public);
  insert into public.promotions (name, code, kind, value, max_uses) values ('Family code', 'FAMILY', 'amount', 100, 1);
  perform tests.anon_claims();
  set local role anon;
  q := public.quote_reservation(v_public, jsonb_build_object('date', v_date + 1, 'period_id', v_morning, 'adults', 1, 'children', 1));
  perform tests.assert((q ->> 'subtotal')::numeric = 280 and (q ->> 'discount')::numeric = 28, 'weekend adult 180 + child 100, minus 10 percent');
  q := public.quote_reservation(v_public, jsonb_build_object('date', v_date + 1, 'period_id', v_morning, 'adults', 2, 'promo_code', 'family'));
  perform tests.assert((q ->> 'discount')::numeric = 100, 'code replaces automatic promo');
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","period_id":"%s","adults":1,"promo_code":"NOPE"}')$q$, v_public, v_date + 1, v_morning), '%INVALID_PROMO%');
  perform tests.assert((select count(*) from public.promotions) = 1, 'codes are not listed publicly');
  r := public.create_reservation(v_public, jsonb_build_object('date', v_date + 1, 'period_id', v_morning, 'adults', 2, 'promo_code', 'FAMILY'), v_who);
  perform tests.expect_error(format($q$select public.quote_reservation(%L, '{"date":"%s","period_id":"%s","adults":2,"promo_code":"FAMILY"}')$q$, v_public, v_date + 1, v_morning), '%INVALID_PROMO%');
  perform tests.assert(tests.day_status(v_public, v_date + 2) = 'closed' and tests.day_status(v_room, v_date + 2) in ('closed'), 'resort-wide closing');
  perform tests.assert((public.get_day_options(v_public, v_date + 3) #>> '{sessions,0,remaining}')::integer = 10, 'special capacity');

  -- Pay at the resort: a request, not a confirmed booking
  r := public.create_reservation(v_public, jsonb_build_object('date', v_date + 5, 'period_id', v_morning, 'adults', 2), v_who, '{}', 'cash');
  perform tests.assert(r ->> 'status' = 'pending' and r ->> 'hold_expires_at' is not null, 'cash booking waits for staff');
  reset role;
end $$;

-- QR check-in, access codes, staff permissions
do $$
declare
  v_public uuid := tests.facility('public-pool');
  v_evening uuid;
  r jsonb; g jsonb; l jsonb; v_id uuid; v_token text;
begin
  -- An always-open session for today so the test runs at any hour.
  insert into public.booking_periods (pool_id, name, kind, start_time, end_time) values (v_public, 'All Day Test', 'slot', '00:00', '00:00') returning id into v_evening;
  perform tests.claims('staff@test.local');
  set local role authenticated;
  r := public.create_reservation(v_public, jsonb_build_object('date', public.resort_today(), 'period_id', v_evening, 'adults', 2),
    '{"full_name":"Walk In","mobile":"09175551111"}', '{}', 'cash', null, 'walk_in');
  v_id := (r ->> 'id')::uuid;
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'confirmed', 'ok then')$q$, v_id), '%PERMISSION_DENIED%');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  g := public.get_guest_booking(r ->> 'reference', null, null, lower(r ->> 'access_code'));
  perform tests.assert(g ->> 'checkin_token' is null, 'no QR before confirmation');
  perform tests.expect_error(format('select public.get_guest_booking(%L, null, null, %L)', r ->> 'reference', '0000000000'), '%NOT_FOUND%');
  reset role;
  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform public.record_payment(v_id, 100, 'cash', 'partial');
  reset role;
  perform tests.assert((select status from public.bookings where id = v_id) = 'confirmed', 'deposit confirms');
  perform tests.anon_claims();
  set local role anon;
  g := public.get_guest_booking(r ->> 'reference', null, r ->> 'access_token');
  v_token := g ->> 'checkin_token';
  perform tests.assert(char_length(v_token) = 48 and v_token <> r ->> 'access_token', 'QR token issued and separate from the private link');
  perform tests.expect_error(format('select public.lookup_checkin(%L)', v_token), '%permission denied%');
  reset role;
  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform tests.expect_error(format('select public.lookup_checkin(%L)', v_token), '%PERMISSION_DENIED%');
  reset role;
  perform tests.claims('staff@test.local');
  set local role authenticated;
  perform tests.expect_error(format('select public.lookup_checkin(%L)', repeat('0', 48)), '%NOT_FOUND%');
  l := public.lookup_checkin(v_token);
  perform tests.assert((l ->> 'can_check_in')::boolean and (l ->> 'balance_due')::numeric > 0, 'balance shown at the gate');
  perform public.change_booking_status(v_id, 'checked_in');
  l := public.lookup_checkin(null, r ->> 'reference');
  perform tests.assert(l ->> 'checked_in_by' = 'Sam Staff' and l ->> 'checked_in_at' is not null and not (l ->> 'can_check_in')::boolean, 'check-in time and staff recorded');
  perform tests.expect_error(format($q$select public.change_booking_status(%L, 'checked_in')$q$, v_id), '%INVALID_TRANSITION%');
  l := public.reissue_guest_access(v_id);
  perform tests.assert(public.facility_snapshot() -> 'sessions' is not null, 'snapshot for staff');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  perform tests.expect_error(format('select public.get_guest_booking(%L, null, %L)', r ->> 'reference', r ->> 'access_token'), '%NOT_FOUND%');
  perform tests.assert(public.get_guest_booking(r ->> 'reference', null, null, l ->> 'access_code') ->> 'reference' = r ->> 'reference', 'new code works');
  reset role;
end $$;

-- Editing a booking: its own slot counts as free for staff only.
-- Gateway payments: server only, applied once, never above the balance.
do $$
declare
  v_pool uuid := tests.facility('private-pool');
  v_pack uuid;
  v_date date := public.resort_today() + 40;
  v_sel jsonb;
  r jsonb;
  g jsonb;
  v_id uuid;
begin
  select id into v_pack from public.price_packages where pool_id = v_pool and is_active order by sort_order limit 1;
  v_sel := jsonb_build_object('date', v_date, 'package_id', v_pack, 'start_time', '09:00', 'adults', 4);
  r := public.create_reservation(v_pool, v_sel, '{"full_name":"Gateway Guest","mobile":"09171234567","email":"gateway@test.local"}');
  v_id := (r ->> 'id')::uuid;

  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.assert(not (public.quote_reservation(v_pool, v_sel, true) ->> 'available')::boolean, 'slot is taken');
  perform tests.assert((public.quote_reservation(v_pool, v_sel, true, v_id) ->> 'available')::boolean, 'own slot is free while editing');
  perform tests.expect_error($q$select public.record_gateway_payment('paymongo', 'evt_x', 'checkout_session.payment.paid', '{}', 'RBD-2026-000001', 1, 'gcash', 'pay_x')$q$, '%permission denied%');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  perform tests.assert(not (public.quote_reservation(v_pool, v_sel, false, v_id) ->> 'available')::boolean, 'guests cannot exclude a booking');
  reset role;

  set local role service_role;
  g := public.record_gateway_payment('paymongo', 'evt_1', 'checkout_session.payment.paid', '{}', r ->> 'reference', (r ->> 'reservation_fee')::numeric, 'gcash', 'pay_1');
  perform tests.assert(g ->> 'result' = 'recorded' and (g ->> 'confirmed')::boolean, 'gateway deposit confirms');
  g := public.record_gateway_payment('paymongo', 'evt_1', 'checkout_session.payment.paid', '{}', r ->> 'reference', (r ->> 'reservation_fee')::numeric, 'gcash', 'pay_1');
  perform tests.assert(g ->> 'result' = 'duplicate', 'repeat event ignored');
  g := public.record_gateway_payment('paymongo', 'evt_2', 'checkout_session.payment.paid', '{}', r ->> 'reference', 999999, 'gcash', 'pay_2');
  perform tests.assert(g ->> 'result' = 'review', 'overpayment goes to staff');
  reset role;
  perform tests.assert((select count(*) from public.payments where booking_id = v_id) = 1, 'one payment recorded');
end $$;
