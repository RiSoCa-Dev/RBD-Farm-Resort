-- =====================================================================
-- RBD Farms Resort - 0005 Reporting & dashboard aggregates
-- Definitions (all money in PHP, from transaction records only):
--   booking sales      = total of confirmed / checked-in / completed bookings by service date
--   payments received  = verified payments by payment date (cash basis)
--   refunds            = refunds by processed date
--   expenses paid      = active (non-voided) expenses by expense date
--   net cash movement  = payments received - refunds - expenses paid
--   receivables        = balance due on confirmed / checked-in / completed bookings
-- Pending reservations and unverified payments are never counted as revenue.
-- =====================================================================

create or replace function public.local_date(p_ts timestamptz)
returns date language sql stable security definer set search_path = public as $$
  select (p_ts at time zone public.resort_timezone())::date
$$;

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
        from public.pools p where not p.is_archived or exists (select 1 from sold s where s.pool_id = p.id)) t),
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
                  cross join lateral (select count(distinct b.booking_date) as booked from public.bookings b
                    where b.pool_id = p.id and b.booking_date between p_from and p_to
                      and b.status in ('confirmed', 'checked_in', 'completed')) o
                  where p.is_active and not p.is_archived),
    'booking_trend', (select coalesce(jsonb_agg(jsonb_build_object('date', d::date,
                        'bookings', (select count(*) from public.bookings b where public.local_date(b.created_at) = d::date),
                        'cancelled', (select count(*) from public.bookings b where b.status in ('cancelled', 'rejected')
                                        and public.local_date(b.cancelled_at) = d::date)) order by d), '[]'::jsonb)
                      from generate_series(greatest(p_from, p_to - 89), p_to, interval '1 day') d),
    'upcoming_checkins', (select coalesce(jsonb_agg(x order by x ->> 'start_at'), '[]'::jsonb) from (
        select jsonb_build_object('id', b.id, 'reference', b.reference, 'customer', c.full_name, 'pool', p.name,
          'period', bp.name, 'date', b.booking_date, 'start_at', b.start_at, 'guests', b.guests, 'status', b.status) as x
        from public.bookings b join public.customers c on c.id = b.customer_id
        join public.pools p on p.id = b.pool_id join public.booking_periods bp on bp.id = b.period_id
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
