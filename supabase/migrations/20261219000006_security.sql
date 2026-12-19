-- =====================================================================
-- RBD Farms Resort - 0006 Row Level Security, privileges and storage
-- Principle: deny by default. Anonymous visitors can read only published
-- catalogue data and public settings; all writes from the public site go
-- through validated SECURITY DEFINER functions.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'user_roles', 'permissions', 'role_permissions', 'website_settings', 'pools', 'pool_images',
    'amenities', 'pool_amenities', 'facilities', 'booking_periods', 'holidays', 'pricing_rules', 'gallery_albums',
    'gallery_images', 'employees', 'setup_items', 'audit_logs', 'customers', 'bookings', 'booking_items',
    'booking_status_history', 'maintenance_schedules', 'payments', 'payment_proofs', 'refunds', 'receipts',
    'expense_categories', 'expenses', 'notifications', 'notification_reads', 'notification_deliveries',
    'contact_messages', 'rate_limits']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Anonymous users never write tables directly.
revoke insert, update, delete, truncate on all tables in schema public from anon;
revoke truncate on all tables in schema public from authenticated;
revoke all on public.rate_limits, public.audit_logs, public.notification_deliveries from anon, authenticated;
grant select on public.audit_logs, public.notification_deliveries to authenticated;

-- Profiles: users may edit only their own name and phone; status changes go through RPCs.
revoke update on public.profiles from authenticated;
grant update (full_name, phone) on public.profiles to authenticated;
revoke insert, delete on public.profiles, public.user_roles, public.permissions, public.role_permissions from authenticated;

-- Financial and booking tables are written only through functions.
revoke insert, update, delete on public.bookings, public.booking_items, public.booking_status_history,
  public.payments, public.payment_proofs, public.refunds, public.receipts, public.maintenance_schedules,
  public.notifications, public.notification_reads, public.setup_items from authenticated;
revoke insert, delete on public.website_settings from authenticated;
revoke delete on public.expenses from authenticated;

-- ---------------------------------------------------------------------
-- Identity
-- ---------------------------------------------------------------------
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.has_permission('users.manage'))
  with check (id = auth.uid() or public.has_permission('users.manage'));

create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.has_permission('users.manage'));
create policy permissions_select on public.permissions for select to authenticated using (true);
create policy role_permissions_select on public.role_permissions for select to authenticated using (true);

-- ---------------------------------------------------------------------
-- Settings and website content
-- ---------------------------------------------------------------------
create policy settings_select on public.website_settings for select to anon, authenticated
  using (is_public or public.is_staff());
create policy settings_update on public.website_settings for update to authenticated
  using (public.has_permission('settings.manage') or (category = 'content' and public.has_permission('content.manage')))
  with check (public.has_permission('settings.manage') or (category = 'content' and public.has_permission('content.manage')));

create policy pools_select on public.pools for select to anon, authenticated
  using ((is_active and is_published and not is_archived) or public.is_staff());
create policy pools_write on public.pools for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy pool_images_select on public.pool_images for select to anon, authenticated
  using (exists (select 1 from public.pools p where p.id = pool_id and ((p.is_active and p.is_published) or public.is_staff())));
create policy pool_images_write on public.pool_images for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy pool_amenities_select on public.pool_amenities for select to anon, authenticated using (true);
create policy pool_amenities_write on public.pool_amenities for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy amenities_select on public.amenities for select to anon, authenticated
  using (is_active or public.is_staff());
create policy amenities_write on public.amenities for all to authenticated
  using (public.has_permission('content.manage') or public.has_permission('pools.manage'))
  with check (public.has_permission('content.manage') or public.has_permission('pools.manage'));

create policy facilities_select on public.facilities for select to anon, authenticated
  using (is_active or public.is_staff());
create policy facilities_write on public.facilities for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy periods_select on public.booking_periods for select to anon, authenticated
  using (is_active or public.is_staff());
create policy periods_write on public.booking_periods for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy holidays_select on public.holidays for select to anon, authenticated using (true);
create policy holidays_write on public.holidays for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy pricing_select on public.pricing_rules for select to anon, authenticated
  using (is_active or public.is_staff());
create policy pricing_write on public.pricing_rules for all to authenticated
  using (public.has_permission('pools.manage')) with check (public.has_permission('pools.manage'));

create policy albums_select on public.gallery_albums for select to anon, authenticated
  using (is_active or public.is_staff());
create policy albums_write on public.gallery_albums for all to authenticated
  using (public.has_permission('content.manage')) with check (public.has_permission('content.manage'));

create policy gallery_select on public.gallery_images for select to anon, authenticated
  using (is_active or public.is_staff());
create policy gallery_write on public.gallery_images for all to authenticated
  using (public.has_permission('content.manage')) with check (public.has_permission('content.manage'));

-- ---------------------------------------------------------------------
-- Staff records
-- ---------------------------------------------------------------------
create policy employees_select on public.employees for select to authenticated
  using (public.has_permission('employees.view'));
create policy employees_write on public.employees for all to authenticated
  using (public.has_permission('employees.manage')) with check (public.has_permission('employees.manage'));

create policy setup_select on public.setup_items for select to authenticated using (public.is_staff());

create policy audit_select on public.audit_logs for select to authenticated using (public.has_permission('audit.view'));
create policy deliveries_select on public.notification_deliveries for select to authenticated using (public.has_permission('audit.view'));

-- ---------------------------------------------------------------------
-- Customers & bookings
-- ---------------------------------------------------------------------
create policy customers_select on public.customers for select to authenticated
  using (public.has_permission('customers.view') or user_id = auth.uid());
create policy customers_insert on public.customers for insert to authenticated
  with check (public.has_permission('customers.manage'));
create policy customers_update on public.customers for update to authenticated
  using (public.has_permission('customers.manage')) with check (public.has_permission('customers.manage'));

create or replace function public.owns_booking(p_booking_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.bookings b join public.customers c on c.id = b.customer_id
                 where b.id = p_booking_id and c.user_id = auth.uid() and auth.uid() is not null)
$$;

create policy bookings_select on public.bookings for select to authenticated
  using (public.has_permission('bookings.view') or public.owns_booking(id));
create policy booking_items_select on public.booking_items for select to authenticated
  using (public.has_permission('bookings.view') or public.owns_booking(booking_id));
create policy booking_history_select on public.booking_status_history for select to authenticated
  using (public.has_permission('bookings.view') or public.owns_booking(booking_id));
create policy maintenance_select on public.maintenance_schedules for select to authenticated
  using (public.has_permission('calendar.view') or public.has_permission('maintenance.manage'));

-- ---------------------------------------------------------------------
-- Money
-- ---------------------------------------------------------------------
create policy payments_select on public.payments for select to authenticated
  using (public.has_permission('payments.view') or public.owns_booking(booking_id));
create policy payment_proofs_select on public.payment_proofs for select to authenticated
  using (public.has_permission('payments.view'));
create policy refunds_select on public.refunds for select to authenticated
  using (public.has_permission('payments.view') or public.owns_booking(booking_id));
create policy receipts_select on public.receipts for select to authenticated
  using (public.has_permission('payments.view')
         or exists (select 1 from public.payments p where p.id = payment_id and public.owns_booking(p.booking_id)));

create policy expense_categories_select on public.expense_categories for select to authenticated
  using (public.has_permission('expenses.view'));
create policy expense_categories_write on public.expense_categories for all to authenticated
  using (public.has_permission('expenses.manage')) with check (public.has_permission('expenses.manage'));
create policy expenses_select on public.expenses for select to authenticated
  using (public.has_permission('expenses.view'));
create policy expenses_insert on public.expenses for insert to authenticated
  with check (public.has_permission('expenses.manage'));
create policy expenses_update on public.expenses for update to authenticated
  using (public.has_permission('expenses.manage') or public.has_permission('expenses.void'))
  with check (public.has_permission('expenses.manage') or public.has_permission('expenses.void'));

-- ---------------------------------------------------------------------
-- Notifications and messages
-- ---------------------------------------------------------------------
create policy notifications_select on public.notifications for select to authenticated
  using (public.has_permission(audience_permission));
create policy notification_reads_select on public.notification_reads for select to authenticated
  using (user_id = auth.uid());
create policy contact_select on public.contact_messages for select to authenticated
  using (public.has_permission('customers.view'));
create policy contact_update on public.contact_messages for update to authenticated
  using (public.has_permission('customers.manage')) with check (public.has_permission('customers.manage'));
revoke insert, delete on public.contact_messages from authenticated;

-- ---------------------------------------------------------------------
-- Function privileges: revoke everything, then grant deliberately.
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon, authenticated;

-- Needed by RLS policies and public pages
grant execute on function public.has_permission(text), public.is_staff(), public.owns_booking(uuid),
  public.setting(text), public.setting_numeric(text, numeric), public.resort_timezone(), public.resort_today(),
  public.is_initialized() to anon, authenticated;

-- Public booking flow
grant execute on function
  public.get_public_availability(date, date, uuid),
  public.quote_price(uuid, date, uuid),
  public.create_booking(uuid, date, uuid, integer, text, text, text, text, public.payment_method, uuid, public.booking_source, text),
  public.get_guest_booking(text, text, text),
  public.guest_request_cancellation(text, text, text, text)
to anon, authenticated;

-- Staff operations (each function checks permissions internally)
grant execute on function
  public.my_permissions(),
  public.change_booking_status(uuid, public.booking_status, text),
  public.update_booking(uuid, uuid, date, uuid, integer, text, text, numeric, text),
  public.record_payment(uuid, numeric, public.payment_method, public.payment_kind, text, text),
  public.review_payment(uuid, boolean, text),
  public.create_refund(uuid, numeric, public.payment_method, text, uuid, text),
  public.schedule_maintenance(uuid, timestamptz, timestamptz, text, text, text),
  public.cancel_maintenance(uuid, text),
  public.set_user_roles(uuid, public.app_role[]),
  public.set_user_active(uuid, boolean),
  public.mark_notifications_read(uuid[]),
  public.confirm_setup_item(text, boolean),
  public.financial_report(date, date),
  public.dashboard_summary(date, date),
  public.expire_stale_holds(),
  public.local_date(timestamptz)
to authenticated;

-- Server-only (service role): file-backed payment submission, bootstrap, rate limiting
grant execute on function
  public.submit_customer_payment(uuid, numeric, public.payment_method, public.payment_kind, text, text, text, integer, text),
  public.bootstrap_first_admin(uuid, text),
  public.hit_rate_limit(text, integer, integer),
  public.log_audit(text, text, text, text, jsonb),
  public.notify_staff(text, text, text, text, uuid, text),
  public._guest_booking_id(text, text, text)
to service_role;
grant execute on all functions in schema public to service_role;

grant select on public.booking_balances to authenticated, service_role;
revoke all on public.booking_balances from anon;

-- ---------------------------------------------------------------------
-- Storage buckets. Public media is readable by anyone; payment proofs and
-- expense receipts are private and only reachable through short-lived
-- signed URLs created server-side after a permission check.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('media', 'media', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('payment-proofs', 'payment-proofs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('expense-receipts', 'expense-receipts', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy "media public read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'media');
create policy "payment proofs staff read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.has_permission('payments.view'));
create policy "expense receipts staff read" on storage.objects for select to authenticated
  using (bucket_id = 'expense-receipts' and public.has_permission('expenses.view'));
