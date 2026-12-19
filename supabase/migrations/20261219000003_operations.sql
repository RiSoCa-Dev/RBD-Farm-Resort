-- =====================================================================
-- RBD Farms Resort - 0003 Operational tables: customers, bookings,
-- maintenance, payments, refunds, receipts, expenses, notifications,
-- audit logs, rate limits, contact messages.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Audit log (append-only)
-- ---------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  summary text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc);

create or replace function public.prevent_modification()
returns trigger language plpgsql as $$
begin
  raise exception 'IMMUTABLE_RECORD: % rows cannot be % ', tg_table_name, lower(tg_op) using errcode = '42501';
end $$;

create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.prevent_modification();

create or replace function public.log_audit(
  p_action text, p_entity_type text, p_entity_id text, p_summary text, p_details jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
  values (
    (select id from public.profiles where id = auth.uid()),
    p_action, p_entity_type, p_entity_id, coalesce(p_summary, ''), coalesce(p_details, '{}'::jsonb)
  );
end $$;

-- Generic row-change auditing for configuration and master-data tables.
create or replace function public.audit_row_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end;
  v_id text := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'key', v_old ->> 'key', v_new ->> 'user_id', v_old ->> 'user_id');
  v_changes jsonb := '{}'::jsonb;
  k text;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(v_new) loop
      if k not in ('updated_at') and (v_new -> k) is distinct from (v_old -> k) then
        v_changes := v_changes || jsonb_build_object(k, jsonb_build_object('from', v_old -> k, 'to', v_new -> k));
      end if;
    end loop;
    if v_changes = '{}'::jsonb then
      return new;
    end if;
  elsif tg_op = 'INSERT' then
    v_changes := v_new;
  else
    v_changes := v_old;
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, summary, details)
  values ((select id from public.profiles where id = auth.uid()), lower(tg_op), tg_table_name, v_id,
          initcap(lower(tg_op)) || ' ' || replace(tg_table_name, '_', ' '), v_changes);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  mobile text not null check (mobile ~ '^\+?[0-9]{10,13}$'),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
  notes text not null default '' check (char_length(notes) <= 4000),
  user_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_identity_uidx on public.customers (lower(email), mobile);
create index customers_name_idx on public.customers (lower(full_name));
create index customers_user_idx on public.customers (user_id);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^RBD-[A-Z0-9]{8}$'),
  customer_id uuid not null references public.customers (id) on delete restrict,
  pool_id uuid not null references public.pools (id) on delete restrict,
  period_id uuid not null references public.booking_periods (id) on delete restrict,
  booking_date date not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  guests integer not null check (guests between 1 and 500),
  status public.booking_status not null default 'pending',
  subtotal numeric(12, 2) not null check (subtotal >= 0),
  discount numeric(12, 2) not null default 0 check (discount >= 0),
  total_amount numeric(12, 2) not null check (total_amount >= 0),
  reservation_fee numeric(12, 2) not null check (reservation_fee >= 0),
  preferred_payment_method public.payment_method,
  special_requests text not null default '' check (char_length(special_requests) <= 1000),
  internal_notes text not null default '' check (char_length(internal_notes) <= 4000),
  source public.booking_source not null default 'online',
  hold_expires_at timestamptz,
  access_token_hash text,
  idempotency_key uuid unique,
  cancellation_reason text check (char_length(cancellation_reason) <= 1000),
  cancellation_requested_at timestamptz,
  cancellation_request_reason text check (char_length(cancellation_request_reason) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  confirmed_at timestamptz,
  checked_in_at timestamptz,
  completed_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_time_order check (end_at > start_at),
  constraint bookings_total check (total_amount = subtotal - discount),
  constraint bookings_fee_le_total check (reservation_fee <= total_amount),
  -- The core double-booking guard: no two occupying bookings for the same
  -- pool may overlap in time. Enforced by PostgreSQL under concurrency.
  constraint bookings_no_overlap exclude using gist (
    pool_id with =,
    tstzrange(start_at, end_at, '[)') with &&
  ) where (status in ('pending', 'awaiting_payment', 'payment_verification', 'confirmed', 'checked_in', 'completed'))
);
create index bookings_date_idx on public.bookings (booking_date);
create index bookings_status_idx on public.bookings (status);
create index bookings_customer_idx on public.bookings (customer_id);
create index bookings_pool_date_idx on public.bookings (pool_id, booking_date);
create index bookings_hold_idx on public.bookings (hold_expires_at) where status in ('pending', 'awaiting_payment');
create trigger bookings_updated_at before update on public.bookings
  for each row execute function public.set_updated_at();

create table public.booking_items (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  description text not null check (char_length(description) <= 200),
  quantity integer not null default 1 check (quantity > 0),
  unit_price numeric(12, 2) not null check (unit_price >= 0),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  constraint booking_items_amount check (amount = unit_price * quantity)
);
create index booking_items_booking_idx on public.booking_items (booking_id);

create table public.booking_status_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete cascade,
  from_status public.booking_status,
  to_status public.booking_status not null,
  reason text check (char_length(reason) <= 1000),
  changed_by uuid references public.profiles (id) on delete set null,
  changed_by_label text not null default 'system',
  created_at timestamptz not null default now()
);
create index booking_status_history_booking_idx on public.booking_status_history (booking_id, created_at);
create trigger booking_status_history_immutable before update or delete on public.booking_status_history
  for each row execute function public.prevent_modification();

-- ---------------------------------------------------------------------
-- Maintenance periods and manual blocks
-- ---------------------------------------------------------------------
create table public.maintenance_schedules (
  id uuid primary key default gen_random_uuid(),
  pool_id uuid not null references public.pools (id) on delete cascade,
  kind text not null default 'maintenance' check (kind in ('maintenance', 'blocked')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  reason text not null check (char_length(reason) between 2 and 500),
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  conflict_resolution text check (char_length(conflict_resolution) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint maintenance_time_order check (ends_at > starts_at)
);
create index maintenance_pool_time_idx on public.maintenance_schedules using gist (pool_id, tstzrange(starts_at, ends_at, '[)'));
create trigger maintenance_updated_at before update on public.maintenance_schedules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------
-- Payments (immutable amounts), proofs, refunds, receipts
-- ---------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique check (reference ~ '^PAY-[A-Z0-9]{8}$'),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  method public.payment_method not null,
  kind public.payment_kind not null,
  status public.payment_status not null default 'pending',
  external_reference text check (char_length(external_reference) <= 80),
  paid_at timestamptz not null default now(),
  submitted_by_customer boolean not null default false,
  notes text not null default '' check (char_length(notes) <= 1000),
  recorded_by uuid references public.profiles (id) on delete set null,
  verified_by uuid references public.profiles (id) on delete set null,
  verified_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now()
);
create index payments_booking_idx on public.payments (booking_id);
create index payments_status_idx on public.payments (status, created_at);
create index payments_paid_at_idx on public.payments (paid_at);

-- Payment rows are financial records: the amount, booking, method and kind
-- can never change, they cannot be deleted, and a status can move only from
-- pending to verified/rejected once.
create or replace function public.guard_payment_update()
returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'IMMUTABLE_RECORD: payments cannot be deleted' using errcode = '42501';
  end if;
  if new.amount is distinct from old.amount or new.booking_id is distinct from old.booking_id
     or new.method is distinct from old.method or new.kind is distinct from old.kind
     or new.reference is distinct from old.reference or new.created_at is distinct from old.created_at
     or new.paid_at is distinct from old.paid_at or new.recorded_by is distinct from old.recorded_by
     or new.submitted_by_customer is distinct from old.submitted_by_customer then
    raise exception 'IMMUTABLE_RECORD: payment details cannot be changed' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and old.status <> 'pending' then
    raise exception 'IMMUTABLE_RECORD: payment has already been reviewed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger payments_guard before update or delete on public.payments
  for each row execute function public.guard_payment_update();

create table public.payment_proofs (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments (id) on delete restrict,
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes integer not null check (size_bytes > 0 and size_bytes <= 5242880),
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
create index payment_proofs_payment_idx on public.payment_proofs (payment_id);
create trigger payment_proofs_immutable before update or delete on public.payment_proofs
  for each row execute function public.prevent_modification();

create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  payment_id uuid references public.payments (id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  method public.payment_method not null,
  external_reference text check (char_length(external_reference) <= 80),
  reason text not null check (char_length(reason) between 3 and 1000),
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index refunds_booking_idx on public.refunds (booking_id);
create index refunds_processed_idx on public.refunds (processed_at);
create trigger refunds_immutable before update or delete on public.refunds
  for each row execute function public.prevent_modification();

create sequence public.receipt_number_seq;
create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_number text not null unique,
  payment_id uuid not null unique references public.payments (id) on delete restrict,
  issued_by uuid references public.profiles (id) on delete set null,
  issued_at timestamptz not null default now()
);
create trigger receipts_immutable before update or delete on public.receipts
  for each row execute function public.prevent_modification();

-- ---------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------
create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(name) between 2 and 60),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 2 and 160),
  category_id uuid not null references public.expense_categories (id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0 and amount < 100000000),
  expense_date date not null,
  payment_method text not null check (payment_method in ('cash', 'gcash', 'bank_transfer', 'check', 'card', 'other')),
  vendor text not null default '' check (char_length(vendor) <= 160),
  description text not null default '' check (char_length(description) <= 2000),
  receipt_path text,
  status public.record_status not null default 'active',
  void_reason text check (char_length(void_reason) <= 1000),
  voided_by uuid references public.profiles (id) on delete set null,
  voided_at timestamptz,
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint expenses_void_reason check (status = 'active' or (void_reason is not null and char_length(void_reason) >= 3))
);
create index expenses_date_idx on public.expenses (expense_date);
create index expenses_category_idx on public.expenses (category_id);
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

create or replace function public.guard_expense_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'IMMUTABLE_RECORD: expenses cannot be deleted; void them instead' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' then
    new.recorded_by := coalesce(auth.uid(), new.recorded_by);
    new.status := 'active';
    new.void_reason := null; new.voided_by := null; new.voided_at := null;
    return new;
  end if;
  -- UPDATE
  if old.status = 'voided' then
    raise exception 'IMMUTABLE_RECORD: voided expenses cannot be changed' using errcode = '42501';
  end if;
  new.recorded_by := old.recorded_by;
  new.created_at := old.created_at;
  if new.status = 'voided' then
    if auth.uid() is not null and not public.has_permission('expenses.void') then
      raise exception 'PERMISSION_DENIED: expenses.void' using errcode = '42501';
    end if;
    new.voided_by := auth.uid();
    new.voided_at := now();
  end if;
  return new;
end $$;
create trigger expenses_guard before insert or update or delete on public.expenses
  for each row execute function public.guard_expense_change();

-- ---------------------------------------------------------------------
-- Notifications (in-app) and outbound delivery log
-- ---------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  title text not null,
  body text not null default '',
  link text,
  booking_id uuid references public.bookings (id) on delete cascade,
  audience_permission text not null default 'notifications.view' references public.permissions (key),
  created_at timestamptz not null default now()
);
create index notifications_created_idx on public.notifications (created_at desc);

create table public.notification_reads (
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (notification_id, user_id)
);

create table public.notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('email', 'sms')),
  recipient text not null,
  template text not null,
  subject text,
  booking_id uuid references public.bookings (id) on delete set null,
  status text not null check (status in ('sent', 'failed', 'skipped')),
  provider text,
  provider_message_id text,
  error text,
  created_at timestamptz not null default now()
);
create index notification_deliveries_created_idx on public.notification_deliveries (created_at desc);

create or replace function public.notify_staff(
  p_type text, p_title text, p_body text, p_link text, p_booking_id uuid,
  p_permission text default 'notifications.view'
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.notifications (type, title, body, link, booking_id, audience_permission)
  values (p_type, p_title, coalesce(p_body, ''), p_link, p_booking_id, p_permission);
end $$;

-- ---------------------------------------------------------------------
-- Contact form messages
-- ---------------------------------------------------------------------
create table public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (char_length(full_name) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 160),
  phone text check (phone is null or char_length(phone) <= 30),
  message text not null check (char_length(message) between 5 and 3000),
  status text not null default 'new' check (status in ('new', 'read', 'archived')),
  created_at timestamptz not null default now()
);
create index contact_messages_created_idx on public.contact_messages (created_at desc);

-- ---------------------------------------------------------------------
-- Rate limiting for public endpoints (fixed window)
-- ---------------------------------------------------------------------
create table public.rate_limits (
  bucket text primary key,
  window_start timestamptz not null,
  hits integer not null
);

create or replace function public.hit_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_hits integer;
begin
  insert into public.rate_limits as r (bucket, window_start, hits)
  values (p_bucket, now(), 1)
  on conflict (bucket) do update
    set hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
        window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits into v_hits;
  return v_hits <= p_max;
end $$;

-- ---------------------------------------------------------------------
-- Row-change auditing on master data and configuration
-- ---------------------------------------------------------------------
create trigger audit_pools after insert or update or delete on public.pools for each row execute function public.audit_row_change();
create trigger audit_amenities after insert or update or delete on public.amenities for each row execute function public.audit_row_change();
create trigger audit_facilities after insert or update or delete on public.facilities for each row execute function public.audit_row_change();
create trigger audit_booking_periods after insert or update or delete on public.booking_periods for each row execute function public.audit_row_change();
create trigger audit_pricing_rules after insert or update or delete on public.pricing_rules for each row execute function public.audit_row_change();
create trigger audit_holidays after insert or update or delete on public.holidays for each row execute function public.audit_row_change();
create trigger audit_gallery_images after insert or update or delete on public.gallery_images for each row execute function public.audit_row_change();
create trigger audit_website_settings after insert or update or delete on public.website_settings for each row execute function public.audit_row_change();
create trigger audit_employees after insert or update or delete on public.employees for each row execute function public.audit_row_change();
create trigger audit_customers after update or delete on public.customers for each row execute function public.audit_row_change();
create trigger audit_expenses after insert or update on public.expenses for each row execute function public.audit_row_change();
create trigger audit_expense_categories after insert or update or delete on public.expense_categories for each row execute function public.audit_row_change();
create trigger audit_profiles after update on public.profiles for each row execute function public.audit_row_change();
create trigger audit_user_roles after insert or delete on public.user_roles for each row execute function public.audit_row_change();
