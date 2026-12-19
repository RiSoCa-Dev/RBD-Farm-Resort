# Project architecture

## Overview

```
Browser ──► Next.js 16 (Vercel)
             ├─ proxy.ts                session refresh; /admin and /account need sign-in
             ├─ Server Components       pages read data with the user's session (RLS applies)
             ├─ Server Actions          admin forms → validation (zod) → RPC / RLS-guarded writes
             ├─ Route Handlers (/api)   public booking API, uploads, CSV export, signed file links
             └─ Client Components       wizard, calendar, dialogs, charts, realtime refresh
                       │
                       ▼
            Supabase
             ├─ Postgres  tables + RLS + SECURITY DEFINER business functions
             ├─ Auth      staff and customer accounts (no default users)
             ├─ Storage   media (public) · payment-proofs · expense-receipts (private)
             └─ Realtime  staff notifications
```

**Principle:** the database is the source of truth for every rule that protects money or availability. The UI hides what a role cannot do, but the server action checks the permission, and the database function or RLS policy checks it again.

## Folder structure

```
src/
  app/
    (public)/            public website + booking portal (home, pools, amenities, gallery,
                         how-to-book, contact, policies, book, track, account)
    admin/               admin modules (overview, bookings, calendar, pools, customers, payments,
                         expenses, reports, employees, content, notifications, users, activity, settings)
    auth/                login, signup, forgot/update password, callback, sign-out
    setup/               one-time first administrator setup (SETUP_TOKEN)
    api/                 availability, quote, bookings, payment uploads, admin export/files/availability
  components/
    ui/                  button, form fields, card, dialog, table, ActionForm
    public/ booking/     website and booking-portal components
    admin/               admin shell, charts, dialogs and forms per module
    shared/              logo, images, status badges, print button
  lib/                   auth & permissions, Supabase clients, settings, validation, money, dates,
                         uploads, CSV, errors, email, guest access, rate limiting
  server/                data loaders, storage helpers, server actions per module
  proxy.ts               Next.js 16 request proxy (formerly middleware)
supabase/
  migrations/            schema, business functions, security
  seed.sql               draft data (no accounts)
  tests/                 database test suites + runner
tests/unit/              Node test-runner unit tests
docs/                    this documentation
```

## Key decisions

| Decision | Why |
| --- | --- |
| Business rules in Postgres functions (`create_booking`, `record_payment`, `review_payment`, `change_booking_status`…) | One place to enforce availability, transitions and money rules, safe under concurrency, and impossible to skip from a modified client |
| Exclusion constraint on `bookings (pool_id, tstzrange)` | Overlapping active bookings are rejected by the database even under simultaneous requests (tested with 12 parallel requests) |
| `SECURITY DEFINER` + `require_permission()` inside every staff function | Functions are callable by `authenticated`, but each one checks the caller's role-derived permission |
| Service-role key used only server-side, after an explicit permission check | Needed for private uploads, staff invitations, rate limits and first-run setup |
| Guest access via reference + email (or private token), remembered in an HMAC-signed httpOnly cookie | No customer email or token in URLs or logs after lookup |
| Money as `numeric(12,2)` in SQL and integer centavos in TypeScript | No floating-point drift |
| Payments, proofs, refunds, receipts, status history and audit logs are append-only | Financial integrity; corrections are made with new records (refunds, voids) |
| Every page renders per request (`connection()`) | Prices, availability and permissions are always current |

## Data flow examples

**Online booking:** `/book` wizard → `GET /api/availability` + `GET /api/quote` → `POST /api/bookings` (zod, rate limit) → `create_booking()` (locks pool row, re-quotes price, checks capacity/notice/maintenance/overlap, sets a payment hold) → private tracking link + signed guest cookie.

**Payment proof:** `POST /api/bookings/:ref/payments` → guest access check (`get_guest_booking`) → content-sniffed file → private bucket → `submit_customer_payment()` (pending, never auto-verified) → staff notification.

**Verification:** Admin → Payments → proof opened via `/api/admin/files` (permission check + 60-second signed URL) → `review_payment()` → receipt number, booking reconciled (auto-confirm when the fee is covered).
