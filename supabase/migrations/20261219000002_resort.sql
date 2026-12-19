-- =====================================================================
-- RBD Farms Resort - 0002 Resort catalogue, website content, settings
-- =====================================================================

-- ---------------------------------------------------------------------
-- Settings: key/value with a visibility flag. Public keys are readable
-- by anonymous visitors; everything else is staff-only.
-- ---------------------------------------------------------------------
create table public.website_settings (
  key text primary key check (key ~ '^[a-z0-9_.]+$'),
  value jsonb not null,
  category text not null check (category in ('content', 'booking', 'system')),
  is_public boolean not null default false,
  description text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger website_settings_updated_at before update on public.website_settings
  for each row execute function public.set_updated_at();

create or replace function public.setting(p_key text)
returns jsonb language sql stable security definer set search_path = public as $$
  select value from public.website_settings where key = p_key
$$;

create or replace function public.setting_numeric(p_key text, p_default numeric)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select (value #>> '{}')::numeric from public.website_settings where key = p_key), p_default)
$$;

create or replace function public.resort_timezone()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select value #>> '{}' from public.website_settings where key = 'system.timezone'), 'Asia/Manila')
$$;

create or replace function public.resort_today()
returns date language sql stable security definer set search_path = public as $$
  select (now() at time zone public.resort_timezone())::date
$$;

-- ---------------------------------------------------------------------
-- Pools
-- ---------------------------------------------------------------------
create table public.pools (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  name text not null check (char_length(name) between 2 and 80),
  short_description text not null default '' check (char_length(short_description) <= 240),
  description text not null default '' check (char_length(description) <= 4000),
  capacity_min integer not null default 1 check (capacity_min >= 1),
  capacity_max integer not null check (capacity_max >= 1),
  depth_label text not null default '' check (char_length(depth_label) <= 40),
  base_price numeric(12, 2) not null check (base_price >= 0),
  main_image_url text,
  is_active boolean not null default true,
  is_published boolean not null default false,
  is_archived boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pools_capacity_range check (capacity_max >= capacity_min)
);
create trigger pools_updated_at before update on public.pools
  for each row execute function public.set_updated_at();

create table public.pool_images (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.pools (id) on delete cascade,
  image_url text not null,
  caption text check (char_length(caption) <= 200),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create index pool_images_pool_idx on public.pool_images (pool_id, sort_order);

-- ---------------------------------------------------------------------
-- Amenities
-- ---------------------------------------------------------------------
create table public.amenities (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 80),
  description text not null default '' check (char_length(description) <= 1000),
  icon text not null default 'sparkles' check (char_length(icon) <= 40),
  image_url text,
  is_available boolean not null default true,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger amenities_updated_at before update on public.amenities
  for each row execute function public.set_updated_at();

create table public.pool_amenities (
  pool_id uuid not null references public.pools (id) on delete cascade,
  amenity_id uuid not null references public.amenities (id) on delete cascade,
  primary key (pool_id, amenity_id)
);

-- ---------------------------------------------------------------------
-- Facilities (cottages, function areas...) - optionally tracked resources
-- ---------------------------------------------------------------------
create table public.facilities (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  kind text not null default 'cottage' check (char_length(kind) <= 40),
  description text not null default '' check (char_length(description) <= 1000),
  capacity integer check (capacity is null or capacity > 0),
  quantity integer not null default 1 check (quantity >= 0),
  is_free boolean not null default true,
  price numeric(12, 2) check (price is null or price >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger facilities_updated_at before update on public.facilities
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Booking periods (whole day or time slots, in resort local time)
-- end_time <= start_time means the period ends on the following day
-- (e.g. 07:00 -> 00:00 midnight).
-- ---------------------------------------------------------------------
create table public.booking_periods (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 60),
  kind text not null check (kind in ('whole_day', 'slot')),
  start_time time not null,
  end_time time not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger booking_periods_updated_at before update on public.booking_periods
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Pricing rules and holidays. The highest priority rule that matches
-- wins; otherwise the pool's base price applies.
-- ---------------------------------------------------------------------
create table public.holidays (
  holiday_date date primary key,
  name text not null check (char_length(name) between 2 and 80),
  created_at timestamptz not null default now()
);

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  pool_id uuid references public.pools (id) on delete cascade,
  period_id uuid references public.booking_periods (id) on delete cascade,
  days_of_week smallint[] check (days_of_week is null or days_of_week <@ array[0,1,2,3,4,5,6]::smallint[]),
  start_date date,
  end_date date,
  holidays_only boolean not null default false,
  price numeric(12, 2) not null check (price >= 0),
  priority integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pricing_rules_dates check (end_date is null or start_date is null or end_date >= start_date)
);
create trigger pricing_rules_updated_at before update on public.pricing_rules
  for each row execute function public.set_updated_at();

create or replace function public.quote_price(p_pool_id uuid, p_date date, p_period_id uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.price from public.pricing_rules r
      where r.is_active
        and (r.pool_id is null or r.pool_id = p_pool_id)
        and (r.period_id is null or r.period_id = p_period_id)
        and (r.days_of_week is null or extract(dow from p_date)::smallint = any (r.days_of_week))
        and (r.start_date is null or p_date >= r.start_date)
        and (r.end_date is null or p_date <= r.end_date)
        and (not r.holidays_only or exists (select 1 from public.holidays h where h.holiday_date = p_date))
      order by r.priority desc, (r.pool_id is not null) desc, (r.period_id is not null) desc, r.created_at
      limit 1),
    (select base_price from public.pools where id = p_pool_id)
  )
$$;

-- ---------------------------------------------------------------------
-- Gallery
-- ---------------------------------------------------------------------
create table public.gallery_albums (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60),
  slug text not null unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.gallery_images (
  id uuid primary key default gen_random_uuid(),
  album_id uuid references public.gallery_albums (id) on delete set null,
  image_url text not null,
  caption text not null default '' check (char_length(caption) <= 200),
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index gallery_images_album_idx on public.gallery_images (album_id, sort_order);

-- ---------------------------------------------------------------------
-- Employees (HR records; may or may not have a system login)
-- ---------------------------------------------------------------------
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  phone text check (phone is null or char_length(phone) <= 30),
  email text check (email is null or char_length(email) <= 160),
  position text not null check (position in
    ('Administrator', 'Resort Manager', 'Receptionist', 'Cashier', 'Maintenance Staff', 'Resort Staff')),
  employment_status text not null default 'active' check (employment_status in ('active', 'on_leave', 'inactive', 'terminated')),
  date_hired date,
  notes text not null default '' check (char_length(notes) <= 2000),
  profile_id uuid unique references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger employees_updated_at before update on public.employees
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- First-run setup checklist
-- ---------------------------------------------------------------------
create table public.setup_items (
  key text primary key,
  label text not null,
  description text not null,
  link text not null,
  sort_order integer not null default 0,
  confirmed_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz
);
