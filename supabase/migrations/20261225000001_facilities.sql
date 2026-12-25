-- =====================================================================
-- RBD Farm and Resort - 0009 Facilities, packages, schedules, promotions
--
-- Turns the original "whole-pool" catalogue into the resort's six real
-- facilities: public pool, private pool, fishpond, room, event area and
-- front parking. The table keeps its original name (public.pools) so every
-- existing booking, payment, report and audit entry stays valid.
--
-- All prices and capacities inserted here are PROVISIONAL demo values.
-- Existing owner edits are never overwritten: legacy draft pools are
-- archived (not deleted) and settings change only while they still hold
-- the original draft text.
-- =====================================================================

alter type public.booking_status add value if not exists 'expired';
alter type public.payment_method add value if not exists 'maya';

-- ---------------------------------------------------------------------
-- Facility attributes
-- base_price: adult admission (public pool) or nightly rate (room).
--             Private pool and event area are priced through packages.
-- ---------------------------------------------------------------------
alter table public.pools
  add column kind text not null default 'private_pool'
    check (kind in ('public_pool', 'private_pool', 'room', 'event_area', 'fishpond', 'parking')),
  add column deposit_percent numeric(5, 2) check (deposit_percent is null or deposit_percent between 0 and 100),
  add column child_price numeric(12, 2) check (child_price is null or child_price >= 0),
  add column free_child_age smallint not null default 3 check (free_child_age between 0 and 17),
  add column included_guests integer check (included_guests is null or included_guests >= 1),
  add column extra_guest_price numeric(12, 2) not null default 0 check (extra_guest_price >= 0),
  add column extra_hour_price numeric(12, 2) not null default 0 check (extra_hour_price >= 0),
  add column max_extra_hours smallint not null default 0 check (max_extra_hours between 0 and 16),
  add column slot_interval_minutes smallint not null default 60 check (slot_interval_minutes in (15, 30, 60, 120)),
  add column check_in_time time not null default '14:00',
  add column check_out_time time not null default '12:00',
  add column max_nights smallint not null default 14 check (max_nights between 1 and 60),
  add column highlights text[] not null default '{}';

create table public.price_packages (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.pools (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 400),
  duration_minutes integer not null check (duration_minutes between 30 and 1440),
  price numeric(12, 2) not null check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index price_packages_pool_idx on public.price_packages (pool_id, sort_order);
create trigger price_packages_updated_at before update on public.price_packages
  for each row execute function public.set_updated_at();

create table public.facility_addons (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.pools (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  price numeric(12, 2) not null check (price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index facility_addons_pool_idx on public.facility_addons (pool_id, sort_order);
create trigger facility_addons_updated_at before update on public.facility_addons
  for each row execute function public.set_updated_at();

-- Swimming sessions belong to one facility and may have their own capacity.
alter table public.booking_periods
  add column pool_id uuid references public.pools (id) on delete cascade,
  add column capacity integer check (capacity is null or capacity > 0);
create index booking_periods_pool_idx on public.booking_periods (pool_id, sort_order);

-- ---------------------------------------------------------------------
-- Opening schedule: weekly hours plus one-off special dates.
-- close_time <= open_time means closing after midnight.
-- ---------------------------------------------------------------------
create table public.operating_hours (
  pool_id uuid not null references public.pools (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  is_open boolean not null default true,
  open_time time not null default '08:00',
  close_time time not null default '22:00',
  updated_at timestamptz not null default now(),
  primary key (pool_id, day_of_week)
);
create trigger operating_hours_updated_at before update on public.operating_hours
  for each row execute function public.set_updated_at();

create table public.special_dates (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid references public.pools (id) on delete cascade, -- null = whole resort
  special_date date not null,
  is_closed boolean not null default false,
  open_time time,
  close_time time,
  capacity integer check (capacity is null or capacity > 0),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  constraint special_dates_hours check ((open_time is null) = (close_time is null)),
  constraint special_dates_unique unique nulls not distinct (pool_id, special_date)
);
create index special_dates_date_idx on public.special_dates (special_date);

-- ---------------------------------------------------------------------
-- Pricing rules gain a target and a percentage mode
-- ---------------------------------------------------------------------
-- Older rules without a facility were written for whole-pool prices and
-- would misprice admissions and room nights, so they are switched off.
update public.pricing_rules set is_active = false where pool_id is null;
alter table public.pricing_rules
  add column target text not null default 'base' check (target in ('base', 'child', 'extra_hour', 'extra_guest')),
  add column mode text not null default 'fixed' check (mode in ('fixed', 'percent')),
  add column percent numeric(6, 2) check (percent is null or percent between -100 and 500),
  add column package_id uuid references public.price_packages (id) on delete cascade,
  add constraint pricing_rules_mode check (mode = 'fixed' or percent is not null),
  add constraint pricing_rules_scope check (mode = 'percent' or pool_id is not null) not valid;

create table public.promotions (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 300),
  code text unique check (code is null or code ~ '^[A-Z0-9]{3,20}$'), -- null = applied automatically
  pool_id uuid references public.pools (id) on delete cascade,
  kind text not null default 'percent' check (kind in ('percent', 'amount')),
  value numeric(12, 2) not null check (value > 0),
  min_subtotal numeric(12, 2) not null default 0 check (min_subtotal >= 0),
  start_date date,
  end_date date,
  days_of_week smallint[] check (days_of_week is null or days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]),
  max_uses integer check (max_uses is null or max_uses > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint promotions_percent check (kind = 'amount' or value <= 100),
  constraint promotions_dates check (end_date is null or start_date is null or end_date >= start_date)
);
create trigger promotions_updated_at before update on public.promotions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Website content: announcements, testimonials, FAQ, gallery video
-- ---------------------------------------------------------------------
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 120),
  body text not null default '' check (char_length(body) <= 600),
  link text check (link is null or link ~ '^(/|https://)'),
  starts_on date,
  ends_on date,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author text not null check (char_length(author) between 2 and 80),
  quote text not null check (char_length(quote) between 5 and 600),
  detail text not null default '' check (char_length(detail) <= 80),
  is_placeholder boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(question) between 5 and 200),
  answer text not null check (char_length(answer) between 2 and 1500),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
alter table public.gallery_images
  add column video_url text check (video_url is null or video_url ~ '^https://'),
  add column is_concept boolean not null default false;
comment on column public.gallery_images.is_concept is 'True for 3D concept renders shown until real photos are uploaded';

-- ---------------------------------------------------------------------
-- Bookings: per-kind details
-- ---------------------------------------------------------------------
alter table public.customers alter column email drop not null;
create unique index customers_mobile_only_uidx on public.customers (mobile) where email is null;

alter table public.bookings
  alter column period_id drop not null,
  add column end_date date,
  add column package_id uuid references public.price_packages (id) on delete set null,
  add column adults integer not null default 0 check (adults >= 0),
  add column children integer not null default 0 check (children >= 0),
  add column toddlers integer not null default 0 check (toddlers >= 0),
  add column is_exclusive boolean not null default true,
  add column schedule_label text,
  add column contact_name text check (char_length(contact_name) <= 120),
  add column event_type text check (char_length(event_type) <= 80),
  add column setup_requirements text not null default '' check (char_length(setup_requirements) <= 1000),
  add column promo_code text,
  add column selection jsonb not null default '{}'::jsonb,
  add column access_code_hash text,
  add column reminder_sent_at timestamptz;
update public.bookings set adults = guests where adults = 0;

alter table public.bookings drop constraint bookings_reference_check;
alter table public.bookings add constraint bookings_reference_check
  check (reference ~ '^RBD-([A-Z0-9]{8}|[0-9]{4}-[0-9]{6})$');

-- Exclusive facilities (private pool, room, event area) can never overlap.
-- Public pool bookings share a session and are limited by capacity instead.
alter table public.bookings drop constraint bookings_no_overlap;
alter table public.bookings add constraint bookings_no_overlap exclude using gist (
  pool_id with =,
  tstzrange(start_at, end_at, '[)') with &&
) where (is_exclusive and status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed'));
create index bookings_pool_time_idx on public.bookings using gist (pool_id, tstzrange(start_at, end_at, '[)'));

-- Yearly booking numbers: RBD-2026-000001
create table public.booking_counters (
  year integer primary key,
  last_number integer not null default 0
);

-- QR check-in tokens. Random, unrelated to the reference, readable only
-- through SECURITY DEFINER functions.
create table public.booking_checkins (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  checked_in_at timestamptz,
  checked_in_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
insert into public.booking_checkins (booking_id, checked_in_at)
select id, checked_in_at from public.bookings on conflict do nothing;

-- Payment-gateway webhooks (e.g. PayMongo): one row per provider event, so a
-- repeated delivery can never be processed twice.
create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (char_length(provider) <= 40),
  event_id text not null check (char_length(event_id) <= 120),
  event_type text not null check (char_length(event_type) <= 120),
  payload jsonb not null,
  received_at timestamptz not null default now(),
  unique (provider, event_id)
);

-- ---------------------------------------------------------------------
-- Audit triggers for new configuration tables
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['price_packages', 'facility_addons', 'special_dates', 'promotions', 'announcements',
                           'testimonials', 'faqs'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I
                    for each row execute function public.audit_row_change()', t, t);
  end loop;
end $$;
create or replace function public.audit_operating_hours()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if to_jsonb(new) - 'updated_at' is distinct from to_jsonb(old) - 'updated_at' then
    perform public.log_audit('update', 'operating_hours', new.pool_id::text, 'Update operating hours',
      jsonb_build_object('day', new.day_of_week, 'from', to_jsonb(old), 'to', to_jsonb(new)));
  end if;
  return new;
end $$;
create trigger operating_hours_audit after update on public.operating_hours
  for each row execute function public.audit_operating_hours();

-- ---------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['price_packages', 'facility_addons', 'operating_hours', 'special_dates', 'promotions',
                           'announcements', 'testimonials', 'faqs', 'booking_counters', 'booking_checkins', 'payment_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  -- Catalogue tables: public reads active rows, pool managers write.
  foreach t in array array['price_packages', 'facility_addons'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (is_active or public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.has_permission(''pools.manage'')) with check (public.has_permission(''pools.manage''))', t || '_write', t);
  end loop;
  foreach t in array array['operating_hours', 'special_dates'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.has_permission(''pools.manage'')) with check (public.has_permission(''pools.manage''))', t || '_write', t);
  end loop;
  foreach t in array array['announcements', 'testimonials', 'faqs'] loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('grant insert, update, delete on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (is_active or public.is_staff())', t || '_select', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.has_permission(''content.manage'')) with check (public.has_permission(''content.manage''))', t || '_write', t);
  end loop;
end $$;
-- Promo codes stay private: the public sees automatic promotions only.
grant select on public.promotions to anon, authenticated;
grant insert, update, delete on public.promotions to authenticated;
create policy promotions_select on public.promotions for select to anon, authenticated
  using ((is_active and code is null) or public.is_staff());
create policy promotions_write on public.promotions for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

-- ---------------------------------------------------------------------
-- Roles: OWNER (super_admin), ADMIN (manager), STAFF (staff).
-- Receptionist and cashier remain as narrower, optional roles.
-- ---------------------------------------------------------------------
insert into public.permissions (key, module, description) values
  ('checkin.manage', 'bookings', 'Scan vouchers and check guests in')
on conflict (key) do nothing;
insert into public.role_permissions (role, permission_key) values
  ('super_admin', 'checkin.manage'), ('manager', 'checkin.manage'), ('receptionist', 'checkin.manage'), ('staff', 'checkin.manage'),
  ('manager', 'payments.record'), ('manager', 'payments.verify'), ('manager', 'refunds.manage'), ('manager', 'reports.financial'),
  ('staff', 'bookings.manage'), ('staff', 'customers.view')
on conflict do nothing;

-- ---------------------------------------------------------------------
-- The six facilities (provisional values, editable in Admin > Facilities)
-- ---------------------------------------------------------------------
update public.pools set is_archived = true, is_published = false, is_active = false
where slug in ('pool-1', 'pool-2', 'pool-3');
update public.booking_periods set is_active = false where pool_id is null;
update public.facilities set is_active = false where kind = 'cottage';
update public.amenities set is_active = false where name in ('Free Cottages', 'Picnic Tables');

insert into public.pools (slug, name, kind, short_description, description, capacity_min, capacity_max, depth_label, base_price,
  child_price, included_guests, extra_guest_price, extra_hour_price, max_extra_hours, main_image_url, is_active, is_published, sort_order, highlights) values
  ('public-pool', 'Public Pool', 'public_pool',
   'Our big, sunlit main pool. Come for a session, stay for the breeze.',
   'The largest pool at the resort and the heart of the grounds. Book individual admission for the session you like. Every visit includes time at the fishpond.',
   1, 100, '', 150, 100, null, 0, 0, 0, '/images/facilities/public-pool.webp', true, true, 1,
   array['Individual admission', 'Three daily sessions', 'Fishpond visit included', 'Children 3 and below swim free']),
  ('private-pool', 'Private Pool', 'private_pool',
   'A smaller pool, reserved for your group alone.',
   'Close the gate and the pool is yours. Choose a three or six hour package and your own start time. Only one group is booked at a time.',
   1, 20, '', 2500, null, null, 0, 700, 4, '/images/facilities/private-pool.webp', true, true, 2,
   array['One group at a time', 'Pick your own start time', 'Add extra hours', 'Fishpond visit included']),
  ('room', 'Room Unit', 'room',
   'One quiet room among the trees, for guests who want to stay the night.',
   'The resort has a single room unit, so an overnight stay feels like having the grounds to yourself. Good for two guests, with space for additional guests on request.',
   1, 4, '', 1800, null, 2, 300, 0, 0, '/images/facilities/room.webp', true, true, 3,
   array['Good for 2 guests', 'Extra guests welcome', 'Check in from 2:00 PM', 'Fishpond visit included']),
  ('events', 'Event Area', 'event_area',
   'An open pavilion for birthdays, reunions and private gatherings.',
   'A covered pavilion on the lawn for the days worth gathering for. Tell us your occasion, your headcount and how you would like it set up.',
   1, 80, '', 3500, null, null, 0, 700, 6, '/images/facilities/events.webp', true, true, 4,
   array['Birthdays and reunions', 'Four hours included', 'Add extra hours', 'Tell us your setup']),
  ('fishpond', 'Fishpond', 'fishpond',
   'Watch the fish glide under the lilies. Included with every visit.',
   'A natural pond edged with rocks and tropical plants. It is included with every resort visit, so there is nothing to book.',
   1, 100, '', 0, null, null, 0, 0, 0, '/images/facilities/fishpond.webp', true, true, 5,
   array['Included with your visit', 'No booking needed']),
  ('parking', 'Front Parking', 'parking',
   'Free parking at the front entrance for resort guests.',
   'Parking is right at the front gate. It is free for resort guests, subject to available space.',
   1, 20, '', 0, null, null, 0, 0, 0, '/images/facilities/parking.webp', true, true, 6,
   array['Free for resort guests', 'At the front entrance', 'Subject to available space'])
on conflict (slug) do nothing;

insert into public.booking_periods (pool_id, name, kind, start_time, end_time, sort_order)
select p.id, v.name, 'slot', v.s::time, v.e::time, v.o
from public.pools p cross join (values
  ('Morning Session', '08:00', '12:00', 1), ('Afternoon Session', '13:00', '17:00', 2), ('Evening Session', '18:00', '22:00', 3)
) as v(name, s, e, o)
where p.slug = 'public-pool' and not exists (select 1 from public.booking_periods b where b.pool_id = p.id);

insert into public.price_packages (pool_id, name, description, duration_minutes, price, sort_order)
select p.id, v.name, v.descr, v.mins, v.price, v.o
from (values
  ('private-pool', 'Private Basic', 'Three hours of private swimming for your group.', 180, 2500, 1),
  ('private-pool', 'Private Extended', 'Six hours, for a slower day by the water.', 360, 4500, 2),
  ('events', 'Standard Event Area', 'Four hours in the pavilion for your gathering.', 240, 3500, 1)
) as v(slug, name, descr, mins, price, o)
join public.pools p on p.slug = v.slug
where not exists (select 1 from public.price_packages x where x.pool_id = p.id and x.name = v.name);

insert into public.operating_hours (pool_id, day_of_week)
select p.id, d from public.pools p cross join generate_series(0, 6) d
on conflict do nothing;

-- ---------------------------------------------------------------------
-- Settings: new keys, and refreshed wording only where the draft is untouched
-- ---------------------------------------------------------------------
insert into public.website_settings (key, value, category, is_public, description) values
  ('booking.deposit_percent', '30', 'booking', true, 'Default deposit as a percentage of the total (provisional)'),
  ('booking.cash_hold_hours', '24', 'booking', true, 'Hours a pay-at-the-resort request is held before staff must confirm it'),
  ('booking.maya', '{"account_name": "", "account_number": "", "qr_image_url": null}', 'booking', true, 'Maya receiving account'),
  ('booking.bank', '{"bank_name": "", "account_name": "", "account_number": "", "qr_image_url": null}', 'booking', true, 'Bank account for transfers'),
  ('booking.payment_note', '""', 'booking', true, 'Extra payment instructions shown to guests'),
  ('pricing.provisional', 'true', 'booking', true, 'Shows a "provisional rates" note until the owner confirms prices'),
  ('resort.map_coordinates', '{"lat": null, "lng": null}', 'content', true, 'Map coordinates of the resort')
on conflict (key) do nothing;

update public.website_settings s set value = v.new::jsonb
from (values
  ('resort.name', '"RBD Farms Resort & Leisure"', '"RBD Farm and Resort"'),
  ('resort.tagline', '"Private pools, open skies, and time together."', '"Relax. Breathe. Discover."'),
  ('resort.footer_text', '"A private pool resort for families, friends and celebrations."', '"Swim, stay and celebrate in the quiet of the farm."'),
  ('hero.heading', '"Your Perfect Getaway Awaits"', '"Your escape into nature."'),
  ('hero.description', '"Reserve a private pool for your family day, birthday or barkada weekend. Clean water, shaded cottages and plenty of room to celebrate."', '"Swim. Relax. Celebrate. Create memories."'),
  ('hero.image_url', '"/images/hero.svg"', '"/images/facilities/resort.webp"'),
  ('booking.info', '"Choose a pool and date, pay the reservation fee through GCash, and upload your proof of payment. We will confirm once the payment is verified."', '"Choose a facility and a date, pay the deposit, and upload your proof of payment. We confirm your booking once the payment is verified."'),
  ('booking.terms', '"The reservation fee secures your date and is deducted from your total. The remaining balance is settled at the resort on the day of your booking. Guests must follow pool safety rules and the stated guest limit."', '"The deposit secures your date and is deducted from your total. The remaining balance is settled at the resort on the day of your booking. Guests must follow the safety rules and the stated guest limit."'),
  ('booking.cancellation_policy', '"The reservation fee is non-refundable (historical policy; please confirm). Unpaid reservations are released automatically when the payment window ends. Contact the resort to reschedule."', '"The deposit is non-refundable (draft policy, to be confirmed by the resort). Unpaid reservations are released automatically when the payment window ends. Contact the resort to reschedule."'),
  ('resort.operating_hours', '"7:00 AM – 12:00 MN (historical; please confirm)"', '"8:00 AM to 10:00 PM daily (to be confirmed)"')
) as v(key, old, new)
where s.key = v.key and s.value = v.old::jsonb;

insert into public.gallery_albums (name, slug, sort_order) values
  ('Pools', 'pools', 1), ('Resort Grounds', 'grounds', 2), ('Facilities', 'facilities', 3), ('Events', 'events', 4)
on conflict do nothing;
-- Old illustrations make way for 3D concept renders.
update public.gallery_images set is_active = false where image_url like '/images/pools/%' or image_url = '/images/hero.svg';
insert into public.gallery_images (album_id, image_url, caption, is_featured, is_concept, sort_order)
select a.id, v.url, v.caption, v.featured, true, v.sort
from (values
  ('grounds', '/images/facilities/resort.webp', 'The resort from above', true, 1),
  ('pools', '/images/facilities/public-pool.webp', 'Public pool', true, 2),
  ('pools', '/images/facilities/private-pool.webp', 'Private pool', true, 3),
  ('grounds', '/images/facilities/fishpond.webp', 'Fishpond', true, 4),
  ('facilities', '/images/facilities/room.webp', 'Room unit', true, 5),
  ('events', '/images/facilities/events.webp', 'Event area', false, 6),
  ('facilities', '/images/facilities/parking.webp', 'Front parking', false, 7),
  ('grounds', '/images/facilities/sunset.webp', 'Golden hour at the pools', false, 8)
) as v(album, url, caption, featured, sort)
join public.gallery_albums a on a.slug = v.album
where not exists (select 1 from public.gallery_images g where g.image_url = v.url);

insert into public.testimonials (author, quote, is_placeholder, sort_order) values
  ('Guest name', 'This space is reserved for a real guest review. Add one in Admin, Website Content, Reviews.', true, 1),
  ('Guest name', 'Another review will appear here once your first guests share their stories.', true, 2);

insert into public.faqs (question, answer, sort_order) values
  ('Do I need an account to book?', 'No. Book as a guest and keep your booking reference and verification code. You can open your booking anytime from My Bookings.', 1),
  ('When is my booking confirmed?', 'Your booking is confirmed after our staff verify your deposit. Uploading a screenshot sends it for checking; it does not confirm the booking by itself.', 2),
  ('Is the fishpond included?', 'Yes. A visit to the fishpond is included with every booking.', 3),
  ('Where do I park?', 'Parking is at the front entrance. It is free for resort guests, subject to available space.', 4),
  ('Can I pay at the resort?', 'You can choose to pay at the resort. We hold your slot for a limited time while our team confirms your request.', 5);

insert into public.setup_items (key, label, description, link, sort_order) values
  ('provisional_rates', 'Confirm all rates and capacities', 'Every price and guest limit is a demo value. Review each facility, then turn off the provisional note in Settings.', '/admin/pools', 0),
  ('testimonials', 'Replace the placeholder reviews', 'The home page shows clearly marked placeholders until you add real reviews.', '/admin/content?tab=reviews', 9)
on conflict (key) do nothing;
update public.setup_items set label = 'Confirm facilities, sessions and packages',
  description = 'Check descriptions, sessions, opening hours, packages and guest limits for all six facilities.' where key = 'pools';
update public.setup_items set label = 'Confirm the deposit and policies',
  description = 'The provisional deposit is 30%. Review the terms and cancellation policy.' where key = 'reservation_fee';
update public.setup_items set label = 'Add GCash, Maya or bank details',
  description = 'Guests can pay online only after a receiving account is set.' where key = 'gcash';
update public.setup_items set label = 'Confirm opening hours',
  description = 'Provisional hours are 8:00 AM to 10:00 PM. Edit them per facility.' where key = 'operating_hours';
update public.setup_items set description = 'Replace the 3D concept renders with real photos of the resort.' where key = 'photos';
