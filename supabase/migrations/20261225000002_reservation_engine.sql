-- =====================================================================
-- RBD Farm and Resort - 0010 Reservation engine for six facilities
--
--   public pool        capacity per swimming session, per-person admission
--   private pool,
--   event area         exclusive package + start time + optional extra hours
--   room               exclusive nights, one inventory unit
--   fishpond, parking  informational, never bookable
--
-- Prices, deposits, capacity and conflicts are always decided here. The
-- browser only sends a selection; it never sends an amount.
-- Selection JSON: { date, end_date, period_id, package_id, start_time,
--   extra_hours, adults, children, toddlers, addon_ids[], promo_code }
-- =====================================================================

-- Superseded whole-pool functions
drop function if exists public.create_booking(uuid, date, uuid, integer, text, text, text, text, public.payment_method, uuid, public.booking_source, text);
drop function if exists public.update_booking(uuid, uuid, date, uuid, integer, text, text, numeric, text);
drop function if exists public.get_public_availability(date, date, uuid);
drop function if exists public.quote_price(uuid, date, uuid);
drop function if exists public.get_guest_booking(text, text, text);
drop function if exists public.guest_request_cancellation(text, text, text, text);
drop function if exists public._guest_booking_id(text, text, text);

-- ---------------------------------------------------------------------
-- Status lifecycle: unpaid holds now end as "expired"
-- ---------------------------------------------------------------------
create or replace function public.booking_transition_allowed(p_from public.booking_status, p_to public.booking_status)
returns boolean language plpgsql immutable set search_path = public as $$
begin
  return case p_from::text
    when 'pending' then p_to::text in ('awaiting_payment', 'payment_verification', 'confirmed', 'cancelled', 'rejected', 'expired')
    when 'awaiting_payment' then p_to::text in ('payment_verification', 'confirmed', 'cancelled', 'rejected', 'expired')
    when 'payment_verification' then p_to::text in ('awaiting_payment', 'confirmed', 'cancelled', 'rejected')
    when 'confirmed' then p_to::text in ('checked_in', 'cancelled', 'no_show')
    when 'checked_in' then p_to::text in ('completed')
    else false
  end;
end $$;

create or replace function public._set_booking_status(
  p_booking_id uuid, p_to public.booking_status, p_reason text, p_label text default null
) returns void language plpgsql security definer set search_path = public as $$
declare
  v_from public.booking_status;
  v_actor uuid := (select id from public.profiles where id = auth.uid());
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
    cancelled_at = case when p_to::text in ('cancelled', 'rejected', 'expired') then now() else cancelled_at end,
    cancellation_reason = case when p_to::text in ('cancelled', 'rejected', 'no_show', 'expired') then p_reason else cancellation_reason end,
    hold_expires_at = case when p_to in ('payment_verification', 'confirmed', 'checked_in', 'completed') then null else hold_expires_at end
  where id = p_booking_id;
  if p_to = 'checked_in' then
    insert into public.booking_checkins (booking_id, checked_in_at, checked_in_by) values (p_booking_id, now(), v_actor)
    on conflict (booking_id) do update set checked_in_at = now(), checked_in_by = v_actor;
  end if;
  insert into public.booking_status_history (booking_id, from_status, to_status, reason, changed_by, changed_by_label)
  values (p_booking_id, v_from, p_to, p_reason, v_actor, coalesce(p_label, public.actor_label()));
end $$;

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
    perform public._set_booking_status(r.id, 'expired', 'The hold ended before a payment was received', 'system');
    perform public.log_audit('booking.expired', 'bookings', r.id::text, 'Reservation hold expired', '{}'::jsonb);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Payment state now also reports refunded and rejected.
create or replace view public.booking_balances with (security_invoker = true) as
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
    when coalesce(r.refunded, 0) > 0 and coalesce(p.verified, 0) - coalesce(r.refunded, 0) <= 0 then 'refunded'
    when coalesce(p.verified, 0) - coalesce(r.refunded, 0) >= b.total_amount and b.total_amount > 0 then 'paid'
    when coalesce(p.verified, 0) - coalesce(r.refunded, 0) > 0 then 'partial'
    when coalesce(p.pending, 0) > 0 then 'under_review'
    when coalesce(p.rejected_count, 0) > 0 then 'rejected'
    else 'unpaid'
  end as payment_state
from public.bookings b
left join lateral (
  select sum(amount) filter (where status = 'verified') as verified,
         sum(amount) filter (where status = 'pending') as pending,
         count(*) filter (where status = 'rejected') as rejected_count
  from public.payments where booking_id = b.id
) p on true
left join lateral (select sum(amount) as refunded from public.refunds where booking_id = b.id) r on true;

-- ---------------------------------------------------------------------
-- Schedule helpers
-- ---------------------------------------------------------------------
create or replace function public._day_window(
  p_pool_id uuid, p_date date, out is_open boolean, out open_at timestamptz, out close_at timestamptz, out capacity integer, out note text
) language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text := public.resort_timezone();
  v_special public.special_dates%rowtype;
  v_hours public.operating_hours%rowtype;
  v_open time; v_close time;
begin
  -- A facility-specific date wins over a resort-wide one.
  select * into v_special from public.special_dates s
  where s.special_date = p_date and (s.pool_id = p_pool_id or s.pool_id is null)
  order by (s.pool_id is not null) desc limit 1;
  select * into v_hours from public.operating_hours h where h.pool_id = p_pool_id and h.day_of_week = extract(dow from p_date)::smallint;
  is_open := case when v_special.id is not null then not v_special.is_closed else coalesce(v_hours.is_open, false) end;
  v_open := coalesce(v_special.open_time, v_hours.open_time, time '08:00');
  v_close := coalesce(v_special.close_time, v_hours.close_time, time '22:00');
  capacity := v_special.capacity;
  note := coalesce(v_special.note, '');
  open_at := (p_date + v_open) at time zone v_tz;
  close_at := case when v_close <= v_open then ((p_date + 1) + v_close) at time zone v_tz else (p_date + v_close) at time zone v_tz end;
end $$;

create or replace function public._is_blocked(p_pool_id uuid, p_start timestamptz, p_end timestamptz)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.maintenance_schedules m
    where m.pool_id = p_pool_id and m.status = 'scheduled'
      and tstzrange(m.starts_at, m.ends_at, '[)') && tstzrange(p_start, p_end, '[)'))
$$;

create or replace function public._is_taken(p_pool_id uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid default null)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bookings b
    where b.pool_id = p_pool_id and b.is_exclusive and b.id is distinct from p_exclude
      and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')
      and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_start, p_end, '[)'))
$$;

create or replace function public._guests_booked(p_pool_id uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(b.guests), 0)::integer from public.bookings b
  where b.pool_id = p_pool_id and b.id is distinct from p_exclude
    and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')
    and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_start, p_end, '[)')
$$;

-- ---------------------------------------------------------------------
-- Pricing
-- ---------------------------------------------------------------------
-- The highest-priority matching rule decides the unit price.
create or replace function public._unit_rate(
  p_pool_id uuid, p_date date, p_target text, p_default numeric, p_period_id uuid default null, p_package_id uuid default null
) returns numeric language plpgsql stable security definer set search_path = public as $$
declare
  r public.pricing_rules%rowtype;
begin
  select * into r from public.pricing_rules pr
  where pr.is_active and pr.target = p_target
    and (pr.pool_id = p_pool_id or (pr.pool_id is null and pr.mode = 'percent'))
    and (pr.period_id is null or pr.period_id = p_period_id)
    and (pr.package_id is null or pr.package_id = p_package_id)
    and (pr.days_of_week is null or extract(dow from p_date)::smallint = any (pr.days_of_week))
    and (pr.start_date is null or p_date >= pr.start_date)
    and (pr.end_date is null or p_date <= pr.end_date)
    and (not pr.holidays_only or exists (select 1 from public.holidays h where h.holiday_date = p_date))
  order by pr.priority desc, (pr.pool_id is not null) desc, (pr.package_id is not null) desc, (pr.period_id is not null) desc, pr.created_at
  limit 1;
  if not found then
    return p_default;
  end if;
  return case when r.mode = 'percent' then greatest(round(p_default * (1 + r.percent / 100), 2), 0) else r.price end;
end $$;

create or replace function public._item(p_description text, p_quantity integer, p_unit numeric)
returns jsonb language sql immutable as $$
  select jsonb_build_object('description', p_description, 'quantity', p_quantity, 'unit_price', p_unit, 'amount', round(p_unit * p_quantity, 2))
$$;

-- Validates a selection and works out times, items, discount and deposit.
-- Does not check conflicts; callers do that while holding the row lock.
create or replace function public._resolve_reservation(p_pool public.pools, p_sel jsonb, p_staff boolean)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_tz text := public.resort_timezone();
  v_date date; v_end_date date;
  v_period public.booking_periods%rowtype;
  v_package public.price_packages%rowtype;
  v_win record;
  v_start timestamptz; v_end timestamptz;
  v_time time;
  v_adults integer; v_children integer; v_toddlers integer; v_guests integer;
  v_extra integer; v_nights integer; v_extra_guests integer;
  v_items jsonb := '[]'::jsonb;
  v_label text;
  v_subtotal numeric; v_discount numeric := 0; v_total numeric; v_deposit numeric; v_pct numeric;
  v_code text := nullif(upper(btrim(coalesce(p_sel ->> 'promo_code', ''))), '');
  v_promo public.promotions%rowtype;
  v_addon_ids uuid[];
  r record;
begin
  begin
    v_date := (p_sel ->> 'date')::date;
    v_end_date := nullif(p_sel ->> 'end_date', '')::date;
    v_adults := coalesce((p_sel ->> 'adults')::integer, 0);
    v_children := coalesce((p_sel ->> 'children')::integer, 0);
    v_toddlers := coalesce((p_sel ->> 'toddlers')::integer, 0);
    v_extra := coalesce((p_sel ->> 'extra_hours')::integer, 0);
    v_addon_ids := array(select distinct x::uuid from jsonb_array_elements_text(coalesce(nullif(p_sel -> 'addon_ids', 'null'::jsonb), '[]'::jsonb)) x);
  exception when others then
    raise exception 'INVALID_INPUT: some booking details are invalid' using errcode = 'P0001';
  end;
  if v_date is null then
    raise exception 'INVALID_INPUT: choose a date' using errcode = 'P0001';
  end if;
  if least(v_adults, v_children, v_toddlers, v_extra) < 0 or greatest(v_adults, v_children, v_toddlers) > 500 then
    raise exception 'INVALID_INPUT: guest numbers are invalid' using errcode = 'P0001';
  end if;
  v_guests := v_adults + v_children + v_toddlers;
  if v_guests < 1 then
    raise exception 'INVALID_INPUT: add at least one guest' using errcode = 'P0001';
  end if;
  if v_adults < 1 then
    raise exception 'INVALID_INPUT: at least one adult must accompany the group' using errcode = 'P0001';
  end if;
  if v_guests > p_pool.capacity_max then
    raise exception 'CAPACITY_EXCEEDED: % allows at most % guests', p_pool.name, p_pool.capacity_max using errcode = 'P0001';
  end if;

  if p_pool.kind = 'public_pool' then
    select * into v_period from public.booking_periods bp
    where bp.id = nullif(p_sel ->> 'period_id', '')::uuid and bp.pool_id = p_pool.id and bp.is_active;
    if not found then
      raise exception 'INVALID_PERIOD: choose a swimming session' using errcode = 'P0001';
    end if;
    select pb.start_at, pb.end_at into v_start, v_end from public.period_bounds(v_date, v_period.id) pb;
    v_end_date := v_date;
    v_label := v_period.name;
    v_items := v_items || public._item('Adult entrance', v_adults, public._unit_rate(p_pool.id, v_date, 'base', p_pool.base_price, v_period.id));
    if v_children > 0 then
      v_items := v_items || public._item('Child entrance', v_children,
        public._unit_rate(p_pool.id, v_date, 'child', coalesce(p_pool.child_price, p_pool.base_price), v_period.id));
    end if;
    if v_toddlers > 0 then
      v_items := v_items || public._item('Child aged ' || p_pool.free_child_age || ' and below (free)', v_toddlers, 0);
    end if;

  elsif p_pool.kind in ('private_pool', 'event_area') then
    select * into v_package from public.price_packages pk
    where pk.id = nullif(p_sel ->> 'package_id', '')::uuid and pk.pool_id = p_pool.id and pk.is_active;
    if not found then
      raise exception 'INVALID_INPUT: choose a package' using errcode = 'P0001';
    end if;
    if coalesce(p_sel ->> 'start_time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'INVALID_INPUT: choose a start time' using errcode = 'P0001';
    end if;
    if v_extra > p_pool.max_extra_hours then
      raise exception 'INVALID_INPUT: up to % extra hours can be added', p_pool.max_extra_hours using errcode = 'P0001';
    end if;
    v_time := (p_sel ->> 'start_time')::time;
    v_start := (v_date + v_time) at time zone v_tz;
    v_end := v_start + make_interval(mins => v_package.duration_minutes + v_extra * 60);
    v_end_date := v_date;
    v_label := v_package.name || ' · ' || trim(to_char((v_package.duration_minutes + v_extra * 60) / 60.0, 'FM990.#'), '.') || ' hours';
    v_items := v_items || public._item(v_package.name, 1, public._unit_rate(p_pool.id, v_date, 'base', v_package.price, null, v_package.id));
    if v_extra > 0 then
      v_items := v_items || public._item('Additional hour', v_extra, public._unit_rate(p_pool.id, v_date, 'extra_hour', p_pool.extra_hour_price, null, v_package.id));
    end if;
    if p_pool.included_guests is not null and p_pool.extra_guest_price > 0 and v_adults + v_children > p_pool.included_guests then
      v_items := v_items || public._item('Additional guest', v_adults + v_children - p_pool.included_guests,
        public._unit_rate(p_pool.id, v_date, 'extra_guest', p_pool.extra_guest_price, null, v_package.id));
    end if;

  elsif p_pool.kind = 'room' then
    if v_end_date is null or v_end_date <= v_date then
      raise exception 'INVALID_INPUT: check-out must be after check-in' using errcode = 'P0001';
    end if;
    v_nights := v_end_date - v_date;
    if v_nights > p_pool.max_nights then
      raise exception 'INVALID_INPUT: stays are limited to % nights', p_pool.max_nights using errcode = 'P0001';
    end if;
    v_start := (v_date + p_pool.check_in_time) at time zone v_tz;
    v_end := (v_end_date + p_pool.check_out_time) at time zone v_tz;
    v_label := v_nights || case when v_nights = 1 then ' night' else ' nights' end;
    v_extra_guests := greatest(v_adults + v_children - coalesce(p_pool.included_guests, p_pool.capacity_max), 0);
    for r in
      select rate, count(*)::integer as n from (
        select public._unit_rate(p_pool.id, d::date, 'base', p_pool.base_price) as rate
        from generate_series(v_date, v_end_date - 1, interval '1 day') d) x
      group by rate order by rate
    loop
      v_items := v_items || public._item('Overnight stay', r.n, r.rate);
    end loop;
    if v_extra_guests > 0 then
      for r in
        select rate, count(*)::integer as n from (
          select public._unit_rate(p_pool.id, d::date, 'extra_guest', p_pool.extra_guest_price) as rate
          from generate_series(v_date, v_end_date - 1, interval '1 day') d) x
        group by rate order by rate
      loop
        v_items := v_items || public._item('Additional guest, per night', v_extra_guests * r.n, r.rate);
      end loop;
    end if;

  else
    raise exception 'NOT_BOOKABLE: % is included with your visit and does not need a booking', p_pool.name using errcode = 'P0001';
  end if;

  -- Opening schedule. Staff may arrange bookings outside online hours.
  if not p_staff then
    if p_pool.kind = 'room' then
      for r in select d::date as day from generate_series(v_date, v_end_date - 1, interval '1 day') d loop
        select * into v_win from public._day_window(p_pool.id, r.day);
        if not v_win.is_open then
          raise exception 'POOL_UNAVAILABLE: % is closed on %', p_pool.name, to_char(r.day, 'FMMonth FMDD') using errcode = 'P0001';
        end if;
      end loop;
    else
      select * into v_win from public._day_window(p_pool.id, v_date);
      if not v_win.is_open then
        raise exception 'POOL_UNAVAILABLE: % is closed on this date', p_pool.name using errcode = 'P0001';
      end if;
      if v_start < v_win.open_at or v_end > v_win.close_at then
        raise exception 'POOL_UNAVAILABLE: that time is outside opening hours' using errcode = 'P0001';
      end if;
      if p_pool.kind in ('private_pool', 'event_area')
         and mod((extract(epoch from (v_start - v_win.open_at)) / 60)::integer, p_pool.slot_interval_minutes) <> 0 then
        raise exception 'INVALID_INPUT: choose one of the listed start times' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if cardinality(v_addon_ids) > 0 then
    if (select count(*) from public.facility_addons a where a.id = any (v_addon_ids) and a.pool_id = p_pool.id and a.is_active) <> cardinality(v_addon_ids) then
      raise exception 'INVALID_INPUT: one of the selected extras is no longer offered' using errcode = 'P0001';
    end if;
    for r in select a.name, a.price from public.facility_addons a where a.id = any (v_addon_ids) order by a.sort_order, a.name loop
      v_items := v_items || public._item(r.name, 1, r.price);
    end loop;
  end if;

  select coalesce(sum((i ->> 'amount')::numeric), 0) into v_subtotal from jsonb_array_elements(v_items) i;

  -- Promotions: an entered code, otherwise the best automatic one.
  select pr.* into v_promo from public.promotions pr
  where pr.is_active and (case when v_code is null then pr.code is null else pr.code = v_code end)
    and (pr.pool_id is null or pr.pool_id = p_pool.id)
    and v_subtotal >= pr.min_subtotal
    and (pr.start_date is null or v_date >= pr.start_date) and (pr.end_date is null or v_date <= pr.end_date)
    and (pr.days_of_week is null or extract(dow from v_date)::smallint = any (pr.days_of_week))
    and (pr.max_uses is null or pr.max_uses > (select count(*) from public.bookings b
         where b.selection ->> 'promotion_id' = pr.id::text and b.status::text not in ('cancelled', 'rejected', 'expired')))
  order by case when pr.kind = 'percent' then v_subtotal * pr.value / 100 else pr.value end desc
  limit 1;
  if found then
    v_discount := least(case when v_promo.kind = 'percent' then round(v_subtotal * v_promo.value / 100, 2) else v_promo.value end, v_subtotal);
  elsif v_code is not null then
    raise exception 'INVALID_PROMO: that promo code is not valid for this booking' using errcode = 'P0001';
  end if;

  v_total := v_subtotal - v_discount;
  v_pct := coalesce(p_pool.deposit_percent, public.setting_numeric('booking.deposit_percent', 30));
  v_deposit := least(round(v_total * v_pct / 100, 2), v_total);

  return jsonb_build_object(
    'kind', p_pool.kind, 'date', v_date, 'end_date', v_end_date, 'start_at', v_start, 'end_at', v_end,
    'period_id', v_period.id, 'package_id', v_package.id, 'label', v_label,
    'adults', v_adults, 'children', v_children, 'toddlers', v_toddlers, 'guests', v_guests,
    'items', v_items, 'subtotal', v_subtotal, 'discount', v_discount, 'total', v_total,
    'promotion_id', v_promo.id, 'promo_name', v_promo.name, 'promo_code', v_promo.code,
    'deposit_percent', v_pct, 'deposit', v_deposit, 'balance', v_total - v_deposit);
end $$;

-- Raises when the resolved time can't be booked.
create or replace function public._assert_slot_free(p_pool public.pools, p_res jsonb, p_exclude uuid default null)
returns void language plpgsql stable security definer set search_path = public as $$
declare
  v_start timestamptz := (p_res ->> 'start_at')::timestamptz;
  v_end timestamptz := (p_res ->> 'end_at')::timestamptz;
  v_capacity integer; v_left integer;
begin
  if public._is_blocked(p_pool.id, v_start, v_end) then
    raise exception 'POOL_UNAVAILABLE: % is closed for part of the selected time', p_pool.name using errcode = 'P0001';
  end if;
  if p_pool.kind = 'public_pool' then
    v_capacity := least(p_pool.capacity_max, coalesce(
      (select w.capacity from public._day_window(p_pool.id, (p_res ->> 'date')::date) w),
      (select bp.capacity from public.booking_periods bp where bp.id = (p_res ->> 'period_id')::uuid), p_pool.capacity_max));
    v_left := v_capacity - public._guests_booked(p_pool.id, v_start, v_end, p_exclude);
    if v_left < (p_res ->> 'guests')::integer then
      raise exception 'SLOT_TAKEN: %', case when v_left <= 0 then 'this session is fully booked'
        else 'only ' || v_left || ' place(s) left in this session' end using errcode = 'P0001';
    end if;
  elsif public._is_taken(p_pool.id, v_start, v_end, p_exclude) then
    raise exception 'SLOT_TAKEN: % is already reserved for the selected time', p_pool.name using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Public availability. Never returns customer information.
-- ---------------------------------------------------------------------
create or replace function public._require_visible_facility(p_pool_id uuid, p_staff boolean)
returns public.pools language plpgsql stable security definer set search_path = public as $$
declare
  v_pool public.pools%rowtype;
begin
  if p_staff then
    perform public.require_permission('bookings.view');
  end if;
  select * into v_pool from public.pools where id = p_pool_id;
  if not found or v_pool.is_archived or not v_pool.is_active or (not p_staff and not v_pool.is_published) then
    raise exception 'POOL_UNAVAILABLE: this facility is not open for booking' using errcode = 'P0001';
  end if;
  return v_pool;
end $$;

create or replace function public._start_slots(p_pool public.pools, p_date date, p_minutes integer, p_staff boolean default false, p_exclude uuid default null)
returns table (start_at timestamptz, end_at timestamptz, status text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_win record;
  v_notice interval := make_interval(hours => public.setting_numeric('booking.min_notice_hours', 2)::integer);
begin
  select * into v_win from public._day_window(p_pool.id, p_date);
  if not v_win.is_open then
    return;
  end if;
  return query
  select s, s + make_interval(mins => p_minutes),
    case when s <= now() + (case when p_staff then interval '0' else v_notice end) then 'past'
         when public._is_blocked(p_pool.id, s, s + make_interval(mins => p_minutes)) then 'closed'
         when public._is_taken(p_pool.id, s, s + make_interval(mins => p_minutes), p_exclude) then 'booked'
         else 'available' end
  from generate_series(v_win.open_at, v_win.close_at - make_interval(mins => p_minutes), make_interval(mins => p_pool.slot_interval_minutes)) s;
end $$;

create or replace function public._sessions(p_pool public.pools, p_date date, p_staff boolean default false, p_exclude uuid default null)
returns table (period_id uuid, name text, start_at timestamptz, end_at timestamptz, capacity integer, remaining integer, status text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_win record;
  v_notice interval := make_interval(hours => public.setting_numeric('booking.min_notice_hours', 2)::integer);
begin
  select * into v_win from public._day_window(p_pool.id, p_date);
  return query
  select bp.id, bp.name, pb.start_at, pb.end_at, c.cap, greatest(c.cap - g.n, 0),
    case when not v_win.is_open or pb.start_at < v_win.open_at or pb.end_at > v_win.close_at then 'closed'
         when pb.start_at <= now() + (case when p_staff then interval '0' else v_notice end) then 'past'
         when public._is_blocked(p_pool.id, pb.start_at, pb.end_at) then 'closed'
         when c.cap - g.n <= 0 then 'full'
         when (c.cap - g.n)::numeric / c.cap <= 0.2 then 'limited'
         else 'available' end
  from public.booking_periods bp
  cross join lateral public.period_bounds(p_date, bp.id) pb
  cross join lateral (select least(p_pool.capacity_max, coalesce(v_win.capacity, bp.capacity, p_pool.capacity_max)) as cap) c
  cross join lateral (select public._guests_booked(p_pool.id, pb.start_at, pb.end_at, p_exclude) as n) g
  where bp.pool_id = p_pool.id and bp.is_active
  order by bp.sort_order, bp.start_time;
end $$;

-- One status per day: available | limited | full | closed | past
create or replace function public.get_facility_calendar(p_pool_id uuid, p_from date, p_to date, p_staff boolean default false)
returns table (day date, status text, remaining integer)
language plpgsql security definer set search_path = public as $$
declare
  v_pool public.pools%rowtype := public._require_visible_facility(p_pool_id, p_staff);
  v_today date := public.resort_today();
  v_last date := v_today + public.setting_numeric('booking.max_advance_days', 180)::integer;
  v_notice interval := make_interval(hours => public.setting_numeric('booking.min_notice_hours', 2)::integer);
  v_minutes integer;
  v_win record;
  v_tz text := public.resort_timezone();
begin
  if p_to < p_from or p_to - p_from > 62 then
    raise exception 'INVALID_RANGE: date range must be 0-62 days' using errcode = 'P0001';
  end if;
  if v_pool.kind in ('fishpond', 'parking') then
    return;
  end if;
  perform public.expire_stale_holds();
  select min(duration_minutes) into v_minutes from public.price_packages where pool_id = p_pool_id and is_active;

  for day in select d::date from generate_series(p_from, p_to, interval '1 day') d loop
    remaining := null;
    if day < v_today then
      status := 'past';
    elsif day > v_last and not p_staff then
      status := 'closed';
    elsif v_pool.kind = 'public_pool' then
      select case
          when bool_or(s.status = 'available') then 'available'
          when bool_or(s.status = 'limited') then 'limited'
          when bool_or(s.status = 'full') then 'full'
          when bool_or(s.status = 'past') then 'past'
          else 'closed' end,
        max(s.remaining) filter (where s.status in ('available', 'limited'))
      into status, remaining from public._sessions(v_pool, day, p_staff) s;
    elsif v_pool.kind = 'room' then
      select * into v_win from public._day_window(p_pool_id, day);
      status := case
        when not v_win.is_open then 'closed'
        when public._is_blocked(p_pool_id, (day + v_pool.check_in_time) at time zone v_tz, ((day + 1) + v_pool.check_out_time) at time zone v_tz) then 'closed'
        when public._is_taken(p_pool_id, (day + v_pool.check_in_time) at time zone v_tz, ((day + 1) + v_pool.check_out_time) at time zone v_tz) then 'full'
        when (day + v_pool.check_in_time) at time zone v_tz <= now() + (case when p_staff then interval '0' else v_notice end) then 'past'
        else 'available' end;
    elsif v_minutes is null then
      status := 'closed';
    else
      select case
          when count(*) = 0 then 'closed'
          when bool_or(s.status = 'available') and bool_or(s.status = 'booked') then 'limited'
          when bool_or(s.status = 'available') then 'available'
          when bool_or(s.status = 'booked') then 'full'
          when bool_or(s.status = 'closed') then 'closed'
          else 'past' end
      into status from public._start_slots(v_pool, day, v_minutes, p_staff) s;
    end if;
    return next;
  end loop;
end $$;

-- Sessions (public pool) or start times (private pool, events) for one day.
create or replace function public.get_day_options(p_pool_id uuid, p_date date, p_minutes integer default null, p_staff boolean default false, p_exclude uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pool public.pools%rowtype := public._require_visible_facility(p_pool_id, p_staff);
  v_win record;
begin
  perform public.expire_stale_holds();
  select * into v_win from public._day_window(p_pool_id, p_date);
  return jsonb_build_object(
    'open', v_win.is_open, 'open_at', v_win.open_at, 'close_at', v_win.close_at, 'note', v_win.note,
    'sessions', case when v_pool.kind = 'public_pool' then coalesce((select jsonb_agg(jsonb_build_object(
        'period_id', s.period_id, 'name', s.name, 'start_at', s.start_at, 'end_at', s.end_at,
        'capacity', s.capacity, 'remaining', s.remaining, 'status', s.status))
      from public._sessions(v_pool, p_date, p_staff, case when p_staff then p_exclude end) s), '[]'::jsonb) end,
    'slots', case when v_pool.kind in ('private_pool', 'event_area') and p_minutes between 30 and 1440 then coalesce((
      select jsonb_agg(jsonb_build_object('start_at', s.start_at, 'end_at', s.end_at, 'status', s.status) order by s.start_at)
      from public._start_slots(v_pool, p_date, p_minutes, p_staff, case when p_staff then p_exclude end) s), '[]'::jsonb) end);
end $$;

-- Live quote for the booking form and staff form. Staff editing a booking pass its id, so it doesn't clash with itself.
create or replace function public.quote_reservation(p_pool_id uuid, p_selection jsonb, p_staff boolean default false, p_exclude uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_pool public.pools%rowtype := public._require_visible_facility(p_pool_id, p_staff);
  v_res jsonb;
begin
  v_res := public._resolve_reservation(v_pool, p_selection, p_staff);
  begin
    perform public._assert_slot_free(v_pool, v_res, case when p_staff then p_exclude end);
    return v_res || jsonb_build_object('available', true);
  exception when raise_exception then
    return v_res || jsonb_build_object('available', false, 'unavailable_reason', sqlerrm);
  end;
end $$;

-- ---------------------------------------------------------------------
-- Booking creation (atomic), used by the website and by staff
-- ---------------------------------------------------------------------
create or replace function public._next_reference()
returns text language plpgsql security definer set search_path = public as $$
declare
  v_year integer := extract(year from public.resort_today())::integer;
  v_number integer;
begin
  insert into public.booking_counters (year, last_number) values (v_year, 1)
  on conflict (year) do update set last_number = public.booking_counters.last_number + 1
  returning last_number into v_number;
  return 'RBD-' || v_year || '-' || lpad(v_number::text, 6, '0');
end $$;

-- The verification code guests type with their reference. Derived from the
-- private token, so the confirmation page can show it without storing it.
create or replace function public.access_code_for(p_token text)
returns text language sql immutable set search_path = public as $$
  select upper(left(public.sha256_hex('rbd-code:' || p_token), 10))
$$;

create or replace function public._token_for(p_key uuid, p_booking_id uuid)
returns text language sql immutable set search_path = public as $$
  select left(public.sha256_hex('rbd-access:' || p_key || ':' || p_booking_id), 48)
$$;

create or replace function public.create_reservation(
  p_pool_id uuid,
  p_selection jsonb,
  p_contact jsonb,                         -- { full_name, mobile, email }
  p_details jsonb default '{}'::jsonb,     -- { special_requests, event_type, setup_requirements, internal_notes }
  p_payment_method public.payment_method default 'gcash',
  p_idempotency_key uuid default null,
  p_source public.booking_source default 'online'
) returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_staff boolean := p_source <> 'online';
  v_pool public.pools%rowtype;
  v_res jsonb;
  v_methods jsonb := coalesce(public.setting('booking.payment_methods'), '["cash"]'::jsonb);
  v_notice integer := public.setting_numeric('booking.min_notice_hours', 2)::integer;
  v_max_days integer := public.setting_numeric('booking.max_advance_days', 180)::integer;
  v_name text := btrim(regexp_replace(coalesce(p_contact ->> 'full_name', ''), '\s+', ' ', 'g'));
  v_mobile text := regexp_replace(coalesce(p_contact ->> 'mobile', ''), '[\s\-()]', '', 'g');
  v_email text := nullif(lower(btrim(coalesce(p_contact ->> 'email', ''))), '');
  v_requests text := btrim(coalesce(p_details ->> 'special_requests', ''));
  v_event text := nullif(btrim(coalesce(p_details ->> 'event_type', '')), '');
  v_setup text := btrim(coalesce(p_details ->> 'setup_requirements', ''));
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
  v_start timestamptz; v_end timestamptz; v_date date;
  v_fee numeric; v_total numeric;
  v_hold timestamptz;
  v_status public.booking_status;
  v_customer_id uuid; v_booking_id uuid; v_reference text;
  v_existing record;
  v_constraint text;
begin
  if v_staff then
    perform public.require_permission('bookings.manage');
  end if;

  -- A retried submission returns the original booking.
  if p_idempotency_key is not null then
    -- Two copies of one submission arriving together wait for each other here.
    perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 7));
    select id, reference, status, total_amount, reservation_fee, hold_expires_at, access_token_hash into v_existing
    from public.bookings where idempotency_key = p_idempotency_key;
    if found then
      -- The key is a random value only this visitor's browser knows. If the first answer
      -- got lost on a weak connection, the same private link can be handed out again.
      v_token := public._token_for(p_idempotency_key, v_existing.id);
      if public.sha256_hex(v_token) is distinct from v_existing.access_token_hash then
        v_token := null; -- staff issued a new link since
      end if;
      return jsonb_build_object('id', v_existing.id, 'reference', v_existing.reference, 'status', v_existing.status,
        'total_amount', v_existing.total_amount, 'reservation_fee', v_existing.reservation_fee,
        'hold_expires_at', v_existing.hold_expires_at, 'access_token', v_token, 'access_code', public.access_code_for(v_token), 'duplicate', true);
    end if;
  end if;

  if char_length(v_name) not between 2 and 120 then
    raise exception 'INVALID_INPUT: full name must be 2-120 characters' using errcode = 'P0001';
  end if;
  if v_mobile !~ '^\+?[0-9]{10,13}$' then
    raise exception 'INVALID_INPUT: mobile number is invalid' using errcode = 'P0001';
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 160) then
    raise exception 'INVALID_INPUT: email address is invalid' using errcode = 'P0001';
  end if;
  if char_length(v_requests) > 1000 or char_length(v_setup) > 1000 or char_length(coalesce(v_event, '')) > 80 then
    raise exception 'INVALID_INPUT: your requests are too long' using errcode = 'P0001';
  end if;

  perform public.expire_stale_holds();

  -- Bookings for one facility are processed one at a time, so capacity
  -- counts are exact. The exclusion constraint is the final guard.
  select * into v_pool from public.pools where id = p_pool_id for update;
  if not found or not v_pool.is_active or v_pool.is_archived or (not v_staff and not v_pool.is_published) then
    raise exception 'POOL_UNAVAILABLE: this facility is not open for booking' using errcode = 'P0001';
  end if;

  v_res := public._resolve_reservation(v_pool, p_selection, v_staff);
  v_start := (v_res ->> 'start_at')::timestamptz;
  v_end := (v_res ->> 'end_at')::timestamptz;
  v_date := (v_res ->> 'date')::date;
  v_total := (v_res ->> 'total')::numeric;
  v_fee := (v_res ->> 'deposit')::numeric;

  if v_pool.kind = 'event_area' and v_event is null then
    raise exception 'INVALID_INPUT: tell us what kind of event this is' using errcode = 'P0001';
  end if;
  if v_date < public.resort_today() then
    raise exception 'DATE_NOT_ALLOWED: the selected date has passed' using errcode = 'P0001';
  end if;
  if v_staff then
    if v_end <= now() then
      raise exception 'DATE_NOT_ALLOWED: the selected time has already ended' using errcode = 'P0001';
    end if;
  else
    if v_start <= now() + make_interval(hours => v_notice) then
      raise exception 'DATE_NOT_ALLOWED: bookings must be made at least % hours in advance', v_notice using errcode = 'P0001';
    end if;
    if v_date > public.resort_today() + v_max_days then
      raise exception 'DATE_NOT_ALLOWED: bookings open % days in advance', v_max_days using errcode = 'P0001';
    end if;
    if not (v_methods ? p_payment_method::text) then
      raise exception 'INVALID_INPUT: payment method is not accepted' using errcode = 'P0001';
    end if;
  end if;

  perform public._assert_slot_free(v_pool, v_res);

  -- Find or create the customer. Existing records are never overwritten by public input.
  select id into v_customer_id from public.customers
  where mobile = v_mobile and ((v_email is null and email is null) or lower(email) = v_email);
  if v_customer_id is null then
    insert into public.customers (full_name, mobile, email, user_id)
    values (v_name, v_mobile, v_email,
            case when auth.uid() is not null and v_email is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_email then auth.uid() end)
    on conflict do nothing returning id into v_customer_id;
    if v_customer_id is null then
      select id into v_customer_id from public.customers
      where mobile = v_mobile and ((v_email is null and email is null) or lower(email) = v_email);
    end if;
  elsif auth.uid() is not null and lower(coalesce(auth.jwt() ->> 'email', '')) = v_email then
    update public.customers set user_id = auth.uid() where id = v_customer_id and user_id is null;
  end if;

  -- Paying online: the slot is held while the guest pays the deposit.
  -- Paying at the resort: the request is held until staff confirm it.
  v_status := case when v_staff or v_fee = 0 or p_payment_method = 'cash' then 'pending' else 'awaiting_payment' end;
  v_hold := case when v_staff then null else least(v_start, now() + make_interval(hours =>
    case when v_status = 'pending' then public.setting_numeric('booking.cash_hold_hours', 24)
         else public.setting_numeric('booking.hold_hours', 24) end::integer)) end;

  v_reference := public._next_reference();
  v_booking_id := gen_random_uuid();
  if p_idempotency_key is not null then
    v_token := public._token_for(p_idempotency_key, v_booking_id);
  end if;
  begin
    insert into public.bookings (
      id, reference, customer_id, pool_id, period_id, package_id, booking_date, end_date, start_at, end_at,
      guests, adults, children, toddlers, is_exclusive, schedule_label, contact_name, event_type, setup_requirements,
      status, subtotal, discount, total_amount, reservation_fee, promo_code, selection, preferred_payment_method,
      special_requests, internal_notes, source, hold_expires_at, access_token_hash, access_code_hash, idempotency_key, created_by)
    values (
      v_booking_id, v_reference, v_customer_id, p_pool_id, (v_res ->> 'period_id')::uuid, (v_res ->> 'package_id')::uuid, v_date,
      (v_res ->> 'end_date')::date, v_start, v_end,
      (v_res ->> 'guests')::integer, (v_res ->> 'adults')::integer, (v_res ->> 'children')::integer, (v_res ->> 'toddlers')::integer,
      v_pool.kind <> 'public_pool', v_res ->> 'label', v_name, v_event, v_setup,
      v_status, (v_res ->> 'subtotal')::numeric, (v_res ->> 'discount')::numeric, v_total, v_fee, v_res ->> 'promo_code',
      public._clean_selection(p_selection) || jsonb_strip_nulls(jsonb_build_object('promotion_id', v_res ->> 'promotion_id')), p_payment_method,
      v_requests, case when v_staff then left(coalesce(p_details ->> 'internal_notes', ''), 4000) else '' end, p_source,
      v_hold, public.sha256_hex(v_token), public.sha256_hex(public.access_code_for(v_token)), p_idempotency_key,
      (select id from public.profiles where id = auth.uid()));
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN: % is already reserved for the selected time', v_pool.name using errcode = 'P0001';
  end;

  insert into public.booking_items (booking_id, description, quantity, unit_price, amount)
  select v_booking_id, i ->> 'description', (i ->> 'quantity')::integer, (i ->> 'unit_price')::numeric, (i ->> 'amount')::numeric
  from jsonb_array_elements(v_res -> 'items') i;
  insert into public.booking_checkins (booking_id) values (v_booking_id);
  insert into public.booking_status_history (booking_id, from_status, to_status, reason, changed_by, changed_by_label)
  values (v_booking_id, null, v_status,
          case when v_staff then 'Created by staff (' || p_source || ')' else 'Submitted online' end,
          (select id from public.profiles where id = auth.uid()), public.actor_label());
  perform public.log_audit('booking.created', 'bookings', v_booking_id::text, 'Booking ' || v_reference || ' created',
    jsonb_build_object('source', p_source, 'facility', v_pool.name, 'date', v_date, 'schedule', v_res ->> 'label', 'total', v_total));
  perform public.notify_staff('booking.created', 'New reservation ' || v_reference,
    v_name || ' booked ' || v_pool.name || ' on ' || to_char(v_date, 'Mon DD, YYYY') || ' (' || (v_res ->> 'label') || ')',
    '/admin/bookings/' || v_booking_id, v_booking_id, 'bookings.view');

  return jsonb_build_object('id', v_booking_id, 'reference', v_reference, 'status', v_status,
    'total_amount', v_total, 'reservation_fee', v_fee, 'hold_expires_at', v_hold,
    'access_token', v_token, 'access_code', public.access_code_for(v_token), 'duplicate', false);
end $$;

-- Keeps only known selection keys, so free-form input is never stored.
create or replace function public._clean_selection(p_sel jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(coalesce(p_sel, '{}'::jsonb))
  where key in ('date', 'end_date', 'period_id', 'package_id', 'start_time', 'extra_hours', 'adults', 'children', 'toddlers', 'addon_ids', 'promo_code')
    and value <> 'null'::jsonb and pg_column_size(value) < 2000
$$;

-- Staff edit. p_selection null keeps the schedule and price as they are.
create or replace function public.update_reservation(
  p_booking_id uuid,
  p_pool_id uuid default null,
  p_selection jsonb default null,
  p_details jsonb default '{}'::jsonb,     -- special_requests, internal_notes, event_type, setup_requirements
  p_discount numeric default null,         -- null keeps the calculated or current discount
  p_reason text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_old public.bookings%rowtype;
  v_pool public.pools%rowtype;
  v_res jsonb;
  v_subtotal numeric; v_discount numeric; v_total numeric; v_fee numeric; v_pct numeric;
begin
  perform public.require_permission('bookings.manage');
  select * into v_old from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  if v_old.status not in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in') then
    raise exception 'NOT_ALLOWED: a % booking cannot be edited', v_old.status using errcode = 'P0001';
  end if;
  if p_discount is not null and (p_discount < 0 or p_discount <> round(p_discount, 2)) then
    raise exception 'INVALID_INPUT: discount must be a positive peso amount' using errcode = 'P0001';
  end if;

  if p_selection is not null then
    if v_old.status = 'checked_in' then
      raise exception 'NOT_ALLOWED: checked-in bookings cannot be rescheduled' using errcode = 'P0001';
    end if;
    select * into v_pool from public.pools where id = coalesce(p_pool_id, v_old.pool_id) for update;
    if not found or not v_pool.is_active or v_pool.is_archived then
      raise exception 'POOL_UNAVAILABLE: this facility is not available' using errcode = 'P0001';
    end if;
    v_res := public._resolve_reservation(v_pool, p_selection, true);
    if (v_res ->> 'date')::date < public.resort_today() then
      raise exception 'DATE_NOT_ALLOWED: the selected date has passed' using errcode = 'P0001';
    end if;
    perform public._assert_slot_free(v_pool, v_res, p_booking_id);
    v_subtotal := (v_res ->> 'subtotal')::numeric;
    v_discount := coalesce(p_discount, (v_res ->> 'discount')::numeric);
    if p_discount is not null and p_discount <> (v_res ->> 'discount')::numeric and p_discount <> v_old.discount then
      perform public.require_permission('bookings.approve');
    end if;
  else
    v_subtotal := v_old.subtotal;
    v_discount := coalesce(p_discount, v_old.discount);
    if v_discount <> v_old.discount then
      perform public.require_permission('bookings.approve');
    end if;
  end if;

  v_total := v_subtotal - v_discount;
  if v_total < 0 then
    raise exception 'INVALID_INPUT: discount cannot exceed the price' using errcode = 'P0001';
  end if;
  if v_total < public.booking_net_paid(p_booking_id) then
    raise exception 'TOTAL_BELOW_PAID: the new total is lower than the amount already paid; record a refund first' using errcode = 'P0001';
  end if;
  if v_res is not null then
    v_fee := least(round(v_total * (v_res ->> 'deposit_percent')::numeric / 100, 2), v_total);
  else
    v_fee := least(v_old.reservation_fee, v_total);
  end if;

  begin
    update public.bookings set
      subtotal = v_subtotal, discount = v_discount, total_amount = v_total, reservation_fee = v_fee,
      special_requests = left(coalesce(p_details ->> 'special_requests', special_requests), 1000),
      internal_notes = left(coalesce(p_details ->> 'internal_notes', internal_notes), 4000),
      event_type = coalesce(nullif(left(btrim(p_details ->> 'event_type'), 80), ''), event_type),
      setup_requirements = left(coalesce(p_details ->> 'setup_requirements', setup_requirements), 1000)
    where id = p_booking_id;
    if v_res is not null then
      update public.bookings set
        pool_id = v_pool.id, period_id = (v_res ->> 'period_id')::uuid, package_id = (v_res ->> 'package_id')::uuid,
        booking_date = (v_res ->> 'date')::date, end_date = (v_res ->> 'end_date')::date,
        start_at = (v_res ->> 'start_at')::timestamptz, end_at = (v_res ->> 'end_at')::timestamptz,
        guests = (v_res ->> 'guests')::integer, adults = (v_res ->> 'adults')::integer,
        children = (v_res ->> 'children')::integer, toddlers = (v_res ->> 'toddlers')::integer,
        is_exclusive = v_pool.kind <> 'public_pool', schedule_label = v_res ->> 'label', promo_code = v_res ->> 'promo_code',
        selection = public._clean_selection(p_selection) || jsonb_strip_nulls(jsonb_build_object('promotion_id', v_res ->> 'promotion_id')),
        reminder_sent_at = null
      where id = p_booking_id;
      delete from public.booking_items where booking_id = p_booking_id;
      insert into public.booking_items (booking_id, description, quantity, unit_price, amount)
      select p_booking_id, i ->> 'description', (i ->> 'quantity')::integer, (i ->> 'unit_price')::numeric, (i ->> 'amount')::numeric
      from jsonb_array_elements(v_res -> 'items') i;
    end if;
  exception when exclusion_violation then
    raise exception 'SLOT_TAKEN: this facility is already reserved for the selected time' using errcode = 'P0001';
  end;

  perform public.log_audit('booking.updated', 'bookings', p_booking_id::text, 'Updated booking ' || v_old.reference,
    jsonb_strip_nulls(jsonb_build_object(
      'facility', case when v_res is not null and v_pool.id <> v_old.pool_id then jsonb_build_object('from', v_old.pool_id, 'to', v_pool.id) end,
      'schedule', case when v_res is not null then jsonb_build_object('from', v_old.start_at, 'to', v_res ->> 'start_at', 'label', v_res ->> 'label') end,
      'guests', case when v_res is not null and (v_res ->> 'guests')::integer <> v_old.guests then jsonb_build_object('from', v_old.guests, 'to', v_res ->> 'guests') end,
      'discount', case when v_discount <> v_old.discount then jsonb_build_object('from', v_old.discount, 'to', v_discount) end,
      'total', case when v_total <> v_old.total_amount then jsonb_build_object('from', v_old.total_amount, 'to', v_total) end,
      'reason', p_reason)));
  return jsonb_build_object('total_amount', v_total, 'reservation_fee', v_fee);
end $$;

-- ---------------------------------------------------------------------
-- Guest access: private link, or reference + verification code.
-- Reference + email still works for older bookings, whose references are
-- random. New references are sequential, so an email alone is not enough.
-- ---------------------------------------------------------------------
create or replace function public._guest_booking_id(p_reference text, p_email text, p_token text, p_code text)
returns uuid language sql stable security definer set search_path = public as $$
  select b.id from public.bookings b
  join public.customers c on c.id = b.customer_id
  where b.reference = upper(btrim(p_reference))
    and (
      (p_token is not null and char_length(p_token) = 48 and b.access_token_hash = public.sha256_hex(p_token))
      or (p_code is not null and b.access_code_hash is not null
          and b.access_code_hash = public.sha256_hex(upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))))
      or (p_email is not null and b.access_code_hash is null and lower(c.email) = lower(btrim(p_email)))
      or (auth.uid() is not null and c.user_id = auth.uid())
    )
$$;

create or replace function public.get_guest_booking(p_reference text, p_email text default null, p_token text default null, p_code text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := public._guest_booking_id(p_reference, p_email, p_token, p_code);
  v_result jsonb;
begin
  if v_id is null then
    raise exception 'NOT_FOUND: no booking matches those details' using errcode = 'P0001';
  end if;
  perform public.expire_stale_holds();
  select jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status,
    'booking_date', b.booking_date, 'end_date', b.end_date, 'start_at', b.start_at, 'end_at', b.end_at,
    'guests', b.guests, 'adults', b.adults, 'children', b.children, 'toddlers', b.toddlers,
    'pool', jsonb_build_object('name', p.name, 'slug', p.slug, 'image', p.main_image_url, 'kind', p.kind),
    'period', coalesce(b.schedule_label, bp.name, ''), 'event_type', b.event_type, 'setup_requirements', b.setup_requirements,
    'subtotal', b.subtotal, 'discount', b.discount, 'promo_code', b.promo_code,
    'items', coalesce((select jsonb_agg(jsonb_build_object('description', i.description, 'quantity', i.quantity,
        'unit_price', i.unit_price, 'amount', i.amount) order by i.created_at, i.amount desc) from public.booking_items i where i.booking_id = b.id), '[]'::jsonb),
    'total_amount', b.total_amount, 'reservation_fee', b.reservation_fee,
    'net_paid', bb.net_paid, 'pending_amount', bb.pending_amount, 'balance_due', bb.balance_due,
    'payment_state', bb.payment_state, 'hold_expires_at', b.hold_expires_at,
    'preferred_payment_method', b.preferred_payment_method, 'special_requests', b.special_requests,
    'customer_name', coalesce(b.contact_name, c.full_name), 'customer_email', c.email, 'customer_mobile', c.mobile,
    'cancellation_requested_at', b.cancellation_requested_at, 'cancellation_reason', b.cancellation_reason,
    'created_at', b.created_at,
    -- The QR code appears only once the booking is really confirmed.
    'checkin_token', case when b.status in ('confirmed', 'checked_in', 'completed') then ck.token end,
    'checked_in_at', ck.checked_in_at,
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
  left join public.booking_periods bp on bp.id = b.period_id
  join public.customers c on c.id = b.customer_id
  join public.booking_balances bb on bb.booking_id = b.id
  left join public.booking_checkins ck on ck.booking_id = b.id
  where b.id = v_id;
  return v_result;
end $$;

create or replace function public.guest_request_cancellation(
  p_reference text, p_email text, p_token text, p_reason text, p_code text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_id uuid := public._guest_booking_id(p_reference, p_email, p_token, p_code);
  v_booking public.bookings%rowtype;
  v_allowed boolean := coalesce((public.setting('booking.allow_customer_cancellation') #>> '{}')::boolean, true);
  v_cutoff numeric := public.setting_numeric('booking.cancellation_cutoff_hours', 48);
  v_reason text := left(btrim(coalesce(p_reason, '')), 1000);
  v_unpaid boolean;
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
  v_unpaid := v_booking.status in ('pending', 'awaiting_payment')
     and not exists (select 1 from public.payments where booking_id = v_id and status in ('pending', 'verified'));
  if not v_unpaid and v_booking.start_at < now() + make_interval(hours => v_cutoff::integer) then
    raise exception 'NOT_ALLOWED: cancellations must be requested at least % hours before the booking', v_cutoff using errcode = 'P0001';
  end if;

  -- Unpaid holds are released immediately; anything with money attached goes to staff.
  if v_unpaid then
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

-- Staff can issue a fresh private link and code when a guest loses theirs.
create or replace function public.reissue_guest_access(p_booking_id uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  v_token text := encode(extensions.gen_random_bytes(24), 'hex');
  v_reference text;
begin
  perform public.require_permission('bookings.manage');
  update public.bookings set access_token_hash = public.sha256_hex(v_token),
    access_code_hash = public.sha256_hex(public.access_code_for(v_token))
  where id = p_booking_id returning reference into v_reference;
  if v_reference is null then
    raise exception 'NOT_FOUND: booking not found' using errcode = 'P0001';
  end if;
  perform public.log_audit('booking.access_reissued', 'bookings', p_booking_id::text, 'New guest link and code issued for ' || v_reference, '{}'::jsonb);
  return jsonb_build_object('reference', v_reference, 'access_token', v_token, 'access_code', public.access_code_for(v_token));
end $$;

-- ---------------------------------------------------------------------
-- Staff status changes and QR check-in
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
  elsif p_to = 'checked_in' then
    if not public.has_permission('checkin.manage') then
      perform public.require_permission('bookings.manage');
    end if;
  elsif p_to in ('completed', 'no_show') then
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
      raise exception 'FEE_NOT_PAID: the deposit has not been verified; give an override reason to confirm anyway' using errcode = 'P0001';
    end if;
  end if;
  if p_to = 'checked_in' and public.resort_today() < v_booking.booking_date then
    raise exception 'NOT_ALLOWED: guests can only be checked in on the booking date' using errcode = 'P0001';
  end if;
  if p_to = 'checked_in' and now() > v_booking.end_at then
    raise exception 'NOT_ALLOWED: this booking has already ended' using errcode = 'P0001';
  end if;
  if p_to = 'no_show' and now() < v_booking.start_at then
    raise exception 'NOT_ALLOWED: a booking can only be marked no-show after it starts' using errcode = 'P0001';
  end if;

  perform public._set_booking_status(p_booking_id, p_to, v_reason, null);
  if p_to in ('cancelled', 'rejected') then
    update public.bookings set cancellation_requested_at = null where id = p_booking_id;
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

-- Looks a voucher up by its QR token, or by reference typed by staff.
create or replace function public.lookup_checkin(p_token text default null, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_result jsonb;
begin
  perform public.require_permission('checkin.manage');
  select jsonb_build_object(
    'id', b.id, 'reference', b.reference, 'status', b.status, 'guest', coalesce(b.contact_name, c.full_name), 'mobile', c.mobile,
    'facility', p.name, 'schedule', coalesce(b.schedule_label, bp.name, ''), 'booking_date', b.booking_date, 'end_date', b.end_date,
    'start_at', b.start_at, 'end_at', b.end_at, 'guests', b.guests, 'adults', b.adults, 'children', b.children, 'toddlers', b.toddlers,
    'event_type', b.event_type, 'special_requests', b.special_requests,
    'total_amount', b.total_amount, 'net_paid', public.booking_net_paid(b.id),
    'balance_due', greatest(b.total_amount - public.booking_net_paid(b.id), 0),
    'pending_amount', public.booking_pending_paid(b.id),
    'checked_in_at', ck.checked_in_at, 'checked_in_by', pr.full_name,
    'is_today', public.resort_today() between b.booking_date and coalesce(b.end_date, b.booking_date),
    'can_check_in', b.status = 'confirmed' and public.resort_today() >= b.booking_date and now() <= b.end_at)
  into v_result
  from public.bookings b
  join public.customers c on c.id = b.customer_id
  join public.pools p on p.id = b.pool_id
  left join public.booking_periods bp on bp.id = b.period_id
  left join public.booking_checkins ck on ck.booking_id = b.id
  left join public.profiles pr on pr.id = ck.checked_in_by
  where (p_token is not null and ck.token = p_token) or (p_token is null and b.reference = upper(btrim(p_reference)));
  if v_result is null then
    raise exception 'NOT_FOUND: this code does not match any booking' using errcode = 'P0001';
  end if;
  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- Reminders: bookings starting tomorrow, claimed once (server only)
-- ---------------------------------------------------------------------
create or replace function public.claim_reminders()
returns table (id uuid, reference text, email text, guest text, facility text, schedule text, booking_date date, start_at timestamptz, balance_due numeric)
language plpgsql security definer set search_path = public as $$
begin
  return query
  with due as (
    update public.bookings b set reminder_sent_at = now()
    where b.status = 'confirmed' and b.reminder_sent_at is null and b.booking_date = public.resort_today() + 1
    returning b.*)
  select d.id, d.reference, c.email, coalesce(d.contact_name, c.full_name), p.name, coalesce(d.schedule_label, ''), d.booking_date, d.start_at,
    greatest(d.total_amount - public.booking_net_paid(d.id), 0)
  from due d join public.customers c on c.id = d.customer_id join public.pools p on p.id = d.pool_id
  where c.email is not null;
end $$;
