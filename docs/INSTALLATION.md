# Installation

## Requirements

- Node.js 20.9+ (tested on Node 22)
- A Supabase project (free tier works) — or the Supabase CLI for a local stack
- Optional: PostgreSQL 15+ locally to run the database tests

## 1. Install dependencies

```bash
npm install
```

## 2. Create the database

Apply the SQL files **in order** to your Supabase project. Either:

**Supabase CLI (recommended)**

```bash
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF
npx supabase db push            # applies supabase/migrations/*
psql "$SUPABASE_DB_URL" -f supabase/seed.sql
```

**or the SQL editor** in the Supabase dashboard: paste and run each file of `supabase/migrations/` in filename order, then `supabase/seed.sql`.

| File | Contents |
| --- | --- |
| `20261219000001_core.sql` | Enums, profiles, roles, permissions, permission helpers |
| `20261219000002_resort.sql` | Settings, pools, periods, pricing rules, holidays, amenities, gallery, employees, setup checklist |
| `20261219000003_operations.sql` | Customers, bookings (with the no-overlap constraint), payments, proofs, refunds, receipts, expenses, notifications, audit log, rate limits |
| `20261219000004_booking_engine.sql` | All booking/payment business functions |
| `20261219000005_reporting.sql` | Dashboard and financial report functions |
| `20261219000006_security.sql` | Row Level Security, grants, storage buckets and policies |
| `20261219000007_realtime.sql` | Realtime publication for staff notifications |
| `20261219000008_admin_extras.sql` | Export logging |
| `20261225000001_facilities.sql` | The six facilities, packages, extras, sessions, special dates, promotions, announcements, reviews, FAQs, check-in records |
| `20261225000002_reservation_engine.sql` | Availability, prices, bookings for all facilities, QR check-in, reminders |
| `20261225000003_reports_and_privileges.sql` | Dashboard and reports, gateway payments, function permissions |
| `20261226000001_official_prices.sql` | Official prices, whole-pool reservations, walk-in entrance and cottages |
| `seed.sql` | **Draft** settings, amenities, expense categories, launch checklist |

The seed creates **no user accounts and no passwords**.

## 3. Configure Supabase Auth

In **Authentication → URL Configuration**:

- Site URL: your site URL (e.g. `http://localhost:3000`)
- Redirect URLs: add `http://localhost:3000/auth/callback` and your production `https://your-domain/auth/callback`

Optional: configure custom SMTP under **Authentication → Emails** so staff invitations and password resets are delivered reliably.

## 4. Environment variables

```bash
cp .env.example .env.local
```

| Variable | Required | Notes |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | yes | Publishable (anon) key. `NEXT_PUBLIC_SUPABASE_ANON_KEY` also accepted |
| `SUPABASE_SECRET_KEY` | yes | Secret / service-role key. **Server only.** `SUPABASE_SERVICE_ROLE_KEY` also accepted |
| `NEXT_PUBLIC_SITE_URL` | yes | Used for email links and auth redirects |
| `SETUP_TOKEN` | for first run | ≥ 24 random characters; remove after the first admin exists |
| `GUEST_ACCESS_SECRET` | recommended | Signs the guest booking cookie. Falls back to the secret key if unset |
| `CRON_SECRET` | optional | At least 16 random characters. Lets Vercel send the daily visit reminders |
| `PAYMONGO_WEBHOOK_SECRET`, `PAYMONGO_LIVE` | optional | Leave blank. See [Payment workflow](PAYMENT-WORKFLOW.md#online-gateway-prepared-off) |
| `RESEND_API_KEY`, `EMAIL_FROM` | optional | Enables booking/payment emails. Without them, emails are logged as *skipped* |

Generate random values with `openssl rand -hex 32`.

## 5. Run

```bash
npm run dev
```

## 6. Create the first administrator

1. Open `http://localhost:3000/setup`.
2. Enter your name, email, a strong password and the `SETUP_TOKEN`.
3. The page works only while **no Owner exists** (enforced in the database with a lock). Afterwards it redirects to the login page.
4. Remove `SETUP_TOKEN` from the environment.

Then sign in at `/auth/login`, open **Admin → Settings → Launch checklist** and work through it (contact details, GCash account, prices, photos, staff accounts).

## Running the tests

```bash
npm run lint
npm run typecheck
npm test                 # unit tests
npm run build
# Database tests: needs a local PostgreSQL superuser (defaults: postgres/postgres on localhost:5432)
PGPASSWORD=postgres npm run test:db
```

`test:db` creates a throwaway `rbd_test` database, loads a minimal stand-in for Supabase's `auth`/`storage` schemas, applies every migration and the seed, and runs the suites in `supabase/tests/`.

Browser tests need Docker and a local Supabase stack. They refuse to run against any other database.

```bash
npx supabase start && npx supabase db reset   # put the printed keys in .env.local
npx playwright install chromium
npm run build && npm start                    # in one terminal
npm run test:e2e                              # in another
```
