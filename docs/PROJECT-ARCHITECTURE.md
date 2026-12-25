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
    (public)/            public website and booking (home, explore, facilities, book, my-bookings,
                         gallery, how-to-book, contact, policies, profile, account)
    admin/               admin modules (overview, check-in, bookings, calendar, pools (facilities), customers, payments,
                         expenses, reports, employees, content, notifications, users, activity, settings)
    auth/                login, signup, forgot/update password, callback, sign-out
    setup/               one-time first administrator setup (SETUP_TOKEN)
    api/                 availability, day, quote, bookings, payment uploads, admin export/files,
                         webhooks/paymongo, cron/reminders
  components/
    ui/                  button, form fields, card, dialog, table, ActionForm
    resort3d/            the 3D resort (model, materials, camera, quality levels) and 2D map
    pwa/                 install card, update prompt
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
tests/unit/              unit tests
tests/e2e/               browser tests (Playwright, local Supabase only)
docs/                    this documentation
```

## Key decisions

| Decision | Why |
| --- | --- |
| Business rules in Postgres functions (`create_reservation`, `record_payment`, `review_payment`, `change_booking_status`…) | One place to enforce availability, transitions and money rules, safe under concurrency, and impossible to skip from a modified client |
| Exclusion constraint on `bookings (pool_id, tstzrange)` | Overlapping active bookings are rejected by the database even under simultaneous requests (tested with 12 parallel requests) |
| `SECURITY DEFINER` + `require_permission()` inside every staff function | Functions are callable by `authenticated`, but each one checks the caller's role-derived permission |
| Service-role key used only server-side, after an explicit permission check | Needed for private uploads, staff invitations, rate limits and first-run setup |
| Guest access via reference and code (or private link), remembered in an HMAC-signed httpOnly cookie | No customer email or token in URLs or logs after lookup |
| Money as `numeric(12,2)` in SQL and integer centavos in TypeScript | No floating-point drift |
| Payments, proofs, refunds, receipts, status history and audit logs are append-only | Financial integrity; corrections are made with new records (refunds, voids) |
| Every page renders per request (`connection()`) | Prices, availability and permissions are always current |

## Data flow examples

**Online booking:** `/book` wizard → `GET /api/availability`, `GET /api/day`, `POST /api/quote` → `POST /api/bookings` (zod, rate limit) → `create_reservation()` (locks the facility, re-quotes price, checks capacity/notice/maintenance/overlap, sets a payment hold) → private link and code + signed guest cookie.

**Payment proof:** `POST /api/bookings/:ref/payments` → guest access check (`get_guest_booking`) → content-sniffed file → private bucket → `submit_customer_payment()` (pending, never auto-verified) → staff notification.

**Verification:** Admin → Payments → proof opened via `/api/admin/files` (permission check + 60-second signed URL) → `review_payment()` → receipt number, booking reconciled (auto-confirm when the deposit is covered).

## The 3D resort

Everything is built in code from simple shapes, so there are no model files to download. It loads after the page is usable and only when the device can run it. `quality.ts` picks low, medium or high from the device, and drops a level if frames are slow. It stops drawing when it is off screen or nothing moves, and follows the reduced motion setting. Without WebGL, or if 3D fails, the same facilities work from a still picture and the 2D map. Positions, buildings and labels live in `src/lib/resort-layout.ts`, traced from the site plan. Both the 3D view and the 2D map read from it. Try `/explore?quality=low`, `medium`, `high` or `none`.

The database still calls facilities `pools` (table, columns and `/admin/pools`). Renaming them would have broken existing data for no benefit.
