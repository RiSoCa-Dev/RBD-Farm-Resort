# Deployment (Vercel + Supabase)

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
   - Optional `RESEND_API_KEY`, `EMAIL_FROM` (verify your sending domain in Resend first)
3. Deploy, open `https://your-domain/setup`, create the Super Admin, then **delete `SETUP_TOKEN`** and redeploy.
4. Add your custom domain in Vercel and update `NEXT_PUBLIC_SITE_URL` and the Supabase Auth URLs to match.

Never use a preview deployment connected to the production database for testing bookings: preview URLs are public.

## 3. Go-live checklist

Work through **Admin → Settings → Launch checklist**. In short:

- [ ] Real resort name, address, map link, phone, email and social links (Website Content)
- [ ] Confirm operating hours, booking mode and booking periods
- [ ] Confirm each pool's price, capacity and depth; upload real photos; tick *Published*
- [ ] Confirm the reservation fee, refundability, payment window and cancellation policy
- [ ] Enter the GCash account name/number (and QR) — GCash stays hidden until this is set
- [ ] Replace placeholder hero and gallery images
- [ ] Create staff accounts with the least role they need
- [ ] Optional: configure email (Resend) and test a booking end-to-end

## 4. Operations

- **Expired holds** are released automatically whenever availability is checked, a booking is created or the dashboard loads. If you want a strict schedule as well, enable `pg_cron` in Supabase and run `select public.expire_stale_holds();` every 15 minutes.
- **Monitoring**: Vercel logs show server errors; Supabase logs show database errors. Admin → Activity Logs is the business audit trail.
- **Updates**: add new SQL as new migration files; never edit a migration that is already applied in production.
