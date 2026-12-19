# RBD Farms Resort & Leisure — Booking & Resort Management System

A complete online booking and resort management system for **RBD Farms Resort & Leisure**: a public website, a customer booking portal with live availability and GCash proof of payment, and a role-based admin for reservations, payments, expenses and financial reports.

Built with **Next.js 16 (App Router, TypeScript)**, **Supabase** (PostgreSQL, Auth, Storage, Row Level Security, Realtime) and **Tailwind CSS v4**, in the resort's royal blue, gold and white brand.

> **Before launch:** pool prices, capacities, the ₱1,000 reservation fee, hours and policies are *draft values* from an older design. Pools start unpublished and contact details start blank until an administrator confirms them in **Admin → Settings → Launch checklist**.

## What's inside

| Area | Highlights |
| --- | --- |
| Public website | Home (hero, pools, live availability, amenities, gallery, how to book, contact), pool pages, amenities, gallery with lightbox, how-to-book, contact form, policies |
| Booking portal | 4-step wizard, live calendar, server-side price quotes, double-booking prevention in the database, payment-window hold, GCash proof upload, booking tracking by reference + email or private link, online cancellation |
| Admin | Overview dashboard, bookings (search, filters, CSV), reservation detail (status workflow, edits, payments, refunds, history), booking calendar (month/week/day + maintenance), pools, pricing rules & holidays, customers, payment verification queue with secure proof viewer and printable receipts, expenses (receipts, void with reason), financial & operational reports (charts, CSV, print), employees, website content & gallery, realtime notifications, users & roles, activity logs, settings & launch checklist |
| Security | RLS on every table, business rules in `SECURITY DEFINER` functions with permission checks, immutable payments and audit logs, private storage with 60-second signed URLs, content-sniffed uploads, rate limits, no default credentials |

## Quick start

```bash
npm install
cp .env.example .env.local      # fill in Supabase keys, SETUP_TOKEN, GUEST_ACCESS_SECRET
# apply supabase/migrations/*.sql, then supabase/seed.sql (see docs/INSTALLATION.md)
npm run dev                     # http://localhost:3000
# open /setup once to create the first Super Admin with your SETUP_TOKEN
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build / server |
| `npm run lint` | ESLint (Next.js + React rules) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Unit tests (Node test runner): money, dates, validation, CSV, uploads, error mapping |
| `npm run test:db` | Database tests on a local PostgreSQL: booking engine, payments, RLS/RBAC, admin modules, reports, and a 12-way concurrent double-booking race |

## Documentation

- [Installation](docs/INSTALLATION.md) · [Deployment](docs/DEPLOYMENT.md)
- [Project architecture](docs/PROJECT-ARCHITECTURE.md) · [Database schema](docs/DATABASE-SCHEMA.md)
- [Booking workflow](docs/BOOKING-WORKFLOW.md) · [Payment workflow](docs/PAYMENT-WORKFLOW.md)
- [Admin guide](docs/ADMIN-GUIDE.md) · [Customer guide](docs/CUSTOMER-GUIDE.md)
- [Security](docs/SECURITY.md) · [Test results](docs/TEST-RESULTS.md)
