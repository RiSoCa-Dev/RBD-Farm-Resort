# Admin guide

Sign in at `/auth/login`. You only see the menu items your role allows; the server and database enforce the same rules.

## Roles

| Role | Typical use |
| --- | --- |
| Super Admin | Everything, including users, settings and audit logs. At least one active Super Admin must always exist |
| Manager | Bookings and approvals, calendar, pools & pricing, maintenance, customers, expenses (incl. void), reports, employees, website content, activity logs |
| Receptionist | Create and manage bookings, check-ins, customers, calendar |
| Cashier | Record and verify payments, refunds, expenses, financial reports |
| Staff | View the calendar and bookings |

The full permission matrix is on **Users & Permissions**.

## Daily routine

1. **Overview** — today's bookings and check-ins, pending reservations, payments waiting for verification, cancellation requests, upcoming check-ins, (with finance access) collections, expenses and balances.
2. **Payments → Needs verification** — open each payment, check the money really arrived, then Verify or Reject with a reason.
3. **Bookings** — filter by status, payment state, pool or date; *Cancellation requests* shows customer requests.
4. **Booking Calendar** — month/week/day views per pool; schedule maintenance from here.
5. At check-in: open the reservation → **Check in**; record the balance payment; after the stay → **Complete**.

## Reservations

- **New reservation** for walk-ins and phone bookings (same availability rules as online).
- On a reservation: change status, **Edit** (pool/date/period/guests/notes; discount needs approval rights), **Record payment**, **Refund**, view the payment list, receipts and the full history.
- Confirming without a verified reservation fee requires an override reason.

## Pools & Facilities

- Edit pool details, main photo, gallery photos and amenities. **Published** controls website visibility; **Bookable** pauses new bookings.
- **Periods, pricing & holidays**: booking periods, pricing rules (weekend, holiday, seasonal, per period; highest priority wins) and the holiday list. Price changes never alter existing bookings.
- **Maintenance & blocked dates**: blocks are shown as closed online. If bookings already exist in the range you must write how they will be handled.
- **Archive** hides a pool without losing its bookings or reports.

## Customers

Search by name, mobile or email. The profile shows contact details, internal notes, booking history, lifetime paid amount, outstanding balance and whether they are a repeat customer. Export requires `customers.export`.

## Expenses

Add expenses with category, amount, date, method, vendor and an optional receipt (stored privately). Expenses are never deleted: managers/admins **void** mistakes with a reason; voided items stay visible but leave the totals. Manage categories with **Categories**.

## Reports

Choose a date range (presets or custom). Operational: bookings by status and source, guests served, occupancy per pool. Financial: cash in/out over time, received by method, bookings per period, expenses by category, revenue by pool, refunds. Export CSV or print.

## Website Content

Resort details and contact information (blank fields are hidden on the site), hero text and photo, booking text and policies, gallery uploads and albums, amenities, and contact-form messages.

## Users & Permissions

Add staff accounts by email invitation or with a temporary password (share privately; never share one account between people). Change roles or deactivate accounts; you cannot deactivate yourself or remove the last Super Admin.

## Notifications & Activity Logs

Notifications update live while the admin is open. The email delivery log shows whether each email was sent, failed or skipped (email not configured). **Activity Logs** record every important change with who made it; entries cannot be edited.

## Settings

Booking mode, reservation fee, payment window, notice and advance limits, payment methods, refundability, online cancellation, auto-confirm, staff alert email, and the GCash receiving account. The **Launch checklist** tracks owner confirmations of all draft values.
