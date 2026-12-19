# Test results

Run on 2026-12-19 in the build environment (Linux, Node 22.23, PostgreSQL 16, Next.js 16.5.3). Only tests that were actually executed are reported as passed.

## Summary

| Check | Command | Result |
| --- | --- | --- |
| Type checking | `npm run typecheck` | ✅ Passed (0 errors) |
| Lint | `npm run lint` | ✅ Passed (0 errors, 0 warnings) |
| Unit tests | `npm test` | ✅ 18 / 18 passed |
| Database tests | `npm run test:db` | ✅ 6 / 6 suites passed + concurrency test passed |
| Production build | `npm run build` | ✅ Passed (all routes compiled) |
| HTTP smoke test (`next start`, no Supabase configured) | curl | ✅ Public pages 200; `/admin*` redirect to login; admin export/file APIs return 403 anonymously; unknown page 404; security headers present |
| End-to-end browser tests (Playwright) | — | ⚠️ **Not executed** (see below) |
| Full-stack test against a real Supabase project | — | ⚠️ **Not executed** (see below) |

## Unit tests (`tests/unit`)

- **money** — peso parsing (commas, ₱, decimals), rejection of negative/invalid/oversized values, exact centavo sums (no float drift).
- **dates** — Manila "today" across the UTC midnight boundary, month/year/leap-day arithmetic, strict ISO date validation, calendar grid, report range presets.
- **validation** — booking request normalisation (name, PH mobile, email), rejection of bad dates, guests, unaccepted terms, injected IDs and unknown payment methods; peso amount schema; staff payment and expense schemas; password policy.
- **security helpers** — CSV formula-injection neutralisation and quoting; database error mapping without leaking internals; file type detection by content; upload allow-list and size limits.

## Database tests (`supabase/tests`)

Run against a fresh database with every migration and the seed applied, using a minimal emulation of Supabase's `auth`, `storage` and API roles (`anon`, `authenticated`, `service_role`).

| Suite | Covers |
| --- | --- |
| `01_public_access` | Anonymous visitors see only published pools and public settings; availability has no customer data; no direct writes; private settings hidden |
| `02_booking_payment_flow` | Online booking → hold → proof submission (not treated as paid) → verification → receipt → auto-confirm → cash balance → fully paid; validation errors (capacity, dates, period, input); overlap rejection (`SLOT_TAKEN`); idempotent re-submit; guest lookup by reference + email or token; check-in only on the booking date and only with permission; guest cancellation; hold expiry; payment immutability, single review, overpayment refusal |
| `03_maintenance_and_edits` | Maintenance conflicts and written resolutions; blocked pools hidden from availability; cancelling maintenance restores availability; booking edits with re-quoting and capacity checks; discount permission; total-below-paid guard; weekend and holiday pricing rules |
| `04_finance_and_reports` | Refund limits; expenses; financial report totals, series and breakdowns; dashboard figures; role restrictions on financial data |
| `05_rbac_and_audit` | Per-role visibility (staff, receptionist, cashier, manager, customer); private storage access; role assignment safeguards (last Super Admin, self-demotion, Super Admin only by Super Admin); deactivation; audit trail entries |
| `06_admin_modules` | RLS on admin-written tables (expenses, pricing, employees, settings), expense recorder stamping, no delete, void permission and frozen voided rows, content vs. booking settings permissions, setting metadata lock, weekend pricing rule, export logging with actor |
| `concurrency.sh` | **12 parallel anonymous requests for the same pool/date/period → 1 booking created, 11 rejected with `SLOT_TAKEN`, 1 row stored** |

Latest output:

```
PASS 01_public_access.sql
PASS 02_booking_payment_flow.sql
PASS 03_maintenance_and_edits.sql
PASS 04_finance_and_reports.sql
PASS 05_rbac_and_audit.sql
PASS 06_admin_modules.sql
    concurrent requests: 12, succeeded: 1, rejected SLOT_TAKEN: 11, rows stored: 1
PASS concurrency.sh
```

## Not executed (and why)

- **Playwright end-to-end tests** and **Vitest** could not be installed: the build environment's package-install hook blocked adding these dev dependencies. The `test:e2e` script is a placeholder until Playwright is added (`npm i -D @playwright/test && npx playwright install`).
- **Supabase CLI local stack** could not be installed for the same reason, so the app was not exercised against real Supabase Auth, Storage and PostgREST. The database logic was tested directly in PostgreSQL with an emulation of the Supabase roles, and the web app was built and smoke-tested without a backend.
- **Email delivery** (Resend) was not tested; no API key was available. The code logs such emails as *skipped*.

## Recommended before go-live

1. Create a Supabase staging project, apply migrations + seed, set the environment variables and deploy a preview.
2. Manually walk through: first-run setup → publish a pool → online booking → GCash proof upload → verification → receipt → check-in → completion → report totals.
3. Add Playwright tests for the booking wizard and payment verification against that staging project.
