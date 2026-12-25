# Security

## Authentication & accounts

- Supabase Auth with email + password; sessions refreshed in `src/proxy.ts`; `/admin` and `/account` require sign-in.
- **No default or shared credentials.** The first Owner is created once through `/setup`, protected by a server-side `SETUP_TOKEN` (≥ 24 chars, timing-safe comparison) and a database advisory lock; `bootstrap_first_admin` refuses once any Owner exists.
- Staff accounts are created by a user with `users.manage` (invitation email or a temporary password that must meet the password policy). Deactivated accounts lose all staff permissions immediately (`has_permission`/`is_staff` require `is_active`).
- At least one active Owner is always required; users cannot deactivate themselves or remove their own Owner role; only Owners can grant or remove it.
- Login redirects only to same-site paths (`safeNext`).

## Authorization (defence in depth)

1. **UI** hides actions the role cannot perform.
2. **Server actions / route handlers** check the permission (`actionUser(permission)`, `requirePermission`).
3. **Database** enforces it again:
   - RLS on every table; anonymous users have no write grants;
   - bookings, payments, proofs, refunds, receipts and history can only be written through `SECURITY DEFINER` functions that call `require_permission()`;
   - direct table writes (expenses, content, pricing, employees, settings) are limited by RLS policies per permission;
   - function `EXECUTE` is revoked from `public` and granted deliberately per role.

## Data integrity

- Overlapping bookings are impossible (exclusion constraint + row lock + idempotency key).
- Payments: no delete; immutable core fields; status changes only once from pending. Proofs, receipts, refunds, status history and audit logs are append-only.
- Expenses cannot be deleted; voiding needs `expenses.void` and a reason; voided rows are frozen.
- Setting metadata (`is_public`, category) cannot be changed from the app.
- Money stored as `numeric(12,2)`; parsed as integer centavos in TypeScript.

## Customer & guest privacy

- Public availability never returns customer data.
- Guests open a booking with its reference and a 10-character code, or a private 48-character link. Only hashes of both are stored. Bookings made before codes existed use reference and email. After lookup, access is remembered in an **HMAC-signed, httpOnly, SameSite=Lax** cookie for 2 hours, so emails and tokens are not kept in URLs.
- Lookups and submissions are rate-limited per hashed IP.

## Files

- Uploads are validated by **content** (magic bytes), not file name or browser type; allow-listed types only; size limits (5 MB proofs/receipts, 8 MB images); random file names.
- Payment proofs and expense receipts live in **private** buckets. Staff open them through `/api/admin/files`, which checks the permission and returns a **60-second signed URL** created with the staff member's own session (Storage RLS applies too).
- Public images go to the `media` bucket only after a `content.manage`/`pools.manage` check.

## Secrets

- `SUPABASE_SECRET_KEY`, `SETUP_TOKEN`, `GUEST_ACCESS_SECRET`, `RESEND_API_KEY` are server-only (`server-only` imports; never `NEXT_PUBLIC_`).
- The service-role client is used only after an explicit authorization check: file storage, staff invitations, rate limiting, first-run setup.
- `.env*` files are git-ignored (except `.env.example`, which contains no values).

## Web protections

- Security headers: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, HSTS; `X-Powered-By` disabled.
- Server Actions have Next.js origin checks; the payment upload route also checks `Origin`.
- CSV exports neutralise spreadsheet formulas (`=`, `+`, `-`, `@`) and are logged with the actor.
- Database error messages are mapped to friendly text; internal details are not shown to users.
- The QR code holds a separate random token that works only for signed-in staff with `checkin.manage`. It never opens the booking for anyone else.
- The reminder job and the payment webhook need a secret or a valid signature, and are off without one.
- The service worker never stores booking, account, admin or API responses.
- Search inputs are sanitised before being used in PostgREST filters; IDs are validated as UUIDs; all form input is validated with zod on the server.

## Honest notifications

Email is sent only if `RESEND_API_KEY` and `EMAIL_FROM` are configured; every attempt is logged as `sent`, `failed` or `skipped`. SMS is not connected and is never claimed.

## Reporting a vulnerability

Contact the resort's system administrator. Do not test against the production site without permission.

## Known limitations / recommendations

- Add a Content-Security-Policy once the final image/analytics hosts are known.
- Consider enabling Supabase MFA for Owner accounts and leaked-password protection in Supabase Auth.
- Rate limits are per server instance window stored in Postgres; add a WAF/edge rate limit (e.g. Vercel Firewall) for high traffic.
