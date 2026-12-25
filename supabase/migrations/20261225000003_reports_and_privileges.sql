-- =====================================================================
-- RBD Farm and Resort - 0011 Reports, dashboard snapshot, privileges
-- =====================================================================

create or replace function public.financial_report(p_from date, p_to date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_bucket text := case when p_to - p_from > 92 then 'month' else 'day' end;
  v_result jsonb;
begin
  perform public.require_permission('reports.financial');
  if p_to < p_from or p_to - p_from > 1100 then
    raise exception 'INVALID_RANGE: choose a range of up to 3 years' using errcode = 'P0001';
  end if;

  with
  sold as (
    select b.* from public.bookings b
    where b.booking_date between p_from and p_to and b.status in ('confirmed', 'checked_in', 'completed')
  ),
  received as (
    select p.*, public.local_date(p.paid_at) as d from public.payments p
    where p.status = 'verified' and public.local_date(p.paid_at) between p_from and p_to
  ),
  refunded as (
    select r.*, public.local_date(r.processed_at) as d from public.refunds r
    where public.local_date(r.processed_at) between p_from and p_to
  ),
  spent as (
    select e.*, c.name as category from public.expenses e join public.expense_categories c on c.id = e.category_id
    where e.status = 'active' and e.expense_date between p_from and p_to
  ),
  buckets as (
    select date_trunc(v_bucket, g)::date as bucket
    from generate_series(p_from, p_to, ('1 ' || v_bucket)::interval) g
  ),
  series as (
    select bk.bucket,
      coalesce((select sum(amount) from received r where date_trunc(v_bucket, r.d)::date = bk.bucket), 0) as received,
      coalesce((select sum(amount) from refunded r where date_trunc(v_bucket, r.d)::date = bk.bucket), 0) as refunds,
      coalesce((select sum(amount) from spent s where date_trunc(v_bucket, s.expense_date)::date = bk.bucket), 0) as expenses,
      coalesce((select sum(total_amount) from sold s where date_trunc(v_bucket, s.booking_date)::date = bk.bucket), 0) as sales,
      (select count(*) from sold s where date_trunc(v_bucket, s.booking_date)::date = bk.bucket) as bookings
    from buckets bk
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'bucket', v_bucket,
    'totals', jsonb_build_object(
      'booking_sales', (select coalesce(sum(total_amount), 0) from sold),
      'bookings_count', (select count(*) from sold),
      'average_booking_value', (select coalesce(round(avg(total_amount), 2), 0) from sold),
      'payments_received', (select coalesce(sum(amount), 0) from received),
      'refunds', (select coalesce(sum(amount), 0) from refunded),
      'expenses_paid', (select coalesce(sum(amount), 0) from spent),
      'net_cash_movement', (select coalesce(sum(amount), 0) from received)
                          - (select coalesce(sum(amount), 0) from refunded)
                          - (select coalesce(sum(amount), 0) from spent),
      'pending_payments', (select coalesce(sum(amount), 0) from public.payments where status = 'pending'),
      'pending_payments_count', (select count(*) from public.payments where status = 'pending'),
      'outstanding_receivables', (select coalesce(sum(bb.balance_due), 0) from public.booking_balances bb
                                  join public.bookings b on b.id = bb.booking_id
                                  where b.status in ('confirmed', 'checked_in', 'completed')),
      'cancelled_count', (select count(*) from public.bookings b where b.status in ('cancelled', 'rejected')
                          and public.local_date(b.cancelled_at) between p_from and p_to),
      'no_show_count', (select count(*) from public.bookings b where b.status = 'no_show' and b.booking_date between p_from and p_to)
    ),
    'series', (select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket, 'received', received, 'refunds', refunds,
                 'expenses', expenses, 'sales', sales, 'bookings', bookings, 'net', received - refunds - expenses) order by bucket), '[]'::jsonb) from series),
    'by_pool', (select coalesce(jsonb_agg(x order by x ->> 'pool'), '[]'::jsonb) from (
        select jsonb_build_object('pool', p.name,
          'sales', coalesce((select sum(total_amount) from sold s where s.pool_id = p.id), 0),
          'bookings', (select count(*) from sold s where s.pool_id = p.id),
          'received', coalesce((select sum(r.amount) from received r join public.bookings b on b.id = r.booking_id where b.pool_id = p.id), 0)) as x
        from public.pools p where (not p.is_archived and p.kind not in ('fishpond', 'parking')) or exists (select 1 from sold s where s.pool_id = p.id)) t),
    'by_method', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'amount', amount, 'count', cnt) order by amount desc), '[]'::jsonb)
        from (select method, sum(amount) as amount, count(*) as cnt from received group by method) t),
    'by_category', (select coalesce(jsonb_agg(jsonb_build_object('category', category, 'amount', amount, 'count', cnt) order by amount desc), '[]'::jsonb)
        from (select category, sum(amount) as amount, count(*) as cnt from spent group by category) t),
    'refund_list', (select coalesce(jsonb_agg(jsonb_build_object('date', r.d, 'amount', r.amount, 'reason', r.reason,
        'reference', b.reference) order by r.processed_at desc), '[]'::jsonb)
        from refunded r join public.bookings b on b.id = r.booking_id)
  ) into v_result;
  return v_result;
end $$;

create or replace function public.dashboard_summary(p_from date, p_to date)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_today date := public.resort_today();
  v_fin boolean := public.has_permission('reports.financial');
  v_ops jsonb;
  v_fin_json jsonb;
  v_days integer := (p_to - p_from) + 1;
begin
  perform public.require_permission('dashboard.view');
  if p_to < p_from or p_to - p_from > 1100 then
    raise exception 'INVALID_RANGE: choose a range of up to 3 years' using errcode = 'P0001';
  end if;
  perform public.expire_stale_holds();

  select jsonb_build_object(
    'today', v_today,
    'todays_bookings', (select count(*) from public.bookings where booking_date = v_today
                         and status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')),
    'todays_checked_in', (select count(*) from public.bookings where booking_date = v_today and status in ('checked_in', 'completed')),
    'pending_reservations', (select count(*) from public.bookings where status in ('pending', 'awaiting_payment', 'payment_verification')),
    'confirmed_upcoming', (select count(*) from public.bookings where status = 'confirmed' and booking_date >= v_today),
    'range_bookings', (select count(*) from public.bookings where booking_date between p_from and p_to
                        and status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')),
    'pending_payment_approvals', (select count(*) from public.payments where status = 'pending'),
    'cancellation_requests', (select count(*) from public.bookings where cancellation_requested_at is not null
                               and status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed')),
    'occupancy', (select coalesce(jsonb_agg(jsonb_build_object('pool', p.name, 'booked_days', o.booked, 'days', v_days,
                    'rate', round(o.booked::numeric * 100 / v_days, 1)) order by p.sort_order, p.name), '[]'::jsonb)
                  from public.pools p
                  cross join lateral (select count(distinct d) as booked from public.bookings b
                    cross join lateral generate_series(b.booking_date, greatest(b.booking_date, coalesce(b.end_date - 1, b.booking_date)), interval '1 day') d
                    where b.pool_id = p.id and d::date between p_from and p_to
                      and b.status in ('confirmed', 'checked_in', 'completed')) o
                  where p.is_active and not p.is_archived and p.kind not in ('fishpond', 'parking')),
    'booking_trend', (select coalesce(jsonb_agg(jsonb_build_object('date', d::date,
                        'bookings', (select count(*) from public.bookings b where public.local_date(b.created_at) = d::date),
                        'cancelled', (select count(*) from public.bookings b where b.status in ('cancelled', 'rejected')
                                        and public.local_date(b.cancelled_at) = d::date)) order by d), '[]'::jsonb)
                      from generate_series(greatest(p_from, p_to - 89), p_to, interval '1 day') d),
    'upcoming_checkins', (select coalesce(jsonb_agg(x order by x ->> 'start_at'), '[]'::jsonb) from (
        select jsonb_build_object('id', b.id, 'reference', b.reference, 'customer', c.full_name, 'pool', p.name,
          'period', coalesce(b.schedule_label, bp.name, ''), 'date', b.booking_date, 'start_at', b.start_at, 'guests', b.guests, 'status', b.status) as x
        from public.bookings b join public.customers c on c.id = b.customer_id
        join public.pools p on p.id = b.pool_id left join public.booking_periods bp on bp.id = b.period_id
        where b.status = 'confirmed' and b.booking_date between v_today and v_today + 7
        order by b.start_at limit 8) t),
    'recent_reservations', (select coalesce(jsonb_agg(x order by x ->> 'created_at' desc), '[]'::jsonb) from (
        select jsonb_build_object('id', b.id, 'reference', b.reference, 'customer', c.full_name, 'pool', p.name,
          'date', b.booking_date, 'status', b.status, 'total', b.total_amount, 'created_at', b.created_at) as x
        from public.bookings b join public.customers c on c.id = b.customer_id join public.pools p on p.id = b.pool_id
        order by b.created_at desc limit 8) t),
    'recent_activity', case when public.has_permission('audit.view') then
        (select coalesce(jsonb_agg(jsonb_build_object('summary', a.summary, 'action', a.action, 'at', a.created_at,
           'actor', coalesce(pr.full_name, 'System / customer')) order by a.created_at desc), '[]'::jsonb)
         from (select * from public.audit_logs order by created_at desc limit 8) a
         left join public.profiles pr on pr.id = a.actor_id)
      else '[]'::jsonb end
  ) into v_ops;

  if v_fin then
    select jsonb_build_object(
      'todays_expected_revenue', (select coalesce(sum(total_amount), 0) from public.bookings where booking_date = v_today
                                   and status in ('confirmed', 'checked_in', 'completed')),
      'payments_collected', (select coalesce(sum(amount), 0) from public.payments where status = 'verified'
                              and public.local_date(paid_at) between p_from and p_to),
      'refunds', (select coalesce(sum(amount), 0) from public.refunds where public.local_date(processed_at) between p_from and p_to),
      'expenses', (select coalesce(sum(amount), 0) from public.expenses where status = 'active' and expense_date between p_from and p_to),
      'outstanding_balances', (select coalesce(sum(bb.balance_due), 0) from public.booking_balances bb
                               join public.bookings b on b.id = bb.booking_id where b.status in ('confirmed', 'checked_in', 'completed')),
      'pending_payment_amount', (select coalesce(sum(amount), 0) from public.payments where status = 'pending'),
      'month_revenue', (select coalesce(sum(amount), 0) from public.payments where status = 'verified'
                         and public.local_date(paid_at) between date_trunc('month', v_today)::date and v_today),
      'month_expenses', (select coalesce(sum(amount), 0) from public.expenses where status = 'active'
                          and expense_date between date_trunc('month', v_today)::date and v_today),
      'revenue_series', (select coalesce(jsonb_agg(jsonb_build_object('date', d::date,
          'received', (select coalesce(sum(amount), 0) from public.payments where status = 'verified' and public.local_date(paid_at) = d::date),
          'expenses', (select coalesce(sum(amount), 0) from public.expenses where status = 'active' and expense_date = d::date)) order by d), '[]'::jsonb)
        from generate_series(greatest(p_from, p_to - 89), p_to, interval '1 day') d),
      'payment_breakdown', (select coalesce(jsonb_agg(jsonb_build_object('method', method, 'amount', amount) order by amount desc), '[]'::jsonb)
        from (select method, sum(amount) as amount from public.payments where status = 'verified'
              and public.local_date(paid_at) between p_from and p_to group by method) t)
    ) into v_fin_json;
    v_fin_json := v_fin_json || jsonb_build_object('net_cash_position',
      (v_fin_json ->> 'payments_collected')::numeric - (v_fin_json ->> 'refunds')::numeric - (v_fin_json ->> 'expenses')::numeric);
  end if;

  return jsonb_build_object('ops', v_ops, 'financial', v_fin_json, 'from', p_from, 'to', p_to);
end $$;

-- Live facility status for the overview page.
create or replace function public.facility_snapshot(p_date date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_day date := coalesce(p_date, public.resort_today());
begin
  perform public.require_permission('dashboard.view');
  perform public.expire_stale_holds();
  return jsonb_build_object(
    'date', v_day,
    'totals', (select jsonb_build_object(
        'all', count(*),
        'pending', count(*) filter (where status in ('pending', 'awaiting_payment', 'payment_verification')),
        'confirmed', count(*) filter (where status in ('confirmed', 'checked_in', 'completed')),
        'cancelled', count(*) filter (where status::text in ('cancelled', 'rejected', 'expired', 'no_show'))) from public.bookings),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('facility', p.name, 'name', s.name, 'capacity', s.capacity,
        'booked', s.capacity - s.remaining, 'status', s.status) order by p.sort_order, s.start_at), '[]'::jsonb)
      from public.pools p cross join lateral public._sessions(p, v_day, true) s
      where p.kind = 'public_pool' and p.is_active and not p.is_archived),
    'exclusive', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'facility', p.name, 'kind', p.kind,
        'bookings', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'reference', b.reference, 'status', b.status,
            'start_at', b.start_at, 'end_at', b.end_at, 'guest', coalesce(b.contact_name, ''), 'label', coalesce(b.schedule_label, '')) order by b.start_at), '[]'::jsonb)
          from public.bookings b where b.pool_id = p.id
            and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in')
            and v_day between b.booking_date and greatest(b.booking_date, coalesce(b.end_date, b.booking_date))),
        'blocked', public._is_blocked(p.id, (v_day + time '08:00') at time zone public.resort_timezone(), (v_day + time '22:00') at time zone public.resort_timezone()))
        order by p.sort_order), '[]'::jsonb)
      from public.pools p where p.kind in ('private_pool', 'room', 'event_area') and p.is_active and not p.is_archived),
    'upcoming_events', (select coalesce(jsonb_agg(x order by x ->> 'start_at'), '[]'::jsonb) from (
        select jsonb_build_object('id', b.id, 'reference', b.reference, 'event_type', coalesce(b.event_type, 'Event'), 'guest', coalesce(b.contact_name, ''),
          'guests', b.guests, 'start_at', b.start_at, 'end_at', b.end_at, 'status', b.status) as x
        from public.bookings b join public.pools p on p.id = b.pool_id
        where p.kind = 'event_area' and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed') and b.booking_date >= v_day
        order by b.start_at limit 6) t));
end $$;

-- ---------------------------------------------------------------------
-- Payments reported by a gateway webhook. Server only: the route checks the
-- signature first. A repeated event id is ignored.
-- ---------------------------------------------------------------------
create or replace function public.record_gateway_payment(
  p_provider text, p_event_id text, p_event_type text, p_payload jsonb,
  p_reference text, p_amount numeric, p_method public.payment_method, p_external_reference text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_payment uuid;
  v_ref text;
  v_before public.booking_status;
begin
  insert into public.payment_events (provider, event_id, event_type, payload)
  values (p_provider, p_event_id, p_event_type, coalesce(p_payload, '{}'::jsonb))
  on conflict (provider, event_id) do nothing;
  if not found then
    return jsonb_build_object('result', 'duplicate');
  end if;
  select * into v_booking from public.bookings where reference = p_reference for update;
  v_before := v_booking.status;
  -- Money that can't be matched is never dropped silently: staff are told to look at the gateway.
  if v_booking.id is null or p_amount is null or p_amount <= 0
     or v_booking.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')
     or p_amount > v_booking.total_amount - public.booking_net_paid(v_booking.id) then
    perform public.notify_staff('payment.unmatched', 'Online payment needs review',
      initcap(p_provider) || ' payment ' || coalesce(p_external_reference, p_event_id) || ' could not be applied to ' || coalesce(p_reference, 'a booking'),
      case when v_booking.id is null then '/admin/payments' else '/admin/bookings/' || v_booking.id end, v_booking.id, 'payments.view');
    return jsonb_build_object('result', 'review');
  end if;
  v_ref := 'PAY-' || public.random_code(8);
  insert into public.payments (reference, booking_id, amount, method, kind, status, external_reference, notes, submitted_by_customer, verified_at)
  values (v_ref, v_booking.id, p_amount, p_method, 'partial', 'verified', left(p_external_reference, 80), 'Paid online through ' || p_provider, true, now())
  returning id into v_payment;
  perform public._issue_receipt(v_payment);
  perform public._reconcile_booking_after_payment(v_booking.id);
  perform public.log_audit('payment.recorded', 'payments', v_payment::text, 'Online payment ' || v_ref || ' for ' || v_booking.reference,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'provider', p_provider, 'event', p_event_id));
  perform public.notify_staff('payment.verified', 'Online payment received: ' || v_booking.reference,
    'PHP ' || to_char(p_amount, 'FM999,999,990.00'), '/admin/bookings/' || v_booking.id, v_booking.id, 'bookings.view');
  return jsonb_build_object('result', 'recorded', 'booking_id', v_booking.id,
    'confirmed', v_before <> 'confirmed' and (select status from public.bookings where id = v_booking.id) = 'confirmed');
end $$;

-- ---------------------------------------------------------------------
-- Function privileges: everything new is private, then granted on purpose
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      '_day_window', '_is_blocked', '_is_taken', '_guests_booked', '_unit_rate', '_item', '_resolve_reservation', '_assert_slot_free',
      '_require_visible_facility', '_start_slots', '_sessions', '_next_reference', '_clean_selection', '_guest_booking_id', '_set_booking_status',
      'access_code_for', '_token_for', 'audit_operating_hours', 'booking_transition_allowed', 'claim_reminders', 'create_reservation', 'update_reservation', 'quote_reservation',
      'get_facility_calendar', 'get_day_options', 'get_guest_booking', 'guest_request_cancellation', 'reissue_guest_access',
      'lookup_checkin', 'change_booking_status', 'facility_snapshot', 'record_gateway_payment')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
  end loop;
end $$;

grant execute on function
  public.get_facility_calendar(uuid, date, date, boolean),
  public.get_day_options(uuid, date, integer, boolean, uuid),
  public.quote_reservation(uuid, jsonb, boolean, uuid),
  public.create_reservation(uuid, jsonb, jsonb, jsonb, public.payment_method, uuid, public.booking_source),
  public.get_guest_booking(text, text, text, text),
  public.guest_request_cancellation(text, text, text, text, text)
to anon, authenticated;

grant execute on function
  public.update_reservation(uuid, uuid, jsonb, jsonb, numeric, text),
  public.reissue_guest_access(uuid),
  public.change_booking_status(uuid, public.booking_status, text),
  public.lookup_checkin(text, text),
  public.facility_snapshot(date)
to authenticated;
