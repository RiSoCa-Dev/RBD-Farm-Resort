-- =====================================================================
-- RBD Farms Resort - 0001 Core: extensions, enums, identity & permissions
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create extension if not exists btree_gist with schema extensions;

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'manager', 'receptionist', 'cashier', 'staff');

create type public.booking_status as enum (
  'pending', 'awaiting_payment', 'payment_verification', 'confirmed',
  'checked_in', 'completed', 'cancelled', 'rejected', 'no_show'
);

create type public.payment_status as enum ('pending', 'verified', 'rejected');
create type public.payment_method as enum ('gcash', 'cash', 'bank_transfer', 'other');
create type public.payment_kind as enum ('reservation_fee', 'partial', 'full', 'balance');
create type public.booking_source as enum ('online', 'walk_in', 'phone', 'admin');
create type public.record_status as enum ('active', 'voided');

-- ---------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Profiles (one per auth user) and roles
-- ---------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  phone text check (phone is null or char_length(phone) <= 30),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  assigned_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table public.permissions (
  key text primary key,
  module text not null,
  description text not null
);

create table public.role_permissions (
  role public.app_role not null,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role, permission_key)
);

-- Create a profile automatically for each new auth user.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(left(new.raw_user_meta_data ->> 'full_name', 120), ''), new.email)
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Permission checks (used by RLS policies and RPC functions)
-- ---------------------------------------------------------------------
create or replace function public.has_permission(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active
    join public.role_permissions rp on rp.role = ur.role
    where ur.user_id = auth.uid() and rp.permission_key = p_key
  );
$$;

create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.user_roles ur
    join public.profiles p on p.id = ur.user_id and p.is_active
    where ur.user_id = auth.uid()
  );
$$;

create or replace function public.require_permission(p_key text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.has_permission(p_key) then
    raise exception 'PERMISSION_DENIED: %', p_key using errcode = '42501';
  end if;
end $$;

create or replace function public.my_permissions()
returns setof text language sql stable security definer set search_path = public as $$
  select distinct rp.permission_key
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id and p.is_active
  join public.role_permissions rp on rp.role = ur.role
  where ur.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- Permission catalogue and default role mapping
-- ---------------------------------------------------------------------
insert into public.permissions (key, module, description) values
  ('dashboard.view',      'overview',      'View the operations dashboard'),
  ('bookings.view',       'bookings',      'View reservations'),
  ('bookings.manage',     'bookings',      'Create and edit reservations, check in, complete, no-show'),
  ('bookings.approve',    'bookings',      'Confirm, reject and cancel reservations, override rules'),
  ('calendar.view',       'calendar',      'View the booking calendar'),
  ('pools.manage',        'pools',         'Manage pools, periods and pricing'),
  ('maintenance.manage',  'pools',         'Schedule maintenance and block pools'),
  ('customers.view',      'customers',     'View customer records'),
  ('customers.manage',    'customers',     'Edit customer records'),
  ('customers.export',    'customers',     'Export customer records'),
  ('payments.view',       'payments',      'View payments and balances'),
  ('payments.record',     'payments',      'Record payments received'),
  ('payments.verify',     'payments',      'Approve or reject submitted payments'),
  ('refunds.manage',      'payments',      'Record refunds'),
  ('expenses.view',       'expenses',      'View expenses'),
  ('expenses.manage',     'expenses',      'Add and edit expenses'),
  ('expenses.void',       'expenses',      'Void expenses'),
  ('reports.view',        'reports',       'View operational reports'),
  ('reports.financial',   'reports',       'View financial reports and revenue figures'),
  ('employees.view',      'employees',     'View employees'),
  ('employees.manage',    'employees',     'Manage employees'),
  ('content.manage',      'content',       'Manage gallery, amenities and website content'),
  ('notifications.view',  'notifications', 'View in-app notifications'),
  ('users.manage',        'users',         'Manage user accounts and roles'),
  ('audit.view',          'audit',         'View activity logs'),
  ('settings.manage',     'settings',      'Manage business settings');

insert into public.role_permissions (role, permission_key)
select 'super_admin', key from public.permissions;

insert into public.role_permissions (role, permission_key) values
  ('manager', 'dashboard.view'), ('manager', 'bookings.view'), ('manager', 'bookings.manage'),
  ('manager', 'bookings.approve'), ('manager', 'calendar.view'), ('manager', 'pools.manage'),
  ('manager', 'maintenance.manage'), ('manager', 'customers.view'), ('manager', 'customers.manage'),
  ('manager', 'customers.export'), ('manager', 'payments.view'), ('manager', 'expenses.view'),
  ('manager', 'expenses.manage'), ('manager', 'expenses.void'), ('manager', 'reports.view'), ('manager', 'employees.view'),
  ('manager', 'employees.manage'), ('manager', 'content.manage'), ('manager', 'notifications.view'),
  ('manager', 'audit.view'),

  ('receptionist', 'dashboard.view'), ('receptionist', 'bookings.view'), ('receptionist', 'bookings.manage'),
  ('receptionist', 'calendar.view'), ('receptionist', 'customers.view'), ('receptionist', 'customers.manage'),
  ('receptionist', 'payments.view'), ('receptionist', 'notifications.view'),

  ('cashier', 'dashboard.view'), ('cashier', 'bookings.view'), ('cashier', 'calendar.view'),
  ('cashier', 'customers.view'), ('cashier', 'payments.view'), ('cashier', 'payments.record'),
  ('cashier', 'payments.verify'), ('cashier', 'refunds.manage'), ('cashier', 'expenses.view'),
  ('cashier', 'expenses.manage'), ('cashier', 'reports.view'), ('cashier', 'reports.financial'),
  ('cashier', 'notifications.view'),

  ('staff', 'dashboard.view'), ('staff', 'calendar.view'), ('staff', 'bookings.view'),
  ('staff', 'notifications.view');
