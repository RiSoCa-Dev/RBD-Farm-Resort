-- =====================================================================
-- RBD Farms Resort - 0004 Booking engine, payments workflow, staff RPCs
-- All business rules are enforced here, server-side, inside transactions.
-- Errors are raised as 'CODE: message' so the app can map them.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Utility functions
-- ---------------------------------------------------------------------
create or replace function public.random_code(p_len integer)
returns text language plpgsql volatile set search_path = public, extensions as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 32 chars: unbiased, no 0/O/1/I
  v_bytes bytea := extensions.gen_random_bytes(p_len);
  v_out text := '';
begin
  for i in 0 .. p_len - 1 loop
    v_out := v_out || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
  end loop;
  return v_out;
end $$;

create or replace function public.sha256_hex(p_value text)
returns text language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(p_value, 'sha256'), 'hex')
$$;

create or replace function public.actor_label()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(
    (select nullif(full_name, '') from public.profiles where id = auth.uid()),
    (select email from public.profiles where id = auth.uid()),
    case when auth.uid() is null then 'customer' else 'user' end)
$$;

create or replace function public.period_bounds(p_date date, p_period_id uuid, out start_at timestamptz, out end_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text := public.resort_timezone();
  v_start time; v_end time;
begin
  select bp.start_time, bp.end_time into v_start, v_end from public.booking_periods bp where bp.id = p_period_id;
  if not found then
    raise exception 'INVALID_PERIOD: booking period not found' using errcode = 'P0001';
  end if;
  start_at := (p_date + v_start) at time zone v_tz;
  end_at := case when v_end <= v_start then ((p_date + 1) + v_end) at time zone v_tz
                 else (p_date + v_end) at time zone v_tz end;
end $$;

-- Money received and still held for a booking: verified payments minus refunds.
create or replace function public.booking_net_paid(p_booking_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(amount) from public.payments where booking_id = p_booking_id and status = 'verified'), 0)
       - coalesce((select sum(amount) from public.refunds where booking_id = p_booking_id), 0)
$$;

create or replace function public.booking_pending_paid(p_booking_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0) from public.payments where booking_id = p_booking_id and status = 'pending'
$$;

-- Balance view (security_invoker: callers only see rows RLS allows them to see).
create view public.booking_balances with (security_invoker = true) as
select
  b.id as booking_id,
  b.total_amount,
  b.reservation_fee,
  coalesce(p.verified, 0)::numeric(12, 2) as verified_paid,
  coalesce(r.refunded, 0)::numeric(12, 2) as refunded,
  (coalesce(p.verified, 0) - coalesce(r.refunded, 0))::numeric(12, 2) as net_paid,
  coalesce(p.pending, 0)::numeric(12, 2) as pending_amount,
  greatest(b.total_amount - (coalesce(p.verified, 0) - coalesce(r.refunded, 0)), 0)::numeric(12, 2) as balance_due,
  case
    when coalesce(p.verified, 0) - coalesce(r.refunded, 0) >= b.total_amount and b.total_amount > 0 then 'paid'
    when coalesce(p.verified, 0) - coalesce(r.refunded, 0) > 0 then 'partial'
    when coalesce(p.pending, 0) > 0 then 'under_review'
    else 'unpaid'
  end as payment_state
from public.bookings b
left join lateral (
  select sum(amount) filter (where status = 'verified') as verified,
         sum(amount) filter (where status = 'pending') as pending
  from public.payments where booking_id = b.id
) p on true
left join lateral (select sum(amount) as refunded from public.refunds where booking_id = b.id) r on true;

-- ---------------------------------------------------------------------
-- Status lifecycle
-- ---------------------------------------------------------------------
create or replace function public.booking_transition_allowed(p_from public.booking_status, p_to public.booking_status)
returns boolean language sql immutable as $$
  select case p_from
    when 'pending' then p_to in ('awaiting_payment', 'payment_verification', 'confirmed', 'cancelled', 'rejected')
    when 'awaiting_payment' then p_to in ('payment_verification', 'confirmed', 'cancelled', 'rejected')
    when 'payment_verification' then p_to in ('awaiting_payment', 'confirmed', 'cancelled', 'rejected')
    when 'confirmed' then p_to in ('checked_in', 'cancelled', 'no_show')
    when 'checked_in' then p_to in ('completed')
    else false
  end
$$;

-- Internal: apply a status change and record history. No permission check.
create or replace function public._set_booking_status(
  p_booking_id uuid, p_to public.booking_status, p_reason text, p_label text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_from public.booking_status;
begin
  select status into v_from from public.bookings where id = p_booking_id for update;
  if v_from = p_to then
    return;
  end if;
  if not public.booking_transition_allowed(v_from, p_to) then
    raise exception 'INVALID_TRANSITION: cannot move a booking from % to %', v_from, p_to using errcode = 'P0001';
  end if;
  update public.bookings set
    status = p_to,
    confirmed_at = case when p_to = 'confirmed' then now() else confirmed_at end,
    checked_in_at = case when p_to = 'checked_in' then now() else checked_in_at end,
    completed_at = case when p_to = 'completed' then now() else completed_at end,
    cancelled_at = case when p_to in ('cancelled', 'rejected') then now() else cancelled_at end,
    cancellation_reason = case when p_to in ('cancelled', 'rejected', 'no_show') then p_reason else cancellation_reason end,
    hold_expires_at = case when p_to in ('payment_verification', 'confirmed', 'checked_in', 'completed') then null else hold_expires_at end
  where id = p_booking_id;
  insert into public.booking_status_history (booking_id, from_status, to_status, reason, changed_by, changed_by_label)
  values (p_booking_id, v_from, p_to, p_reason,
          (select id from public.profiles where id = auth.uid()), coalesce(p_label, public.actor_label()));
end $$;

-- Release holds that were never paid. Safe to call from anywhere.
create or replace function public.expire_stale_holds()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    select b.id from public.bookings b
    where b.status in ('pending', 'awaiting_payment')
      and b.hold_expires_at is not null and b.hold_expires_at < now()
      and not exists (select 1 from public.payments p where p.booking_id = b.id and p.status in ('pending', 'verified'))
    for update skip locked
  loop
    perform public._set_booking_status(r.id, 'cancelled', 'Reservation hold expired without payment', 'system');
    perform public.log_audit('booking.expired', 'bookings', r.id::text, 'Reservation hold expired', '{}'::jsonb);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- Availability (public-safe: never returns customer information)
-- ---------------------------------------------------------------------
create or replace function public.get_public_availability(p_from date, p_to date, p_pool_id uuid default null)
returns table (pool_id uuid, booking_date date, period_id uuid, status text)
language plpgsql security definer set search_path = public as $$
declare
  v_mode text := coalesce(public.setting('booking.mode') #>> '{}', 'whole_day');
  v_notice numeric := public.setting_numeric('booking.min_notice_hours', 2);
begin
  if p_to < p_from or p_to - p_from > 62 then
    raise exception 'INVALID_RANGE: date range must be 0-62 days' using errcode = 'P0001';
  end if;
  perform public.expire_stale_holds();
  return query
  with slots as (
    select p.id as pool_id, d::date as booking_date, bp.id as period_id, pb.start_at, pb.end_at
    from public.pools p
    cross join generate_series(p_from, p_to, interval '1 day') d
    join public.booking_periods bp on bp.is_active
      and (v_mode = 'both' or (v_mode = 'whole_day' and bp.kind = 'whole_day') or (v_mode = 'time_slot' and bp.kind = 'slot'))
    cross join lateral public.period_bounds(d::date, bp.id) pb
    where p.is_active and p.is_published and not p.is_archived
      and (p_pool_id is null or p.id = p_pool_id)
  )
  select s.pool_id, s.booking_date, s.period_id,
    case
      when s.start_at <= now() + make_interval(hours => v_notice::integer) then 'past'
      when exists (select 1 from public.maintenance_schedules m
                   where m.pool_id = s.pool_id and m.status = 'scheduled'
                     and tstzrange(m.starts_at, m.ends_at, '[)') && tstzrange(s.start_at, s.end_at, '[)')) then 'maintenance'
      when exists (select 1 from public.bookings b
                   where b.pool_id = s.pool_id
                     and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')
                     and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(s.start_at, s.end_at, '[)')) then 'booked'
      else 'available'
    end
  from slots s
  order by s.booking_date, s.pool_id, s.period_id;
end $$;

-- ---------------------------------------------------------------------
-- Booking creation (atomic). Used by public website and staff.
-- ---------------------------------------------------------------------
create or replace function public.create_booking(
  p_pool_id uuid,
  p_booking_date date,
  p_period_id uuid,
  p_guests integer,
  p_full_name text,
  p_mobile text,
  p_email text,
  p_special_requests text default '',
  p_payment_method public.payment_method default 'gcash',
  p_idempotency_key uuid default null,
  p_source public.booking_source default 'online',
  p_internal_notes text default ''
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_is_staff_flow boolean := p_source <> 'online';
  v_pool public.pools%rowtype;
  v_period public.booking_periods%rowtype;
  v_mode text := coalesce(public.setting('booking.mode') #>> '{}', 'whole_day');
  v_methods jsonb := coalesce(public.setting('booking.payment_methods'), '["gcash","cash"]'::jsonb);
  v_fee_setting numeric := public.setting_numeric('booking.reservation_fee', 0);
  v_hold_hours numeric := public.setting_numeric('booking.hold_hours', 24);
  v_notice numeric := public.setting_numeric('booking.min_notice_hours', 2);
  v_max_days numeric := public.setting_numeric('booking.max_advance_days', 180);
  v_start timestamptz; v_end timestamptz;
  v_price numeric; v_fee numeric;
  v_customer_id uuid;
  v_name text := btrim(regexp_replace(coalesce(p_full_name, ''), '\s+', ' ', 'g'));
  v_mobile text := regexp_replace(coalesce(p_mobile, ''), '[\s\-()]', '', 'g');
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_reference text;
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
  v_booking_id uuid;
  v_status public.booking_status;
  v_existing record;
begin
  if v_is_staff_flow then
    perform public.require_permission('bookings.manage');
  end if;

  -- Idempotency: a retried submission returns the original booking.
  if p_idempotency_key is not null then
    select id, reference, status, total_amount, reservation_fee, hold_expires_at into v_existing
    from public.bookings where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object('id', v_existing.id, 'reference', v_existing.reference, 'status', v_existing.status,
        'total_amount', v_existing.total_amount, 'reservation_fee', v_existing.reservation_fee,
        'hold_expires_at', v_existing.hold_expires_at, 'access_token', null, 'duplicate', true);
    end if;
  end if;

  -- Input validation
  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'INVALID_INPUT: full name must be 2-120 characters' using errcode = 'P0001';
  end if;
  if v_mobile !~ '^\+?[0-9]{10,13}$' then
    raise exception 'INVALID_INPUT: mobile number is invalid' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 160 then
    raise exception 'INVALID_INPUT: email address is invalid' using errcode = 'P0001';
  end if;
  if char_length(coalesce(p_special_requests, '')) > 1000 then
    raise exception 'INVALID_INPUT: special requests are too long' using errcode = 'P0001';
  end if;

  perform public.expire_stale_holds();

  -- Serialize bookings per pool (the exclusion constraint is the final guard).
  select * into v_pool from public.pools where id = p_pool_id for update;
  if not found or not v_pool.is_active or v_pool.is_archived or (not v_is_staff_flow and not v_pool.is_published) then
    raise exception 'POOL_UNAVAILABLE: this pool is not open for booking' using errcode = 'P0001';
  end if;

  select * into v_period from public.booking_periods where id = p_period_id;
  if not found or not v_period.is_active then
    raise exception 'INVALID_PERIOD: booking period is not available' using errcode = 'P0001';
  end if;
  if not v_is_staff_flow and not (v_mode = 'both' or (v_mode = 'whole_day' and v_period.kind = 'whole_day')
                                  or (v_mode = 'time_slot' and v_period.kind = 'slot')) then
    raise exception 'INVALID_PERIOD: booking period is not offered online' using errcode = 'P0001';
  end if;

  if p_guests is null or p_guests < 1 or p_guests > v_pool.capacity_max then
    raise exception 'CAPACITY_EXCEEDED: % allows at most % guests', v_pool.name, v_pool.capacity_max using errcode = 'P0001';
  end if;

  select pb.start_at, pb.end_at into v_start, v_end from public.period_bounds(p_booking_date, p_period_id) pb;

  if p_booking_date < public.resort_today() then
    raise exception 'DATE_NOT_ALLOWED: the selected date has passed' using errcode = 'P0001';
  end if;
  if not v_is_staff_flow then
    if v_start <= now() + make_interval(hours => v_notice::integer) then
      raise exception 'DATE_NOT_ALLOWED: bookings must be made at least % hours in advance', v_notice using errcode = 'P0001';
    end if;
    if p_booking_date > public.resort_today() + v_max_days::integer then
      raise exception 'DATE_NOT_ALLOWED: bookings open % days in advance', v_max_days using errcode = 'P0001';
    end if;
    if not (v_methods ? p_payment_method::text) then
      raise exception 'INVALID_INPUT: payment method is not accepted' using errcode = 'P0001';
    end if;
  elsif v_end <= now() then
    raise exception 'DATE_NOT_ALLOWED: the selected period has already ended' using errcode = 'P0001';
  end if;

  if exists (select 1 from public.maintenance_schedules m
             where m.pool_id = p_pool_id and m.status = 'scheduled'
               and tstzrange(m.starts_at, m.ends_at, '[)') && tstzrange(v_start, v_end, '[)')) then
    raise exception 'POOL_UNAVAILABLE: the pool is closed for maintenance on this date' using errcode = 'P0001';
  end if;

  v_price := public.quote_price(p_pool_id, p_booking_date, p_period_id);
  v_fee := least(v_fee_setting, v_price);

  -- Find or create the customer. Existing records are never overwritten by public input.
  select id into v_customer_id from public.customers where lower(email) = v_email and mobile = v_mobile;
  if v_customer_id is null then
    insert into public.customers (full_name, mobile, email, user_id)
    values (v_name, v_mobile, v_email,
            case when auth.uid() is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_email then auth.uid() end)
    returning id into v_customer_id;
  elsif auth.uid() is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_email then
    update public.customers set user_id = auth.uid() where id = v_customer_id and user_id is null;
  end if;

  v_status := case when v_is_staff_flow or v_fee = 0 then 'pending' else 'awaiting_payment' end;

  for i in 1 .. 5 loop
    v_reference := 'RBD-' || public.random_code(8);
    begin
      insert into public.bookings (
        reference, customer_id, pool_id, period_id, booking_date, start_at, end_at, guests, status,
        subtotal, discount, total_amount, reservation_fee, preferred_payment_method, special_requests,
        internal_notes, source, hold_expires_at, access_token_hash, idempotency_key, created_by)
      values (
        v_reference, v_customer_id, p_pool_id, p_period_id, p_booking_date, v_start, v_end, p_guests, v_status,
        v_price, 0, v_price, v_fee, p_payment_method, coalesce(btrim(p_special_requests), ''),
        case when v_is_staff_flow then coalesce(p_internal_notes, '') else '' end, p_source,
        case when v_is_staff_flow then null else now() + make_interval(hours => v_hold_hours::integer) end,
        public.sha256_hex(v_token), p_idempotency_key,
        (select id from public.profiles where id = auth.uid()))
      returning id into v_booking_id;
      exit;
    exception
      when exclusion_violation then
        raise exception 'SLOT_TAKEN: this pool is already reserved for the selected date and period' using errcode = 'P0001';
      when unique_violation then
        if p_idempotency_key is not null and exists (select 1 from public.bookings where idempotency_key = p_idempotency_key) then
          raise exception 'DUPLICATE_REQUEST: this booking was already submitted' using errcode = 'P0001';
        end if;
        if i = 5 then raise; end if;
    end;
  end loop;

  insert into public.booking_items (booking_id, description, quantity, unit_price, amount)
  values (v_booking_id, v_pool.name || ' - ' || v_period.name, 1, v_price, v_price);

  insert into public.booking_status_history (booking_id, from_status, to_status, reason, changed_by, changed_by_label)
  values (v_booking_id, null, v_status,
          case when v_is_staff_flow then 'Created by staff (' || p_source || ')' else 'Submitted online' end,
          (select id from public.profiles where id = auth.uid()), public.actor_label());

  perform public.log_audit('booking.created', 'bookings', v_booking_id::text,
    'Booking ' || v_reference || ' created', jsonb_build_object('source', p_source, 'pool', v_pool.name,
      'date', p_booking_date, 'period', v_period.name, 'total', v_price));
  perform public.notify_staff('booking.created', 'New reservation ' || v_reference,
    v_name || ' booked ' || v_pool.name || ' on ' || to_char(p_booking_date, 'Mon DD, YYYY') || ' (' || v_period.name || ')',
    '/admin/bookings/' || v_booking_id, v_booking_id, 'bookings.view');

  return jsonb_build_object('id', v_booking_id, 'reference', v_reference, 'status', v_status,
    'total_amount', v_price, 'reservation_fee', v_fee,
    'hold_expires_at', case when v_is_staff_flow then null else now() + make_interval(hours => v_hold_hours::integer) end,
    'access_token', v_token, 'duplicate', false);
end $$;

-- ---------------------------------------------------------------------
-- Guest access (reference + email, or reference + private token)
-- ---------------------------------------------------------------------
create or replace function public._guest_booking_id(p_reference text, p_email text, p_token text)
returns uuid language sql stable security definer set search_path = public as $$
  select b.id from public.bookings b
  join public.customers c on c.id = b.customer_id
  where b.reference = upper(btrim(p_reference))
    and (
      (p_token is not null and char_length(p_token) = 48 and b.access_token_hash = public.sha256_hex(p_token))
      or (p_email is not null and lower(c.email) = lower(btrim(p_email)))
    )
$$;

create or replace function public.get_guest_booking(p_reference text, p_email text default null, p_token text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := public._guest_booking_id(p_reference, p_email, p_token);
  v_result jsonb;
begin
  if v_id is null then
    raise exception 'NOT_FOUND: no booking matches those details' using errcode = 'P0001';
  end if;
  perform public.expire_stale_holds();
  select jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status,
    'booking_date', b.booking_date, 'start_at', b.start_at, 'end_at', b.end_at, 'guests', b.guests,
    'pool', jsonb_build_object('name', p.name, 'slug', p.slug, 'image', p.main_image_url),
    'period', bp.name, 'total_amount', b.total_amount, 'reservation_fee', b.reservation_fee,
    'net_paid', bb.net_paid, 'pending_amount', bb.pending_amount, 'balance_due', bb.balance_due,
    'payment_state', bb.payment_state, 'hold_expires_at', b.hold_expires_at,
    'preferred_payment_method', b.preferred_payment_method, 'special_requests', b.special_requests,
    'customer_name', c.full_name, 'customer_email', c.email, 'customer_mobile', c.mobile,
    'cancellation_requested_at', b.cancellation_requested_at, 'cancellation_reason', b.cancellation_reason,
    'created_at', b.created_at,
    'payments', coalesce((select jsonb_agg(jsonb_build_object(
        'reference', pm.reference, 'amount', pm.amount, 'method', pm.method, 'kind', pm.kind,
        'status', pm.status, 'paid_at', pm.paid_at, 'review_note', case when pm.status = 'rejected' then pm.review_note end,
        'receipt_number', rc.receipt_number) order by pm.created_at)
      from public.payments pm left join public.receipts rc on rc.payment_id = pm.id where pm.booking_id = b.id), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(jsonb_build_object('amount', rf.amount, 'processed_at', rf.processed_at) order by rf.processed_at)
      from public.refunds rf where rf.booking_id = b.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('status', h.to_status, 'at', h.created_at) order by h.created_at)
      from public.booking_status_history h where h.booking_id = b.id), '[]'::jsonb)
  ) into v_result
  from public.bookings b
  join public.pools p on p.id = b.pool_id
  join public.booking_periods bp on bp.id = b.period_id
  join public.customers c on c.id = b.customer_id
  join public.booking_balances bb on bb.booking_id = b.id
  where b.id = v_id;
  return v_result;
end $$;

create or replace function public.guest_request_cancellation(
  p_reference text, p_email text, p_token text, p_reason text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := public._guest_booking_id(p_reference, p_email, p_token);
  v_booking public.bookings%rowtype;
  v_allowed boolean := coalesce((public.setting('booking.allow_customer_cancellation') #>> '{}')::boolean, true);
  v_cutoff numeric := public.setting_numeric('booking.cancellation_cutoff_hours', 48);
  v_reason text := left(btrim(coalesce(p_reason, '')), 1000);
begin
  if v_id is null then
    raise exception 'NOT_FOUND: no booking matches those details' using errcode = 'P0001';
  end if;
  if not v_allowed then
    raise exception 'NOT_ALLOWED: online cancellation is disabled; please contact the resort' using errcode = 'P0001';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'INVALID_INPUT: please tell us why you are cancelling' using errcode = 'P0001';
  end if;
  select * into v_booking from public.bookings where id = v_id for update;
  if v_booking.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed') then
    raise exception 'NOT_ALLOWED: this booking can no longer be cancelled online' using errcode = 'P0001';
  end if;
  if v_booking.start_at < now() + make_interval(hours => v_cutoff::integer) then
    raise exception 'NOT_ALLOWED: cancellations must be requested at least % hours before the booking', v_cutoff using errcode = 'P0001';
  end if;

  -- Unpaid holds are released immediately; anything with money attached goes to staff.
  if v_booking.status in ('pending', 'awaiting_payment')
     and not exists (select 1 from public.payments where booking_id = v_id and status in ('pending', 'verified')) then
    perform public._set_booking_status(v_id, 'cancelled', 'Cancelled by customer: ' || v_reason, 'customer');
    perform public.log_audit('booking.cancelled_by_customer', 'bookings', v_id::text, 'Customer cancelled ' || v_booking.reference, '{}'::jsonb);
    perform public.notify_staff('booking.cancelled', 'Booking ' || v_booking.reference || ' cancelled by customer', v_reason,
      '/admin/bookings/' || v_id, v_id, 'bookings.view');
    return jsonb_build_object('result', 'cancelled');
  end if;

  update public.bookings set cancellation_requested_at = now(), cancellation_request_reason = v_reason where id = v_id;
  perform public.log_audit('booking.cancellation_requested', 'bookings', v_id::text, 'Customer requested cancellation of ' || v_booking.reference, '{}'::jsonb);
  perform public.notify_staff('booking.cancellation_requested', 'Cancellation requested: ' || v_booking.reference, v_reason,
    '/admin/bookings/' || v_id, v_id, 'bookings.approve');
  return jsonb_build_object('result', 'requested');
end $$;

-- ---------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------
create or replace function public._issue_receipt(p_payment_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_number text;
begin
  select receipt_number into v_number from public.receipts where payment_id = p_payment_id;
  if v_number is not null then return v_number; end if;
  v_number := 'OR-' || to_char(now() at time zone public.resort_timezone(), 'YYYY') || '-'
              || lpad(nextval('public.receipt_number_seq')::text, 6, '0');
  insert into public.receipts (receipt_number, payment_id, issued_by)
  values (v_number, p_payment_id, (select id from public.profiles where id = auth.uid()));
  return v_number;
end $$;

-- Re-evaluate a booking's status after money moved.
create or replace function public._reconcile_booking_after_payment(p_booking_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_net numeric := public.booking_net_paid(p_booking_id);
  v_pending numeric := public.booking_pending_paid(p_booking_id);
  v_auto boolean := coalesce((public.setting('booking.auto_confirm_on_payment') #>> '{}')::boolean, true);
  v_hold numeric := public.setting_numeric('booking.hold_hours', 24);
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.status not in ('pending', 'awaiting_payment', 'payment_verification') then
    return;
  end if;
  if v_net >= v_booking.reservation_fee and v_net > 0 and v_auto and v_pending = 0 then
    perform public._set_booking_status(p_booking_id, 'confirmed', 'Reservation fee verified', null);
  elsif v_pending > 0 then
    perform public._set_booking_status(p_booking_id, 'payment_verification', 'Payment submitted for verification', null);
  elsif v_booking.status = 'payment_verification' then
    perform public._set_booking_status(p_booking_id, 'awaiting_payment', 'Awaiting a valid payment', null);
    update public.bookings set hold_expires_at = now() + make_interval(hours => v_hold::integer) where id = p_booking_id;
  end if;
end $$;

-- Customer-submitted payment (called only by the server after it has stored
-- and validated the proof file). Never grants a verified status.
create or replace function public.submit_customer_payment(
  p_booking_id uuid, p_amount numeric, p_method public.payment_method, p_kind public.payment_kind,
  p_external_reference text, p_proof_path text, p_mime text, p_size integer, p_sha256 text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_balance numeric;
  v_payment_id uuid;
  v_ref text;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if v_booking.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in') then
    raise exception 'NOT_ALLOWED: payments cannot be submitted for a % booking', v_booking.status using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'INVALID_INPUT: amount must be a positive peso amount' using errcode = 'P0001';
  end if;
  v_balance := v_booking.total_amount - public.booking_net_paid(p_booking_id) - public.booking_pending_paid(p_booking_id);
  if p_amount > v_balance then
    raise exception 'OVERPAYMENT: amount exceeds the remaining balance of %', v_balance using errcode = 'P0001';
  end if;
  if p_method <> 'cash' and (p_proof_path is null or char_length(coalesce(p_external_reference, '')) < 4) then
    raise exception 'INVALID_INPUT: proof of payment and transaction reference are required' using errcode = 'P0001';
  end if;
  if p_method = 'cash' then
    raise exception 'INVALID_INPUT: cash payments are recorded by the resort cashier' using errcode = 'P0001';
  end if;

  v_ref := 'PAY-' || public.random_code(8);
  insert into public.payments (reference, booking_id, amount, method, kind, status, external_reference, submitted_by_customer)
  values (v_ref, p_booking_id, p_amount, p_method, p_kind, 'pending', left(btrim(p_external_reference), 80), true)
  returning id into v_payment_id;

  insert into public.payment_proofs (payment_id, storage_path, mime_type, size_bytes, sha256)
  values (v_payment_id, p_proof_path, p_mime, p_size, p_sha256);

  perform public._reconcile_booking_after_payment(p_booking_id);
  perform public.log_audit('payment.submitted', 'payments', v_payment_id::text,
    'Customer submitted ' || v_ref || ' for ' || v_booking.reference, jsonb_build_object('amount', p_amount, 'method', p_method));
  perform public.notify_staff('payment.submitted', 'Payment proof submitted: ' || v_booking.reference,
    'PHP ' || to_char(p_amount, 'FM999,999,990.00') || ' via ' || p_method || ' awaiting verification',
    '/admin/payments?status=pending', p_booking_id, 'payments.verify');
  return jsonb_build_object('payment_id', v_payment_id, 'reference', v_ref);
end $$;

-- Staff-recorded payment (cash at the counter, GCash confirmed by phone, etc.)
create or replace function public.record_payment(
  p_booking_id uuid, p_amount numeric, p_method public.payment_method, p_kind public.payment_kind,
  p_external_reference text default null, p_notes text default ''
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_balance numeric;
  v_payment_id uuid;
  v_ref text;
  v_receipt text;
  v_can_verify boolean := public.has_permission('payments.verify');
begin
  perform public.require_permission('payments.record');
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if v_booking.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed') then
    raise exception 'NOT_ALLOWED: payments cannot be recorded for a % booking', v_booking.status using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'INVALID_INPUT: amount must be a positive peso amount' using errcode = 'P0001';
  end if;
  v_balance := v_booking.total_amount - public.booking_net_paid(p_booking_id) - public.booking_pending_paid(p_booking_id);
  if p_amount > v_balance then
    raise exception 'OVERPAYMENT: amount exceeds the remaining balance of %', v_balance using errcode = 'P0001';
  end if;

  v_ref := 'PAY-' || public.random_code(8);
  insert into public.payments (reference, booking_id, amount, method, kind, status, external_reference, notes,
                               recorded_by, verified_by, verified_at)
  values (v_ref, p_booking_id, p_amount, p_method, p_kind,
          case when v_can_verify then 'verified'::public.payment_status else 'pending'::public.payment_status end,
          nullif(left(btrim(coalesce(p_external_reference, '')), 80), ''), left(coalesce(p_notes, ''), 1000),
          auth.uid(), case when v_can_verify then auth.uid() end, case when v_can_verify then now() end)
  returning id into v_payment_id;

  if v_can_verify then
    v_receipt := public._issue_receipt(v_payment_id);
  end if;
  perform public._reconcile_booking_after_payment(p_booking_id);
  perform public.log_audit('payment.recorded', 'payments', v_payment_id::text,
    'Recorded ' || v_ref || ' for ' || v_booking.reference,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'kind', p_kind, 'verified', v_can_verify));
  return jsonb_build_object('payment_id', v_payment_id, 'reference', v_ref, 'receipt_number', v_receipt,
                            'status', case when v_can_verify then 'verified' else 'pending' end);
end $$;

create or replace function public.review_payment(p_payment_id uuid, p_approve boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_payment public.payments%rowtype;
  v_booking public.bookings%rowtype;
  v_receipt text;
begin
  perform public.require_permission('payments.verify');
  select * into v_payment from public.payments where id = p_payment_id;
  if not found then
    raise exception 'NOT_FOUND: payment not found' using errcode = 'P0001';
  end if;
  select * into v_booking from public.bookings where id = v_payment.booking_id for update;
  select * into v_payment from public.payments where id = p_payment_id for update;
  if v_payment.status <> 'pending' then
    raise exception 'ALREADY_REVIEWED: this payment was already %', v_payment.status using errcode = 'P0001';
  end if;
  if not p_approve and char_length(btrim(coalesce(p_note, ''))) < 3 then
    raise exception 'INVALID_INPUT: a reason is required to reject a payment' using errcode = 'P0001';
  end if;
  if p_approve and public.booking_net_paid(v_booking.id) + v_payment.amount > v_booking.total_amount then
    raise exception 'OVERPAYMENT: approving this payment would exceed the booking total' using errcode = 'P0001';
  end if;

  update public.payments set
    status = case when p_approve then 'verified'::public.payment_status else 'rejected'::public.payment_status end,
    verified_by = auth.uid(), verified_at = now(), review_note = nullif(left(btrim(coalesce(p_note, '')), 1000), '')
  where id = p_payment_id;

  if p_approve then
    v_receipt := public._issue_receipt(p_payment_id);
  end if;
  perform public._reconcile_booking_after_payment(v_booking.id);
  perform public.log_audit(case when p_approve then 'payment.verified' else 'payment.rejected' end, 'payments', p_payment_id::text,
    (case when p_approve then 'Verified ' else 'Rejected ' end) || v_payment.reference || ' for ' || v_booking.reference,
    jsonb_build_object('amount', v_payment.amount, 'note', p_note));
  perform public.notify_staff(case when p_approve then 'payment.verified' else 'payment.rejected' end,
    (case when p_approve then 'Payment verified: ' else 'Payment rejected: ' end) || v_booking.reference,
    'PHP ' || to_char(v_payment.amount, 'FM999,999,990.00') || coalesce(' - ' || p_note, ''),
    '/admin/bookings/' || v_booking.id, v_booking.id, 'bookings.view');
  return jsonb_build_object('status', case when p_approve then 'verified' else 'rejected' end, 'receipt_number', v_receipt,
                            'booking_status', (select status from public.bookings where id = v_booking.id));
end $$;

create or replace function public.create_refund(
  p_booking_id uuid, p_amount numeric, p_method public.payment_method, p_reason text,
  p_payment_id uuid default null, p_external_reference text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_refund_id uuid;
  v_net numeric;
begin
  perform public.require_permission('refunds.manage');
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then
    raise exception 'INVALID_INPUT: refund amount must be a positive peso amount' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'INVALID_INPUT: a refund reason is required' using errcode = 'P0001';
  end if;
  v_net := public.booking_net_paid(p_booking_id);
  if p_amount > v_net then
    raise exception 'OVERREFUND: refund exceeds the % currently held for this booking', v_net using errcode = 'P0001';
  end if;
  if p_payment_id is not null and not exists (
    select 1 from public.payments where id = p_payment_id and booking_id = p_booking_id and status = 'verified') then
    raise exception 'INVALID_INPUT: refunds must reference a verified payment of this booking' using errcode = 'P0001';
  end if;
  insert into public.refunds (booking_id, payment_id, amount, method, external_reference, reason, processed_by)
  values (p_booking_id, p_payment_id, p_amount, p_method, nullif(left(btrim(coalesce(p_external_reference, '')), 80), ''),
          left(btrim(p_reason), 1000), auth.uid())
  returning id into v_refund_id;
  perform public.log_audit('refund.created', 'refunds', v_refund_id::text, 'Refund for ' || v_booking.reference,
    jsonb_build_object('amount', p_amount, 'method', p_method, 'reason', p_reason));
  return v_refund_id;
end $$;

-- ---------------------------------------------------------------------
-- Staff booking operations
-- ---------------------------------------------------------------------
create or replace function public.change_booking_status(
  p_booking_id uuid, p_to public.booking_status, p_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_booking public.bookings%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_net numeric;
begin
  if p_to in ('confirmed', 'rejected', 'cancelled', 'awaiting_payment') then
    perform public.require_permission('bookings.approve');
  elsif p_to in ('checked_in', 'completed', 'no_show') then
    perform public.require_permission('bookings.manage');
  else
    raise exception 'INVALID_TRANSITION: status % cannot be set manually', p_to using errcode = 'P0001';
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if not public.booking_transition_allowed(v_booking.status, p_to) then
    raise exception 'INVALID_TRANSITION: cannot move a booking from % to %', v_booking.status, p_to using errcode = 'P0001';
  end if;

  if p_to in ('rejected', 'cancelled') and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'INVALID_INPUT: a reason is required' using errcode = 'P0001';
  end if;
  if p_to = 'confirmed' then
    v_net := public.booking_net_paid(p_booking_id);
    if v_net < v_booking.reservation_fee and (v_reason is null or char_length(v_reason) < 3) then
      raise exception 'FEE_NOT_PAID: the reservation fee has not been verified; give an override reason to confirm anyway' using errcode = 'P0001';
    end if;
    if public.booking_pending_paid(p_booking_id) > 0 and v_net < v_booking.reservation_fee and v_reason is null then
      raise exception 'FEE_NOT_PAID: review the pending payment first' using errcode = 'P0001';
    end if;
  end if;
  if p_to = 'checked_in' and public.resort_today() < v_booking.booking_date then
    raise exception 'NOT_ALLOWED: guests can only be checked in on the booking date' using errcode = 'P0001';
  end if;
  if p_to = 'no_show' and now() < v_booking.start_at then
    raise exception 'NOT_ALLOWED: a booking can only be marked no-show after it starts' using errcode = 'P0001';
  end if;

  perform public._set_booking_status(p_booking_id, p_to, v_reason, null);
  if p_to in ('cancelled', 'rejected', 'confirmed') then
    update public.bookings set cancellation_requested_at = null where id = p_booking_id and p_to <> 'confirmed';
  end if;
  perform public.log_audit('booking.status_changed', 'bookings', p_booking_id::text,
    v_booking.reference || ': ' || v_booking.status || ' -> ' || p_to,
    jsonb_build_object('from', v_booking.status, 'to', p_to, 'reason', v_reason));
  if p_to in ('confirmed', 'rejected', 'cancelled') then
    perform public.notify_staff('booking.' || p_to, 'Booking ' || v_booking.reference || ' ' || p_to,
      coalesce(v_reason, ''), '/admin/bookings/' || p_booking_id, p_booking_id, 'bookings.view');
  end if;
  return jsonb_build_object('status', p_to);
end $$;

create or replace function public.update_booking(
  p_booking_id uuid,
  p_pool_id uuid,
  p_booking_date date,
  p_period_id uuid,
  p_guests integer,
  p_special_requests text,
  p_internal_notes text,
  p_discount numeric default 0,
  p_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_old public.bookings%rowtype;
  v_pool public.pools%rowtype;
  v_period public.booking_periods%rowtype;
  v_start timestamptz; v_end timestamptz;
  v_subtotal numeric; v_total numeric; v_fee numeric;
  v_schedule_changed boolean;
  v_net numeric;
begin
  perform public.require_permission('bookings.manage');
  select * into v_old from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if v_old.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in') then
    raise exception 'NOT_ALLOWED: a % booking cannot be edited', v_old.status using errcode = 'P0001';
  end if;
  if coalesce(p_discount, 0) <> v_old.discount then
    perform public.require_permission('bookings.approve');
  end if;
  if coalesce(p_discount, 0) < 0 or p_discount <> round(p_discount, 2) then
    raise exception 'INVALID_INPUT: discount must be a positive peso amount' using errcode = 'P0001';
  end if;

  v_schedule_changed := p_pool_id <> v_old.pool_id or p_booking_date <> v_old.booking_date or p_period_id <> v_old.period_id;
  if v_schedule_changed and v_old.status = 'checked_in' then
    raise exception 'NOT_ALLOWED: checked-in bookings cannot be rescheduled' using errcode = 'P0001';
  end if;

  select * into v_pool from public.pools where id = p_pool_id for update;
  if not found or not v_pool.is_active or v_pool.is_archived then
    raise exception 'POOL_UNAVAILABLE: pool is not available' using errcode = 'P0001';
  end if;
  select * into v_period from public.booking_periods where id = p_period_id;
  if not found or (v_schedule_changed and not v_period.is_active) then
    raise exception 'INVALID_PERIOD: booking period is not available' using errcode = 'P0001';
  end if;
  if p_guests is null or p_guests < 1 or p_guests > v_pool.capacity_max then
    raise exception 'CAPACITY_EXCEEDED: % allows at most % guests', v_pool.name, v_pool.capacity_max using errcode = 'P0001';
  end if;

  select pb.start_at, pb.end_at into v_start, v_end from public.period_bounds(p_booking_date, p_period_id) pb;
  if v_schedule_changed then
    if p_booking_date < public.resort_today() then
      raise exception 'DATE_NOT_ALLOWED: the selected date has passed' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.maintenance_schedules m
               where m.pool_id = p_pool_id and m.status = 'scheduled'
                 and tstzrange(m.starts_at, m.ends_at, '[)') && tstzrange(v_start, v_end, '[)')) then
      raise exception 'POOL_UNAVAILABLE: the pool is closed for maintenance on this date' using errcode = 'P0001';
    end if;
    v_subtotal := public.quote_price(p_pool_id, p_booking_date, p_period_id);
  else
    v_subtotal := v_old.subtotal;
  end if;

  v_total := v_subtotal - coalesce(p_discount, 0);
  if v_total < 0 then
    raise exception 'INVALID_INPUT: discount cannot exceed the price' using errcode = 'P0001';
  end if;
  v_net := public.booking_net_paid(p_booking_id);
  if v_total < v_net then
    raise exception 'TOTAL_BELOW_PAID: the new total is lower than the amount already paid; record a refund first' using errcode = 'P0001';
  end if;
  v_fee := least(v_old.reservation_fee, v_total);

  begin
    update public.bookings set
      pool_id = p_pool_id, booking_date = p_booking_date, period_id = p_period_id,
      start_at = v_start, end_at = v_end, guests = p_guests,
      subtotal = v_subtotal, discount = coalesce(p_discount, 0), total_amount = v_total, reservation_fee = v_fee,
      special_requests = left(coalesce(p_special_requests, ''), 1000),
      internal_notes = left(coalesce(p_internal_notes, ''), 4000)
    where id = p_booking_id;
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN: this pool is already reserved for the selected date and period' using errcode = 'P0001';
  end;

  if v_schedule_changed or v_subtotal <> v_old.subtotal then
    delete from public.booking_items where booking_id = p_booking_id;
    insert into public.booking_items (booking_id, description, quantity, unit_price, amount)
    values (p_booking_id, v_pool.name || ' - ' || v_period.name, 1, v_subtotal, v_subtotal);
  end if;

  perform public.log_audit('booking.updated', 'bookings', p_booking_id::text, 'Updated booking ' || v_old.reference,
    jsonb_strip_nulls(jsonb_build_object(
      'pool', case when p_pool_id <> v_old.pool_id then jsonb_build_object('from', v_old.pool_id, 'to', p_pool_id) end,
      'date', case when p_booking_date <> v_old.booking_date then jsonb_build_object('from', v_old.booking_date, 'to', p_booking_date) end,
      'period', case when p_period_id <> v_old.period_id then jsonb_build_object('from', v_old.period_id, 'to', p_period_id) end,
      'guests', case when p_guests <> v_old.guests then jsonb_build_object('from', v_old.guests, 'to', p_guests) end,
      'discount', case when coalesce(p_discount, 0) <> v_old.discount then jsonb_build_object('from', v_old.discount, 'to', p_discount) end,
      'total', case when v_total <> v_old.total_amount then jsonb_build_object('from', v_old.total_amount, 'to', v_total) end,
      'notes_changed', case when coalesce(p_internal_notes, '') <> v_old.internal_notes then true end,
      'reason', p_reason)));
  return jsonb_build_object('total_amount', v_total);
end $$;

-- ---------------------------------------------------------------------
-- Maintenance & blocks
-- ---------------------------------------------------------------------
create or replace function public.schedule_maintenance(
  p_pool_id uuid, p_starts_at timestamptz, p_ends_at timestamptz, p_kind text, p_reason text,
  p_conflict_resolution text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_conflicts jsonb;
  v_id uuid;
begin
  perform public.require_permission('maintenance.manage');
  if p_ends_at <= p_starts_at then
    raise exception 'INVALID_INPUT: end must be after start' using errcode = 'P0001';
  end if;
  if p_kind not in ('maintenance', 'blocked') then
    raise exception 'INVALID_INPUT: invalid kind' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then
    raise exception 'INVALID_INPUT: a reason is required' using errcode = 'P0001';
  end if;
  perform 1 from public.pools where id = p_pool_id for update;
  if not found then
    raise exception 'NOT_FOUND: pool not found' using errcode = 'P0001';
  end if;

  select jsonb_agg(jsonb_build_object('id', b.id, 'reference', b.reference, 'status', b.status, 'date', b.booking_date))
  into v_conflicts
  from public.bookings b
  where b.pool_id = p_pool_id
    and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in')
    and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_starts_at, p_ends_at, '[)');

  if v_conflicts is not null then
    if char_length(btrim(coalesce(p_conflict_resolution, ''))) < 5 then
      raise exception 'MAINTENANCE_CONFLICT: % existing booking(s) overlap this period: %',
        jsonb_array_length(v_conflicts),
        (select string_agg(e ->> 'reference', ', ') from jsonb_array_elements(v_conflicts) e)
        using errcode = 'P0001', detail = v_conflicts::text;
    end if;
    perform public.require_permission('bookings.approve');
  end if;

  insert into public.maintenance_schedules (pool_id, kind, starts_at, ends_at, reason, conflict_resolution, created_by)
  values (p_pool_id, p_kind, p_starts_at, p_ends_at, btrim(p_reason),
          case when v_conflicts is not null then btrim(p_conflict_resolution) end, auth.uid())
  returning id into v_id;

  perform public.log_audit('maintenance.scheduled', 'maintenance_schedules', v_id::text,
    initcap(p_kind) || ' scheduled', jsonb_build_object('pool_id', p_pool_id, 'starts_at', p_starts_at,
      'ends_at', p_ends_at, 'reason', p_reason, 'conflicts', v_conflicts, 'resolution', p_conflict_resolution));
  if v_conflicts is not null then
    perform public.notify_staff('maintenance.conflict', 'Maintenance overlaps existing bookings',
      'Resolution: ' || btrim(p_conflict_resolution), '/admin/calendar', null, 'bookings.approve');
  end if;
  return jsonb_build_object('id', v_id, 'conflicts', coalesce(v_conflicts, '[]'::jsonb));
end $$;

create or replace function public.cancel_maintenance(p_id uuid, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('maintenance.manage');
  update public.maintenance_schedules set status = 'cancelled' where id = p_id and status = 'scheduled';
  if not found then
    raise exception 'NOT_FOUND: active maintenance entry not found' using errcode = 'P0001';
  end if;
  perform public.log_audit('maintenance.cancelled', 'maintenance_schedules', p_id::text, 'Maintenance cancelled',
    jsonb_build_object('reason', p_reason));
end $$;

-- ---------------------------------------------------------------------
-- User & role administration
-- ---------------------------------------------------------------------
create or replace function public.set_user_roles(p_user_id uuid, p_roles public.app_role[])
returns void language plpgsql security definer set search_path = public as $$
declare
  v_had_super boolean;
  v_super_count integer;
begin
  perform public.require_permission('users.manage');
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'NOT_FOUND: user not found' using errcode = 'P0001';
  end if;
  v_had_super := exists (select 1 from public.user_roles where user_id = p_user_id and role = 'super_admin');
  if ('super_admin' = any (p_roles) or v_had_super)
     and not exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'super_admin') then
    raise exception 'PERMISSION_DENIED: only a super admin can grant or remove super admin' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() and v_had_super and not ('super_admin' = any (p_roles)) then
    raise exception 'NOT_ALLOWED: you cannot remove your own super admin role' using errcode = 'P0001';
  end if;

  delete from public.user_roles where user_id = p_user_id and not (role = any (p_roles));
  insert into public.user_roles (user_id, role, assigned_by)
  select p_user_id, r, auth.uid() from unnest(p_roles) r
  on conflict do nothing;

  select count(*) into v_super_count from public.user_roles ur join public.profiles p on p.id = ur.user_id
  where ur.role = 'super_admin' and p.is_active;
  if v_super_count = 0 then
    raise exception 'NOT_ALLOWED: at least one active super admin is required' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.set_user_active(p_user_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('users.manage');
  if p_user_id = auth.uid() then
    raise exception 'NOT_ALLOWED: you cannot deactivate your own account' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.user_roles where user_id = p_user_id and role = 'super_admin')
     and not exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'super_admin') then
    raise exception 'PERMISSION_DENIED: only a super admin can change another super admin' using errcode = '42501';
  end if;
  update public.profiles set is_active = p_active where id = p_user_id;
  if not p_active and not exists (
    select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
    where ur.role = 'super_admin' and p.is_active) then
    raise exception 'NOT_ALLOWED: at least one active super admin is required' using errcode = 'P0001';
  end if;
end $$;

-- First-run: make a user the initial super admin, only if none exists.
-- Executable only by the service role (the /setup page, guarded by SETUP_TOKEN).
create or replace function public.bootstrap_first_admin(p_user_id uuid, p_full_name text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('bootstrap_first_admin'));
  if exists (select 1 from public.user_roles where role = 'super_admin') then
    raise exception 'ALREADY_INITIALIZED: an administrator already exists' using errcode = 'P0001';
  end if;
  update public.profiles set full_name = left(btrim(p_full_name), 120), is_active = true where id = p_user_id;
  if not found then
    raise exception 'NOT_FOUND: user profile not found' using errcode = 'P0001';
  end if;
  insert into public.user_roles (user_id, role) values (p_user_id, 'super_admin');
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary)
  values (p_user_id, 'system.bootstrap', 'profiles', p_user_id::text, 'Initial super admin created');
end $$;

create or replace function public.is_initialized()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where role = 'super_admin')
$$;

-- ---------------------------------------------------------------------
-- Notifications & setup checklist
-- ---------------------------------------------------------------------
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'PERMISSION_DENIED' using errcode = '42501';
  end if;
  insert into public.notification_reads (notification_id, user_id)
  select n.id, auth.uid() from public.notifications n
  where (p_ids is null or n.id = any (p_ids)) and public.has_permission(n.audience_permission)
  on conflict do nothing;
end $$;

create or replace function public.confirm_setup_item(p_key text, p_confirmed boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_permission('settings.manage');
  update public.setup_items set
    confirmed_by = case when p_confirmed then auth.uid() end,
    confirmed_at = case when p_confirmed then now() end
  where key = p_key;
  perform public.log_audit('setup.' || case when p_confirmed then 'confirmed' else 'unconfirmed' end, 'setup_items', p_key,
    'Setup item ' || p_key, '{}'::jsonb);
end $$;

create or replace function public.settings_stamp()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  new.updated_by := auth.uid();
  if tg_op = 'UPDATE' and (new.category <> old.category or new.is_public <> old.is_public or new.key <> old.key)
     and auth.uid() is not null then
    raise exception 'NOT_ALLOWED: setting metadata cannot be changed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger website_settings_stamp before insert or update on public.website_settings
  for each row execute function public.settings_stamp();
