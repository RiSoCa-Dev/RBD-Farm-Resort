# Deployment (Vercel + Supabase)

## Updating an existing site

If the December 19 version is already live, **update the database before the new code goes live**. The old code can't use the new database, so do both together at a quiet time.

1. In Supabase, make a backup (**Database > Backups**, or `pg_dump`).
2. Run the three `supabase/migrations/20261225*.sql` files in order in the SQL Editor, once.
3. Straight after, merge the pull request and wait for Vercel to finish.
4. Open **Admin > Facilities** and **Settings** and confirm the prices, hours, deposit and accounts.

What happens to your data: bookings, payments, customers and staff logins are kept. The three old demo pools are archived, with their past bookings. The resort name, tagline and policy texts change only if they still had the original demo wording. Guests with an old booking can still open it with their reference and email.

To go back, restore the backup and redeploy the previous version in Vercel.

## 1. Supabase (production project)

1. Create a project in the region closest to your guests (e.g. Singapore).
2. Apply `supabase/migrations/*` in order and then `supabase/seed.sql` (see [INSTALLATION](INSTALLATION.md)).
3. **Authentication → URL Configuration**: Site URL `https://your-domain`, redirect URL `https://your-domain/auth/callback`.
4. **Authentication → Emails**: set up custom SMTP so invitations and password resets are delivered (Supabase's built-in sender is rate-limited and meant for testing).
5. **Storage**: the migrations create three buckets — `media` (public images), `payment-proofs` and `expense-receipts` (private). Do not make the private buckets public.
6. **Database → Backups**: confirm daily backups (Pro plan adds point-in-time recovery). Financial records are never deleted by the app, so backups are the safety net for operator mistakes at the database level.

## 2. Vercel

1. Import the GitHub repository into Vercel (framework: Next.js, default build command `next build`).
2. Add environment variables for **Production** (and Preview if you use a separate Supabase project):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (mark as *Sensitive*)
   - `NEXT_PUBLIC_SITE_URL=https://your-domain`
   - `GUEST_ACCESS_SECRET` (random 32+ chars)
   - `SETUP_TOKEN` (only until the first admin is created)
   - Optional `CRON_SECRET` (16+ random characters) for visit reminders. `vercel.json` runs them daily at 9:00 AM Manila time
   - Optional `RESEND_API_KEY`, `EMAIL_FROM` (verify your sending domain in Resend first)
3. Deploy, open `https://your-domain/setup`, create the Owner, then **delete `SETUP_TOKEN`** and redeploy.
4. Add your custom domain in Vercel and update `NEXT_PUBLIC_SITE_URL` and the Supabase Auth URLs to match.

Never use a preview deployment connected to the production database for testing bookings: preview URLs are public.

## 3. Go-live checklist

Work through **Admin → Settings → Launch checklist**. In short:

- [ ] Address, map coordinates, phone, email and social links (Website content)
- [ ] Every price, package, session, opening hour and guest limit (Facilities)
- [ ] Deposit, hold times and cancellation policy (Settings, Website content)
- [ ] GCash, Maya or bank account. Send ₱1 to each to be sure
- [ ] Real photos in place of the 3D concept pictures, and the sample reviews removed
- [ ] Turn off **Show rates as provisional**
- [ ] A login for each staff member, with the smallest role that works
- [ ] Email (Resend), then one full test booking: book, pay, verify, scan at the gate

## 4. Operations

- **Expired holds** are released automatically whenever availability is checked, a booking is created or the dashboard loads. If you want a strict schedule as well, enable `pg_cron` in Supabase and run `select public.expire_stale_holds();` every 15 minutes.
- **Monitoring**: Vercel logs show server errors; Supabase logs show database errors. Admin → Activity log is the business audit trail.
- **Updates**: add new SQL as new migration files; never edit a migration that is already applied in production.
