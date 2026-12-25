-- =====================================================================
-- RBD Farm and Resort - 0012 Official prices
--
--   Private Pool   4,500 for an exclusive reservation, good for 10-15 guests
--   Public Pool    9,000 for the whole pool, good for 20-30 guests
--   Walk-in        100 entrance per person, only while the public pool has
--                  no exclusive reservation; cottages 500 each, optional
--
-- The public pool can now be booked two ways. A selection with a package_id
-- reserves the whole pool; one with a period_id is a walk-in visit. Entrance
-- and cottage fees exist only on walk-in visits.
--
-- A package of 1440 minutes covers the whole opening day.
-- Demo prices are removed. A room or event area without a price stays on the
-- website but can't be booked until the owner enters one.
-- =====================================================================

alter table public.pools
  add column cottage_price numeric(12, 2) not null default 0 check (cottage_price >= 0),
  add column cottage_count integer not null default 0 check (cottage_count between 0 and 200);

alter table public.price_packages
  add column min_guests integer check (min_guests is null or min_guests >= 1),
  add column max_guests integer check (max_guests is null or max_guests between 1 and 500),
  add constraint price_packages_guests check (min_guests is null or max_guests is null or max_guests >= min_guests);

alter table public.bookings
  add column cottages integer not null default 0 check (cottages >= 0);

-- Whether a booking takes the whole facility, and how many cottages it uses,
-- follow from what was booked. Fires when a schedule is written, so deleting a
-- package later never changes an old booking.
create or replace function public._booking_shape()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select kind from public.pools where id = new.pool_id) = 'public_pool' then
    new.is_exclusive := new.package_id is not null;
    new.cottages := case when new.is_exclusive then 0 else coalesce((new.selection ->> 'cottages')::integer, 0) end;
  else
    new.cottages := 0;
  end if;
  return new;
end $$;
create trigger bookings_shape before insert or update of is_exclusive on public.bookings
  for each row execute function public._booking_shape();

create or replace function public._cottages_booked(p_pool_id uuid, p_start timestamptz, p_end timestamptz, p_exclude uuid default null)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(b.cottages), 0)::integer from public.bookings b
  where b.pool_id = p_pool_id and b.id is distinct from p_exclude
    and b.status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed')
    and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_start, p_end, '[)')
$$;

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
    -- A new fixed entrance fee must never become the price of the whole public pool.
    and (p_package_id is null or pr.package_id is not null or pr.mode = 'percent'
         or (select k.kind from public.pools k where k.id = p_pool_id) <> 'public_pool')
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

-- Validates a selection and works out times, items, discount and deposit.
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
  v_cottages integer; v_max integer; v_exclusive boolean;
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
    v_cottages := coalesce((p_sel ->> 'cottages')::integer, 0);
    v_addon_ids := array(select distinct x::uuid from jsonb_array_elements_text(coalesce(nullif(p_sel -> 'addon_ids', 'null'::jsonb), '[]'::jsonb)) x);
  exception when others then
    raise exception 'INVALID_INPUT: some booking details are invalid' using errcode = 'P0001';
  end;
  if v_date is null then
    raise exception 'INVALID_INPUT: choose a date' using errcode = 'P0001';
  end if;
  if least(v_adults, v_children, v_toddlers, v_extra, v_cottages) < 0 or greatest(v_adults, v_children, v_toddlers) > 500 then
    raise exception 'INVALID_INPUT: guest numbers are invalid' using errcode = 'P0001';
  end if;
  v_guests := v_adults + v_children + v_toddlers;
  if v_guests < 1 then
    raise exception 'INVALID_INPUT: add at least one guest' using errcode = 'P0001';
  end if;
  if v_adults < 1 then
    raise exception 'INVALID_INPUT: at least one adult must accompany the group' using errcode = 'P0001';
  end if;

  -- A package reserves the whole facility; the public pool can also be visited by the session.
  v_exclusive := p_pool.kind in ('private_pool', 'event_area') or (p_pool.kind = 'public_pool' and nullif(p_sel ->> 'package_id', '') is not null);
  if v_exclusive then
    select * into v_package from public.price_packages pk
    where pk.id = nullif(p_sel ->> 'package_id', '')::uuid and pk.pool_id = p_pool.id and pk.is_active;
    if not found then
      raise exception 'INVALID_INPUT: choose a package' using errcode = 'P0001';
    end if;
  end if;
  v_max := coalesce(v_package.max_guests, p_pool.capacity_max);
  if v_guests > v_max then
    raise exception 'CAPACITY_EXCEEDED: % allows at most % guests', p_pool.name, v_max using errcode = 'P0001';
  end if;
  if v_cottages > 0 and (v_exclusive or p_pool.kind <> 'public_pool') then
    raise exception 'INVALID_INPUT: cottages are rented by walk-in guests only' using errcode = 'P0001';
  end if;

  if p_pool.kind = 'public_pool' and not v_exclusive then
    select * into v_period from public.booking_periods bp
    where bp.id = nullif(p_sel ->> 'period_id', '')::uuid and bp.pool_id = p_pool.id and bp.is_active;
    if not found then
      raise exception 'INVALID_PERIOD: choose a swimming session' using errcode = 'P0001';
    end if;
    select pb.start_at, pb.end_at into v_start, v_end from public.period_bounds(v_date, v_period.id) pb;
    v_end_date := v_date;
    v_label := v_period.name;
    -- "Free up to age 0" means everyone pays the entrance.
    if p_pool.free_child_age = 0 then
      v_children := v_children + v_toddlers;
      v_toddlers := 0;
    end if;
    if p_pool.child_price is null then
      v_items := v_items || public._item('Walk-in entrance', v_adults + v_children, public._unit_rate(p_pool.id, v_date, 'base', p_pool.base_price, v_period.id));
    else
      v_items := v_items || public._item('Walk-in entrance, adult', v_adults, public._unit_rate(p_pool.id, v_date, 'base', p_pool.base_price, v_period.id));
      if v_children > 0 then
        v_items := v_items || public._item('Walk-in entrance, child', v_children, public._unit_rate(p_pool.id, v_date, 'child', p_pool.child_price, v_period.id));
      end if;
    end if;
    if v_toddlers > 0 then
      v_items := v_items || public._item('Child aged ' || p_pool.free_child_age || ' and below (free)', v_toddlers, 0);
    end if;
    if v_cottages > p_pool.cottage_count then
      raise exception 'INVALID_INPUT: %', case when p_pool.cottage_count = 0 then 'cottages are not offered right now'
        else 'the resort has ' || p_pool.cottage_count || ' cottage(s) to rent' end using errcode = 'P0001';
    end if;
    if v_cottages > 0 then
      v_items := v_items || public._item('Cottage', v_cottages, p_pool.cottage_price);
    end if;

  elsif v_exclusive then
    if v_package.duration_minutes < 1440 and coalesce(p_sel ->> 'start_time', '') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
      raise exception 'INVALID_INPUT: choose a start time' using errcode = 'P0001';
    end if;
    if v_extra > p_pool.max_extra_hours then
      raise exception 'INVALID_INPUT: up to % extra hours can be added', p_pool.max_extra_hours using errcode = 'P0001';
    end if;
    if v_package.duration_minutes = 1440 then
      -- The whole opening day, whatever the hours are on that date.
      select * into v_win from public._day_window(p_pool.id, v_date);
      v_extra := 0;
      v_start := v_win.open_at;
      v_end := v_win.close_at;
      v_label := v_package.name || ' · Whole day';
    else
      v_time := (p_sel ->> 'start_time')::time;
      v_start := (v_date + v_time) at time zone v_tz;
      v_end := v_start + make_interval(mins => v_package.duration_minutes + v_extra * 60);
      v_label := v_package.name || ' · ' || trim(to_char((v_package.duration_minutes + v_extra * 60) / 60.0, 'FM990.#'), '.') || ' hours';
    end if;
    v_end_date := v_date;
    v_items := v_items || public._item(v_package.name, 1, public._unit_rate(p_pool.id, v_date, 'base', v_package.price, null, v_package.id));
    if v_extra > 0 then
      v_items := v_items || public._item('Additional hour', v_extra, public._unit_rate(p_pool.id, v_date, 'extra_hour', p_pool.extra_hour_price, null, v_package.id));
    end if;
    if p_pool.included_guests is not null and p_pool.extra_guest_price > 0 and v_adults + v_children > p_pool.included_guests then
      v_items := v_items || public._item('Additional guest', v_adults + v_children - p_pool.included_guests,
        public._unit_rate(p_pool.id, v_date, 'extra_guest', p_pool.extra_guest_price, null, v_package.id));
    end if;

  elsif p_pool.kind = 'room' then
    if p_pool.base_price = 0 then
      raise exception 'NOT_BOOKABLE: the rate for % is not set yet. Please contact the resort', p_pool.name using errcode = 'P0001';
    end if;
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
      if v_exclusive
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
    'cottages', v_cottages, 'exclusive', v_exclusive or p_pool.kind = 'room',
    'items', v_items, 'subtotal', v_subtotal, 'discount', v_discount, 'total', v_total,
    'promotion_id', v_promo.id, 'promo_name', v_promo.name, 'promo_code', v_promo.code,
    'deposit_percent', v_pct, 'deposit', v_deposit, 'balance', v_total - v_deposit);
end $$;

-- Raises when the resolved time can't be booked. A whole-pool reservation and
-- walk-in guests keep each other out. Callers that write hold the facility's row lock.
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
  if public._is_taken(p_pool.id, v_start, v_end, p_exclude) then
    raise exception 'SLOT_TAKEN: % is already reserved for the selected time', p_pool.name using errcode = 'P0001';
  end if;
  if p_pool.kind = 'public_pool' and (p_res ->> 'exclusive')::boolean then
    if public._guests_booked(p_pool.id, v_start, v_end, p_exclude) > 0 then
      raise exception 'SLOT_TAKEN: walk-in guests are already booked, so the whole pool can''t be reserved on this date' using errcode = 'P0001';
    end if;
  elsif p_pool.kind = 'public_pool' then
    v_capacity := least(p_pool.capacity_max, coalesce(
      (select w.capacity from public._day_window(p_pool.id, (p_res ->> 'date')::date) w),
      (select bp.capacity from public.booking_periods bp where bp.id = (p_res ->> 'period_id')::uuid), p_pool.capacity_max));
    v_left := v_capacity - public._guests_booked(p_pool.id, v_start, v_end, p_exclude);
    if v_left < (p_res ->> 'guests')::integer then
      raise exception 'SLOT_TAKEN: %', case when v_left <= 0 then 'this session is fully booked'
        else 'only ' || v_left || ' place(s) left in this session' end using errcode = 'P0001';
    end if;
    v_left := p_pool.cottage_count - public._cottages_booked(p_pool.id, v_start, v_end, p_exclude);
    if v_left < (p_res ->> 'cottages')::integer then
      raise exception 'SLOT_TAKEN: %', case when v_left <= 0 then 'all cottages are taken for this session'
        else 'only ' || v_left || ' cottage(s) left in this session' end using errcode = 'P0001';
    end if;
  end if;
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
  if p_minutes = 1440 then
    -- Whole opening day: one slot. Staff can still add it while the day is running.
    return query select v_win.open_at, v_win.close_at,
      case when (case when p_staff then v_win.close_at else v_win.open_at - v_notice end) <= now() then 'past'
           when public._is_blocked(p_pool.id, v_win.open_at, v_win.close_at) then 'closed'
           when public._is_taken(p_pool.id, v_win.open_at, v_win.close_at, p_exclude)
             or (p_pool.kind = 'public_pool' and public._guests_booked(p_pool.id, v_win.open_at, v_win.close_at, p_exclude) > 0) then 'booked'
           else 'available' end;
    return;
  end if;
  return query
  select s, s + make_interval(mins => p_minutes),
    case when s <= now() + (case when p_staff then interval '0' else v_notice end) then 'past'
         when public._is_blocked(p_pool.id, s, s + make_interval(mins => p_minutes)) then 'closed'
         when public._is_taken(p_pool.id, s, s + make_interval(mins => p_minutes), p_exclude)
           or (p_pool.kind = 'public_pool' and public._guests_booked(p_pool.id, s, s + make_interval(mins => p_minutes), p_exclude) > 0) then 'booked'
         else 'available' end
  from generate_series(v_win.open_at, v_win.close_at - make_interval(mins => p_minutes), make_interval(mins => p_pool.slot_interval_minutes)) s;
end $$;

-- Walk-in sessions. "reserved" means a group has the whole pool.
create or replace function public._sessions(p_pool public.pools, p_date date, p_staff boolean default false, p_exclude uuid default null)
returns table (period_id uuid, name text, start_at timestamptz, end_at timestamptz, capacity integer, remaining integer, status text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_win record;
  v_notice interval := make_interval(hours => public.setting_numeric('booking.min_notice_hours', 2)::integer);
begin
  select * into v_win from public._day_window(p_pool.id, p_date);
  return query
  select bp.id, bp.name, pb.start_at, pb.end_at, c.cap, case when x.taken then 0 else greatest(c.cap - g.n, 0) end,
    case when not v_win.is_open or pb.start_at < v_win.open_at or pb.end_at > v_win.close_at then 'closed'
         when pb.start_at <= now() + (case when p_staff then interval '0' else v_notice end) then 'past'
         when public._is_blocked(p_pool.id, pb.start_at, pb.end_at) then 'closed'
         when x.taken then 'reserved'
         when c.cap - g.n <= 0 then 'full'
         when (c.cap - g.n)::numeric / c.cap <= 0.2 then 'limited'
         else 'available' end
  from public.booking_periods bp
  cross join lateral public.period_bounds(p_date, bp.id) pb
  cross join lateral (select least(p_pool.capacity_max, coalesce(v_win.capacity, bp.capacity, p_pool.capacity_max)) as cap) c
  cross join lateral (select public._guests_booked(p_pool.id, pb.start_at, pb.end_at, p_exclude) as n) g
  cross join lateral (select public._is_taken(p_pool.id, pb.start_at, pb.end_at, p_exclude) as taken) x
  where bp.pool_id = p_pool.id and bp.is_active
  order by bp.sort_order, bp.start_time;
end $$;

-- One status per day: available | limited | full | closed | past.
-- p_exclusive asks about the whole public pool instead of walk-in places.
drop function public.get_facility_calendar(uuid, date, date, boolean);
create or replace function public.get_facility_calendar(p_pool_id uuid, p_from date, p_to date, p_staff boolean default false, p_exclusive boolean default false)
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
    elsif v_pool.kind = 'public_pool' and not p_exclusive then
      select case
          when bool_or(s.status = 'available') then 'available'
          when bool_or(s.status = 'limited') then 'limited'
          when bool_or(s.status in ('full', 'reserved')) then 'full'
          when bool_or(s.status = 'past') then 'past'
          else 'closed' end,
        max(s.remaining) filter (where s.status in ('available', 'limited'))
      into status, remaining from public._sessions(v_pool, day, p_staff) s;
    elsif v_pool.kind = 'room' then
      select * into v_win from public._day_window(p_pool_id, day);
      status := case
        when not v_win.is_open or v_pool.base_price = 0 then 'closed'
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
    'slots', case when v_pool.kind in ('private_pool', 'event_area', 'public_pool') and p_minutes between 30 and 1440 then coalesce((
      select jsonb_agg(jsonb_build_object('start_at', s.start_at, 'end_at', s.end_at, 'status', s.status) order by s.start_at)
      from public._start_slots(v_pool, p_date, p_minutes, p_staff, case when p_staff then p_exclude end) s), '[]'::jsonb) end);
end $$;

-- Keeps only known selection keys, so free-form input is never stored.
create or replace function public._clean_selection(p_sel jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(coalesce(p_sel, '{}'::jsonb))
  where key in ('date', 'end_date', 'period_id', 'package_id', 'start_time', 'extra_hours', 'adults', 'children', 'toddlers', 'addon_ids', 'cottages', 'promo_code')
    and value <> 'null'::jsonb and pg_column_size(value) < 2000
$$;


revoke execute on function public._booking_shape(), public._cottages_booked(uuid, timestamptz, timestamptz, uuid),
  public.get_facility_calendar(uuid, date, date, boolean, boolean) from public, anon, authenticated;
grant execute on function public._cottages_booked(uuid, timestamptz, timestamptz, uuid) to service_role;
grant execute on function public.get_facility_calendar(uuid, date, date, boolean, boolean) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Official prices. Bookings already made keep the price they were given.
-- ---------------------------------------------------------------------
delete from public.price_packages k using public.pools p
where p.id = k.pool_id and ((p.slug = 'private-pool' and k.name in ('Private Basic', 'Private Extended'))
  or (p.slug = 'events' and k.name = 'Standard Event Area' and k.price = 3500));

insert into public.price_packages (pool_id, name, description, duration_minutes, price, min_guests, max_guests, sort_order)
select p.id, v.name, v.descr, 1440, v.price, v.lo, v.hi, 1
from (values
  ('private-pool', 'Exclusive reservation', 'The private pool for your group alone.', 4500, null::integer, null::integer),
  ('public-pool', 'Exclusive whole pool', 'The whole public pool for your group. No entrance or cottage fees.', 9000, 20, 30)
) as v(slug, name, descr, price, lo, hi)
join public.pools p on p.slug = v.slug;

update public.pools set capacity_min = 10, capacity_max = 15, base_price = 0, extra_hour_price = 0, max_extra_hours = 0
where slug = 'private-pool';
-- The cottage count is read from the site plan; the owner confirms it.
update public.pools set base_price = 100, child_price = null, free_child_age = 0, cottage_price = 500, cottage_count = 7
where slug = 'public-pool';
update public.pools set base_price = 0 where (slug = 'room' and base_price = 1800) or (slug = 'events' and base_price = 3500);
update public.pools set extra_guest_price = 0 where slug = 'room' and extra_guest_price = 300;
update public.pools set extra_hour_price = 0, max_extra_hours = 0 where slug = 'events' and extra_hour_price = 700;

-- Wording that described the demo prices, only where it is still the original.
update public.pools set
  short_description = 'Our big, sunlit main pool. Reserve all of it, or walk in for a swim.',
  description = 'The largest pool at the resort and the heart of the grounds. Reserve the whole pool for your group, or walk in and pay the entrance on days it is not reserved. Walk-in guests can also rent a cottage.'
where slug = 'public-pool' and description like 'The largest pool at the resort and the heart of the grounds. Book individual admission%';
update public.pools set highlights = array['Whole pool for 20 to 30 guests', 'Walk-ins welcome when it is not reserved', 'Cottages for rent for walk-in guests', 'Fishpond visit included']
where slug = 'public-pool' and 'Children 3 and below swim free' = any (highlights);
update public.pools set description = 'Close the gate and the pool is yours for the day. Good for 10 to 15 guests, and only one group is booked at a time.'
where slug = 'private-pool' and description like '%Choose a three or six hour package%';
update public.pools set highlights = array['One group at a time', 'Good for 10 to 15 guests', 'Yours for the whole day', 'Fishpond visit included']
where slug = 'private-pool' and 'Add extra hours' = any (highlights);
update public.pools set highlights = array['Birthdays and reunions', 'Up to 80 guests', 'Tell us your setup']
where slug = 'events' and 'Four hours included' = any (highlights);

-- The first draft's Pool 1, 2 and 3 are gone for good, unless a real booking still points to one.
delete from public.pools p where p.slug in ('pool-1', 'pool-2', 'pool-3')
  and not exists (select 1 from public.bookings b where b.pool_id = p.id);

update public.website_settings set value = 'false' where key = 'pricing.provisional';
update public.setup_items set label = 'Set the room and event area rates',
  description = 'The pools use the official prices. The room and event area can be booked online once you enter a rate. Check the number of cottages too.' where key = 'provisional_rates';
