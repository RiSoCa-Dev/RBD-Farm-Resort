-- =====================================================================
-- RBD Farms Resort - initial DRAFT data.
-- Values marked "historical" come from an earlier design reference and are
-- NOT verified. Pools are seeded unpublished; contact details are blank.
-- An administrator must review everything in Admin > Setup checklist.
-- No user accounts or credentials are created here.
-- =====================================================================

insert into public.website_settings (key, value, category, is_public, description) values
  ('resort.name',            '"RBD Farms Resort & Leisure"', 'content', true, 'Resort name shown across the site'),
  ('resort.tagline',         '"Private pools, open skies, and time together."', 'content', true, 'Short tagline'),
  ('resort.logo_url',        'null', 'content', true, 'Logo image URL (leave empty to use the built-in mark)'),
  ('resort.address',         '""', 'content', true, 'Street address (confirm before launch)'),
  ('resort.map_url',         '""', 'content', true, 'Google Maps link to the resort'),
  ('resort.phone',           '""', 'content', true, 'Public contact number (confirm before launch)'),
  ('resort.email',           '""', 'content', true, 'Public email address (confirm before launch)'),
  ('resort.social',          '{"facebook": "", "instagram": "", "tiktok": ""}', 'content', true, 'Social media links'),
  ('resort.operating_hours', '"7:00 AM – 12:00 MN (historical; please confirm)"', 'content', true, 'Operating hours text'),
  ('resort.footer_text',     '"A private pool resort for families, friends and celebrations."', 'content', true, 'Footer blurb'),
  ('hero.heading',           '"Your Perfect Getaway Awaits"', 'content', true, 'Homepage hero heading'),
  ('hero.description',       '"Reserve a private pool for your family day, birthday or barkada weekend. Clean water, shaded cottages and plenty of room to celebrate."', 'content', true, 'Homepage hero text'),
  ('hero.image_url',         '"/images/hero.svg"', 'content', true, 'Homepage hero image'),
  ('booking.info',           '"Choose a pool and date, pay the reservation fee through GCash, and upload your proof of payment. We will confirm once the payment is verified."', 'content', true, 'Booking help text'),
  ('booking.terms',          '"The reservation fee secures your date and is deducted from your total. The remaining balance is settled at the resort on the day of your booking. Guests must follow pool safety rules and the stated guest limit."', 'content', true, 'Reservation terms (draft)'),
  ('booking.cancellation_policy', '"The reservation fee is non-refundable (historical policy; please confirm). Unpaid reservations are released automatically when the payment window ends. Contact the resort to reschedule."', 'content', true, 'Cancellation policy (draft)'),

  ('booking.mode',                  '"whole_day"', 'booking', true, 'whole_day, time_slot or both'),
  ('booking.reservation_fee',       '1000', 'booking', true, 'Reservation fee in PHP (historical ₱1,000; please confirm)'),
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

insert into public.booking_periods (name, kind, start_time, end_time, sort_order) values
  ('Whole Day (7:00 AM – 12:00 MN)', 'whole_day', '07:00', '00:00', 1),
  ('Day Swim (7:00 AM – 5:00 PM)',   'slot',      '07:00', '17:00', 2),
  ('Night Swim (6:00 PM – 12:00 MN)', 'slot',     '18:00', '00:00', 3);

insert into public.pools (slug, name, short_description, description, capacity_min, capacity_max, depth_label, base_price, main_image_url, is_published, sort_order) values
  ('pool-1', 'Pool 1', 'A relaxed private pool for families and small groups.',
   'Our mid-sized private pool is ideal for family days and intimate celebrations. Draft listing: price and capacity come from a historical design and must be confirmed by the resort.',
   10, 15, '4–5 ft', 4500, '/images/pools/pool-1.svg', false, 1),
  ('pool-2', 'Pool 2', 'Our largest pool, made for big gatherings and parties.',
   'The biggest pool at RBD Farms, with room for reunions, birthdays and company outings. Draft listing: price and capacity come from a historical design and must be confirmed by the resort.',
   20, 30, '4–5 ft', 9000, '/images/pools/pool-2.svg', false, 2),
  ('pool-3', 'Pool 3', 'A cosy pool for couples, small families and quick escapes.',
   'A smaller private pool for quiet getaways and small groups. Draft listing: price and capacity come from a historical design and must be confirmed by the resort.',
   8, 12, '4–5 ft', 3000, '/images/pools/pool-3.svg', false, 3);

insert into public.amenities (name, description, icon, sort_order) values
  ('Swimming Pools',  'Private pools reserved for your group only.', 'waves', 1),
  ('Free Cottages',   'Shaded cottages for eating and resting, included with your booking.', 'tent', 2),
  ('Parking Space',   'On-site parking for guests.', 'car', 3),
  ('Shower Rooms',    'Shower rooms for rinsing off before and after swimming.', 'shower-head', 4),
  ('Clean Toilets',   'Well-kept toilets cleaned throughout the day.', 'bath', 5),
  ('Picnic Tables',   'Tables for meals, cakes and group snacks.', 'utensils', 6),
  ('Landscaped Area', 'Green, landscaped grounds for photos and relaxing.', 'trees', 7);

insert into public.pool_amenities (pool_id, amenity_id)
select p.id, a.id from public.pools p cross join public.amenities a;

insert into public.facilities (name, kind, description, is_free, quantity) values
  ('Cottage', 'cottage', 'Shaded cottage included with pool bookings (historical: free; please confirm number available).', true, 1);

insert into public.expense_categories (name, sort_order) values
  ('Electricity', 1), ('Water', 2), ('Pool maintenance', 3), ('Cleaning supplies', 4), ('Repairs', 5),
  ('Employee expenses', 6), ('Supplies', 7), ('Food and refreshments', 8), ('Marketing', 9),
  ('Transportation', 10), ('Miscellaneous', 11);

insert into public.gallery_albums (name, slug, sort_order) values
  ('Pools', 'pools', 1), ('Resort Grounds', 'grounds', 2), ('Facilities', 'facilities', 3), ('Events', 'events', 4);

insert into public.gallery_images (album_id, image_url, caption, is_featured, sort_order)
select a.id, v.url, v.caption, v.featured, v.sort
from (values
  ('pools', '/images/pools/pool-1.svg', 'Pool 1 (illustration – replace with a real photo)', true, 1),
  ('pools', '/images/pools/pool-2.svg', 'Pool 2 (illustration – replace with a real photo)', true, 2),
  ('pools', '/images/pools/pool-3.svg', 'Pool 3 (illustration – replace with a real photo)', false, 3),
  ('grounds', '/images/hero.svg', 'Resort grounds (illustration – replace with a real photo)', true, 4)
) as v(album, url, caption, featured, sort)
join public.gallery_albums a on a.slug = v.album;

insert into public.setup_items (key, label, description, link, sort_order) values
  ('resort_details', 'Confirm resort name, address and contact details', 'Enter the real address, phone, email and social links. The site hides blank contact fields.', '/admin/settings', 1),
  ('operating_hours', 'Confirm operating hours and booking periods', 'Historical hours were 7:00 AM to 12:00 MN. Check the booking mode and periods.', '/admin/pools', 2),
  ('pools', 'Confirm pool prices and capacity, then publish', 'Pool prices (₱4,500 / ₱9,000 / ₱3,000) and capacities are historical drafts. Pools stay hidden until published.', '/admin/pools', 3),
  ('reservation_fee', 'Confirm the reservation fee and policies', 'The historical fee was ₱1,000, non-refundable. Review the terms and cancellation policy.', '/admin/settings', 4),
  ('gcash', 'Add the GCash account that receives payments', 'Customers cannot pay by GCash until an account name and number are set.', '/admin/settings', 5),
  ('photos', 'Upload real resort photos', 'Replace the illustrated placeholders for the hero, pools and gallery.', '/admin/content', 6),
  ('staff', 'Invite staff and assign roles', 'Create accounts for managers, receptionists and cashiers.', '/admin/users', 7),
  ('email', 'Configure email notifications (optional)', 'Set RESEND_API_KEY and EMAIL_FROM to send booking emails. Until then, emails are logged as skipped.', '/admin/notifications', 8);
