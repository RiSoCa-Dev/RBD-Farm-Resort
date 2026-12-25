-- Maintenance blocks availability, conflicts need an authorized resolution, edits re-check rules.
do $$
declare
  v_date date := public.resort_today() + 30;
  v_tz text := public.resort_timezone();
  v_pool1 uuid := tests.pool('pool-1');
  v_pool2 uuid := tests.pool('pool-2');
  v_pool3 uuid := tests.pool('pool-3');
  v_whole text := 'Whole Day';
  v_start timestamptz := (v_date + time '00:00') at time zone public.resort_timezone();
  r jsonb; v_status text; v_id uuid; v_conf_id uuid;
begin
  -- Receptionists cannot schedule maintenance
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.schedule_maintenance(%L, %L, %L, 'maintenance', 'Cleaning')$q$,
    v_pool2, v_start, v_start + interval '1 day'), '%PERMISSION_DENIED%');
  reset role;

  -- Manager blocks Pool 2 for the whole day
  perform tests.claims('manager@test.local');
  set local role authenticated;
  r := public.schedule_maintenance(v_pool2, v_start, v_start + interval '1 day', 'maintenance', 'Filter replacement');
  perform tests.assert(jsonb_array_length(r -> 'conflicts') = 0, 'no conflicts');
  reset role;

  perform tests.anon_claims();
  set local role anon;
  v_status := tests.day_status(v_pool2, v_date);
  perform tests.assert(v_status = 'closed', 'maintenance blocks availability, got ' || coalesce(v_status, 'null'));
  perform tests.expect_error(format($q$select tests.create_booking(%L, %L, %L, 10, 'Ana Reyes', '09170001111', 'ana@example.com')$q$,
    v_pool2, v_date, v_whole), '%POOL_UNAVAILABLE%');
  -- A confirmed booking on Pool 3 that day
  r := tests.create_booking(v_pool3, v_date, v_whole, 6, 'Ben Torres', '09170002222', 'ben@example.com');
  v_conf_id := (r ->> 'id')::uuid;
  reset role;

  perform tests.claims('cashier@test.local');
  set local role authenticated;
  perform public.record_payment(v_conf_id, 600, 'gcash', 'reservation_fee', 'GC-998877');
  perform tests.assert((select status from public.bookings where id = v_conf_id) = 'confirmed', 'confirmed after fee');
  reset role;

  -- Maintenance over a confirmed booking is refused without a resolution...
  perform tests.claims('manager@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select public.schedule_maintenance(%L, %L, %L, 'blocked', 'Private event')$q$,
    v_pool3, v_start, v_start + interval '1 day'), '%MAINTENANCE_CONFLICT%');
  -- ...and allowed with an explicit, recorded resolution by an authorized user
  r := public.schedule_maintenance(v_pool3, v_start, v_start + interval '1 day', 'blocked', 'Private event',
                                   'Guest moved to Pool 1 by phone; booking to be edited');
  perform tests.assert(jsonb_array_length(r -> 'conflicts') = 1, 'conflict reported');
  perform tests.assert((select conflict_resolution from public.maintenance_schedules where id = (r ->> 'id')::uuid) is not null, 'resolution stored');

  -- Edit: move the booking to Pool 1 (free that day), price re-quoted
  r := tests.update_booking(v_conf_id, v_pool1, v_date, v_whole, 6, '', 'Moved due to private event', 0, 'Pool 3 blocked');
  perform tests.assert((r ->> 'total_amount')::numeric = 4500, 'price re-quoted for new pool');
  perform tests.assert((select pool_id from public.bookings where id = v_conf_id) = v_pool1, 'booking moved');
  -- Moving into maintenance is refused
  perform tests.expect_error(format($q$select tests.update_booking(%L, %L, %L, %L, 6, '', '', 0)$q$, v_conf_id, v_pool2, v_date, v_whole),
    '%POOL_UNAVAILABLE%');
  -- Over capacity is refused
  perform tests.expect_error(format($q$select tests.update_booking(%L, %L, %L, %L, 99, '', '', 0)$q$, v_conf_id, v_pool1, v_date, v_whole),
    '%CAPACITY_EXCEEDED%');
  -- Discount cannot push the total under what was already paid
  perform tests.expect_error(format($q$select tests.update_booking(%L, %L, %L, %L, 6, '', '', 4200)$q$, v_conf_id, v_pool1, v_date, v_whole),
    '%TOTAL_BELOW_PAID%');
  r := tests.update_booking(v_conf_id, v_pool1, v_date, v_whole, 6, '', 'Loyalty discount', 500, 'Repeat guest');
  perform tests.assert((r ->> 'total_amount')::numeric = 4000, 'discount applied');

  -- Cancel the maintenance block: availability returns
  perform public.cancel_maintenance((select id from public.maintenance_schedules where pool_id = v_pool2 and status = 'scheduled' limit 1), 'Done early');
  reset role;
  perform tests.anon_claims();
  set local role anon;
  v_status := tests.day_status(v_pool2, v_date);
  perform tests.assert(v_status = 'available', 'cancelled maintenance restores availability');
  reset role;

  -- Receptionist cannot give discounts
  perform tests.claims('reception@test.local');
  set local role authenticated;
  perform tests.expect_error(format($q$select tests.update_booking(%L, %L, %L, %L, 6, '', '', 100)$q$, v_conf_id, v_pool1, v_date, v_whole),
    '%PERMISSION_DENIED%');
  reset role;

  -- Pricing rules: weekend price override applies to new quotes
  insert into public.pricing_rules (name, pool_id, days_of_week, price, priority)
  values ('Pool 1 weekend', v_pool1, array[0, 6]::smallint[], 5000, 10);
  perform tests.assert(public._unit_rate(v_pool1, date '2027-01-02', 'base', 4500) = 5000, 'Saturday uses weekend price');
  perform tests.assert(public._unit_rate(v_pool1, date '2027-01-04', 'base', 4500) = 4500, 'Monday uses base price');
  insert into public.holidays (holiday_date, name) values (date '2027-01-04', 'Test holiday');
  insert into public.pricing_rules (name, pool_id, holidays_only, price, priority) values ('Holiday', v_pool1, true, 6000, 20);
  perform tests.expect_error($q$insert into public.pricing_rules (name, price) values ('Everything one price', 100)$q$, '%pricing_rules_scope%');
  perform tests.assert(public._unit_rate(v_pool1, date '2027-01-04', 'base', 4500) = 6000, 'holiday price wins by priority');
end $$;
