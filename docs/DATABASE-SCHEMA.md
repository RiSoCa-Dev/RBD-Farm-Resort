# Database schema

PostgreSQL (Supabase). All tables are in `public`, all have Row Level Security enabled. Money columns are `numeric(12,2)`. Times are `timestamptz`; the resort's local time zone is `Asia/Manila` (setting `system.timezone`).

## Relationships

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  profiles ||--o{ user_roles : has
  user_roles }o--|| role_permissions : "role"
  role_permissions }o--|| permissions : grants
  profiles ||--o| employees : "optional login"
  customers ||--o{ bookings : makes
  pools ||--o{ bookings : reserved
  booking_periods ||--o{ bookings : during
  bookings ||--o{ booking_items : lines
  bookings ||--o{ booking_status_history : history
  bookings ||--o{ payments : paid_by
  payments ||--o{ payment_proofs : evidence
  payments ||--o| receipts : receipt
  bookings ||--o{ refunds : refunded
  payments ||--o{ refunds : "optional link"
  pools ||--o{ pool_images : photos
  pools ||--o{ pool_amenities : offers
  amenities ||--o{ pool_amenities : ""
  pools ||--o{ pricing_rules : "optional"
  booking_periods ||--o{ pricing_rules : "optional"
  pools ||--o{ maintenance_schedules : blocked
  expense_categories ||--o{ expenses : groups
  gallery_albums ||--o{ gallery_images : contains
  bookings ||--o{ notifications : about
  notifications ||--o{ notification_reads : read_by
```

## Tables

### Identity & access
| Table | Purpose |
| --- | --- |
| `profiles` | One row per auth user: name, email, phone, `is_active`. Created by trigger on sign-up |
| `user_roles` | `(user_id, role)`; roles: `super_admin`, `manager`, `receptionist`, `cashier`, `staff`. Customers have no role |
| `permissions` | Permission keys, e.g. `bookings.approve`, `payments.verify`, `reports.financial` |
| `role_permissions` | Role → permission matrix (shown in Admin → Users and roles) |

### Resort configuration
| Table | Purpose |
| --- | --- |
| `website_settings` | Key/value JSON settings. `category` content/booking/system, `is_public` controls anonymous visibility |
| `pools` | The facilities. `kind` is public_pool, private_pool, room, event_area, fishpond or parking, with the prices and limits for that kind |
| `price_packages`, `facility_addons` | Packages with hours and price, optional extras |
| `operating_hours`, `special_dates` | Weekly hours, and one-day closures, hours or limits |
| `promotions` | Automatic or coded discounts |
| `announcements`, `testimonials`, `faqs` | Website lists |
| `pool_images`, `amenities`, `pool_amenities`, `facilities` | Listing content |
| `booking_periods` | Whole day / time slots (`start_time`, `end_time`; end ≤ start means it ends the next day) |
| `pricing_rules` | Optional pool/period/weekday/date-range/holiday price overrides with priority |
| `holidays` | Dates used by holiday rules |
| `gallery_albums`, `gallery_images` | Website gallery |
| `employees` | Staff records (separate from logins; optional `profile_id`) |
| `setup_items` | Launch checklist with who confirmed each item |

### Operations
| Table | Purpose |
| --- | --- |
| `customers` | Name, mobile, email, notes, optional `user_id`. Unique on (lower(email), mobile) |
| `bookings` | Reference `RBD-2026-000001` (older ones `RBD-XXXXXXXX`), pool, period, date, `start_at`/`end_at`, guests, status, subtotal/discount/total, reservation fee, hold expiry, hashed access token, idempotency key, cancellation fields. `selection` holds what was chosen. **Exclusion constraint**: active bookings of an exclusive facility may not overlap |
| `booking_checkins` | QR token, check-in time and staff member |
| `payment_events` | One row per gateway event, so repeats are ignored |
| `booking_items` | Price lines (pool rate, discounts) |
| `booking_status_history` | Every status change with actor and reason (append-only) |
| `maintenance_schedules` | Maintenance / blocked time per pool |
| `payments` | Reference `PAY-XXXXXXXX`, amount, method, kind (reservation fee/partial/full/balance), status pending → verified/rejected (once), external reference, recorder, verifier. No delete; key fields immutable |
| `payment_proofs` | Private storage path, MIME, size, SHA-256 (append-only) |
| `receipts` | `OR-YYYY-000001` sequence, one per verified payment |
| `refunds` | Amount, method, reason, processor (append-only, cannot exceed net paid) |
| `expense_categories`, `expenses` | Expenses with optional private receipt; never deleted, voided with a reason |
| `notifications`, `notification_reads` | In-app staff alerts filtered by permission |
| `notification_deliveries` | Email log with honest status: sent / failed / skipped |
| `contact_messages` | Website contact form |
| `audit_logs` | Append-only activity log (actor, action, entity, summary, JSON diff) |
| `rate_limits` | Hashed-IP counters for public endpoints |

### Views
`booking_balances` (security invoker): per booking `net_paid` (verified − refunds), `pending_amount`, `balance_due`, `payment_state` (paid / partial / under_review / unpaid).

## Booking statuses

`pending` → `awaiting_payment` → `payment_verification` → `confirmed` → `checked_in` → `completed`, plus `cancelled`, `rejected`, `no_show`. Allowed transitions are defined in `booking_transition_allowed()`; see [BOOKING-WORKFLOW](BOOKING-WORKFLOW.md).

## Main functions

| Function | Who | Purpose |
| --- | --- | --- |
| `get_facility_calendar`, `get_day_options` | anyone | Availability per day, session and start time, no guest data |
| `quote_reservation(facility, selection)` | anyone | Full price, promotion, deposit and availability |
| `create_reservation(...)` | anyone (staff sources need `bookings.manage`) | Validates and creates a booking atomically |
| `get_guest_booking`, `guest_request_cancellation` | anyone with reference and code, or private link | Guest self-service |
| `submit_customer_payment(...)` | server only | Records a pending customer payment with proof |
| `record_payment`, `review_payment`, `create_refund` | staff with payment permissions | Money workflow |
| `change_booking_status`, `update_reservation`, `reissue_guest_access` | staff | Workflow and edits with re-quoting |
| `lookup_checkin` | `checkin.manage` | Finds a booking by QR token or reference |
| `facility_snapshot` | `dashboard.view` | Today per facility |
| `record_gateway_payment`, `claim_reminders` | server only | Gateway payments, visit reminders |
| `schedule_maintenance`, `cancel_maintenance` | `maintenance.manage` | Blocks; conflicts need an explicit resolution |
| `set_user_roles`, `set_user_active` | `users.manage` | Role changes (Owner safeguards) |
| `financial_report`, `dashboard_summary` | `reports.financial` / `dashboard.view` | Reporting |
| `bootstrap_first_admin` | server only | First-run setup, once |
| `expire_stale_holds()` | system | Cancels unpaid bookings after the payment window |
| `log_export(kind, rows, filters)` | staff | Records CSV exports in the audit log |
