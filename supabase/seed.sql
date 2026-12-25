-- =====================================================================
-- RBD Farm and Resort - initial DRAFT data. Rates, capacities, hours and
-- policies are provisional and contact details are blank. The owner reviews
-- everything in Admin > Settings > Launch checklist.
-- No user accounts or credentials are created here.
-- =====================================================================

insert into public.website_settings (key, value, category, is_public, description) values
  ('resort.name',            '"RBD Farm and Resort"', 'content', true, 'Resort name shown across the site'),
  ('resort.tagline',         '"Relax. Breathe. Discover."', 'content', true, 'Short tagline'),
  ('resort.logo_url',        'null', 'content', true, 'Logo image URL (leave empty to use the built-in mark)'),
  ('resort.address',         '""', 'content', true, 'Street address (confirm before launch)'),
  ('resort.map_url',         '""', 'content', true, 'Google Maps link to the resort'),
  ('resort.phone',           '""', 'content', true, 'Public contact number (confirm before launch)'),
  ('resort.email',           '""', 'content', true, 'Public email address (confirm before launch)'),
  ('resort.social',          '{"facebook": "", "instagram": "", "tiktok": ""}', 'content', true, 'Social media links'),
  ('resort.operating_hours', '"8:00 AM to 10:00 PM daily (to be confirmed)"', 'content', true, 'Operating hours text'),
  ('resort.footer_text',     '"Swim, stay and celebrate in the quiet of the farm."', 'content', true, 'Footer blurb'),
  ('hero.heading',           '"Your escape into nature."', 'content', true, 'Homepage hero heading'),
  ('hero.description',       '"Swim. Relax. Celebrate. Create memories."', 'content', true, 'Homepage hero text'),
  ('hero.image_url',         '"/images/facilities/resort.webp"', 'content', true, 'Homepage hero image'),
  ('booking.info',           '"Choose a facility and a date, pay the deposit, and upload your proof of payment. We confirm your booking once the payment is verified."', 'content', true, 'Booking help text'),
  ('booking.terms',          '"The deposit secures your date and is deducted from your total. The remaining balance is settled at the resort on the day of your booking. Guests must follow the safety rules and the stated guest limit."', 'content', true, 'Reservation terms (draft)'),
  ('booking.cancellation_policy', '"The deposit is non-refundable (draft policy, to be confirmed by the resort). Unpaid reservations are released automatically when the payment window ends. Contact the resort to reschedule."', 'content', true, 'Cancellation policy (draft)'),

  ('booking.mode',                  '"whole_day"', 'booking', true, 'whole_day, time_slot or both'),
  ('booking.reservation_fee',       '0', 'booking', true, 'Legacy fixed fee, replaced by booking.deposit_percent'),
  ('booking.fee_refundable',        'false', 'booking', true, 'Whether the reservation fee is refundable'),
  ('booking.hold_hours',            '24', 'booking', true, 'Hours an unpaid reservation is held before it is released'),
  ('booking.min_notice_hours',      '2', 'booking', true, 'Minimum hours between booking and start time'),
  ('booking.max_advance_days',      '180', 'booking', true, 'How far ahead customers can book'),
  ('booking.payment_methods',       '["gcash", "cash"]', 'booking', true, 'Accepted payment methods'),
  ('booking.allow_full_payment',    'true', 'booking', true, 'Allow customers to pay the full amount online'),
  ('booking.gcash',                 '{"account_name": "", "account_number": "", "qr_image_url": null}', 'booking', true, 'GCash receiving account (required before accepting GCash)'),
  ('booking.allow_customer_cancellation', 'true', 'booking', true, 'Allow customers to cancel or request cancellation online'),
  ('booking.cancellation_cutoff_hours',   '48', 'booking', true, 'Hours before start when online cancellation closes'),
  ('booking.auto_confirm_on_payment',     'true', 'booking', false, 'Confirm automatically once the reservation fee is verified'),

  ('system.timezone', '"Asia/Manila"', 'system', true, 'Resort time zone'),
  ('system.currency', '"PHP"', 'system', true, 'Currency code'),
  ('system.notify_email', '""', 'system', false, 'Staff email that receives booking alerts (optional)')
on conflict (key) do nothing;

-- Facilities, sessions, packages and opening hours are created by the
-- 20261225000001_facilities migration.

insert into public.amenities (name, description, icon, sort_order) values
  ('Swimming Pools',  'One large public pool and one small private pool.', 'waves', 1),
  ('Parking Space',   'On-site parking for guests.', 'car', 3),
  ('Shower Rooms',    'Shower rooms for rinsing off before and after swimming.', 'shower-head', 4),
  ('Clean Toilets',   'Well-kept toilets cleaned throughout the day.', 'bath', 5),
  ('Landscaped Area', 'Green, landscaped grounds for photos and relaxing.', 'trees', 7);

insert into public.expense_categories (name, sort_order) values
  ('Electricity', 1), ('Water', 2), ('Pool maintenance', 3), ('Cleaning supplies', 4), ('Repairs', 5),
  ('Employee expenses', 6), ('Supplies', 7), ('Food and refreshments', 8), ('Marketing', 9),
  ('Transportation', 10), ('Miscellaneous', 11);

insert into public.gallery_albums (name, slug, sort_order) values
  ('Pools', 'pools', 1), ('Resort Grounds', 'grounds', 2), ('Facilities', 'facilities', 3), ('Events', 'events', 4)
on conflict do nothing;

insert into public.setup_items (key, label, description, link, sort_order) values
  ('resort_details', 'Confirm resort name, address and contact details', 'Enter the real address, phone, email and social links. The site hides blank contact fields.', '/admin/content', 1),
  ('operating_hours', 'Confirm opening hours', 'Provisional hours are 8:00 AM to 10:00 PM. Edit them per facility.', '/admin/pools', 2),
  ('pools', 'Confirm facilities, sessions and packages', 'Check descriptions, sessions, opening hours, packages and guest limits for all six facilities.', '/admin/pools', 3),
  ('reservation_fee', 'Confirm the deposit and policies', 'The provisional deposit is 30%. Review the terms and cancellation policy.', '/admin/settings', 4),
  ('gcash', 'Add GCash, Maya or bank details', 'Guests can pay online only after a receiving account is set.', '/admin/settings', 5),
  ('photos', 'Upload real resort photos', 'Replace the 3D concept renders with real photos of the resort.', '/admin/content?tab=gallery', 6),
  ('staff', 'Invite staff and assign roles', 'Create accounts for admins and staff.', '/admin/users', 7),
  ('email', 'Configure email notifications (optional)', 'Set RESEND_API_KEY and EMAIL_FROM to send booking emails. Until then, emails are logged as skipped.', '/admin/notifications', 8)
on conflict (key) do nothing;
