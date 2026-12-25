# RBD Farm and Resort

Interactive 3D resort explorer, booking app and admin for **RBD Farm and Resort**. "Relax. Breathe. Discover."

Built with Next.js 16 (App Router, TypeScript), React Three Fiber, Supabase (PostgreSQL, Auth, Storage, Row Level Security) and Tailwind CSS v4. It installs on phones as an app.

> **Before launch:** every price, guest limit, schedule and policy is a provisional demo value. Contact details, address and payment accounts start blank. The 3D layout follows the resort's site plan picture, but it and the pictures are illustrations, not photos. Work through **Admin > Settings > Launch checklist**.

## What's inside

| Area | Highlights |
| --- | --- |
| Explore | 3D resort with the six facilities, tap to fly to each one, quality that adapts to the phone, 2D map, and a still picture when 3D isn't available |
| Booking | 7 steps, guest checkout, live availability, prices worked out by the database, 30% deposit, voucher with QR code, lookup by reference and code |
| Facilities | Public pool (whole pool, or walk-in sessions with cottages), private pool (exclusive), room unit (nights), event area (packages). Fishpond and parking are information only |
| Admin | Dashboard, QR check-in, bookings, calendar, facilities and prices, special prices, promos, special dates, payments, expenses, reports, website content, staff roles, settings |
| App | Installable, offline page, update prompt. Never stores or sends bookings while offline |

## Quick start

```bash
npm install
cp .env.example .env.local      # then fill it in
# create the database: docs/INSTALLATION.md
npm run dev                     # http://localhost:3000, then open /setup once to create the Owner
```

Already running the December 19 version? Follow [Updating an existing site](docs/DEPLOYMENT.md#updating-an-existing-site) first.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev`, `npm run build`, `npm start` | Development server, production build, production server |
| `npm run lint`, `npm run typecheck` | Code checks |
| `npm test` | Unit tests |
| `npm run test:db` | Database tests on a local PostgreSQL, including simultaneous bookings |
| `npm run test:e2e` | Browser tests against a **local** Supabase stack |

## Documentation

- [Installation](docs/INSTALLATION.md), [Deployment and updates](docs/DEPLOYMENT.md)
- [Admin guide](docs/ADMIN-GUIDE.md), [Pricing guide](docs/PRICING-GUIDE.md), [Guest guide](docs/CUSTOMER-GUIDE.md), [App (PWA) guide](docs/PWA-GUIDE.md)
- [Booking workflow](docs/BOOKING-WORKFLOW.md), [Payment workflow](docs/PAYMENT-WORKFLOW.md)
- [Architecture](docs/PROJECT-ARCHITECTURE.md), [Database](docs/DATABASE-SCHEMA.md), [Security](docs/SECURITY.md)
- [Test results and limitations](docs/TEST-RESULTS.md)
