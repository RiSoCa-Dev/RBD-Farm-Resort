# Test results

Run on 2026-12-26 (Node 22, PostgreSQL 16 for the database tests, a local Supabase stack in Docker for the browser tests, Chromium). Only tests that ran are listed as passed.

| Check | Command | Result |
| --- | --- | --- |
| Types, lint | `npm run typecheck`, `npm run lint` | Passed, no errors |
| Unit tests | `npm test` | 27 of 27 passed |
| Database tests | `npm run test:db` | 7 of 7 suites and 2 simultaneous booking tests passed |
| Production build | `npm run build` | Passed |
| Browser tests | `npm run test:e2e` | All passed against the production build |
| Upgrade | December 25 database plus the price update gives the same schema as a new setup | Passed |

## What the browser tests cover

- **Booking:** walk-in visit (4 guests and 2 cottages, ₱1,400), private pool (₱4,500), whole public pool (₱9,000, no entrance or cottage fees, walk-ins close),  room for 2 nights with extra guests (₱4,200), event. Receipt upload stays unverified. A fake image is refused. Prices sent by a browser are ignored.
- **When things go wrong:** connection lost while sending (books once), someone else takes the slot first, wrong lookup code, no WebGL, offline.
- **Admin:** walk-in booking, reschedule, payment, automatic confirmation, price change reaching the site without touching old bookings, blocked date, check-in with the voucher token, pages staff may not open.
- **Screens:** every public page at 360x800, 375x812, 390x844, 393x873, 412x915, 820x1180 and 1440x900, and admin pages at four of those sizes, with no sideways scrolling and no browser errors.
- **App:** manifest, icons, service worker, no private pages stored, offline page and recovery.

The database tests cover room and event overlaps, a full session, 12 groups racing for the last places, 12 requests for one private pool slot, expired holds, promotions, special dates and permissions for each role. They also cover official prices, whole-pool reservations and walk-ins keeping each other out (including 20 requests at once), and cottage limits. Scanning was also tried with a simulated camera showing a real voucher code.

## Not tested

- **Real phones.** Sizes and touch were simulated, and 3D ran on a software renderer, so real frame rates are unknown. Try a mid-range Android phone and an iPhone before launch.
- **Safari and Firefox.** Only Chromium ran.
- **Your live Supabase and Vercel projects.**
- **Real emails.** No email key was available, so sends are logged as skipped.
- **PayMongo.** Signature and duplicate handling are tested with made-up messages, not with PayMongo.

## Known limitations

- The pool, entrance and cottage prices are official. The room and event area have no price yet, so guests are asked to get in touch. The number of cottages (7), hours and policies still need confirming. Address, contacts and accounts are blank until you add them.
- The 3D layout was traced from the site plan picture. Positions and proportions follow it, but the metres are estimates and the pictures are illustrations.
- The function room, reception and kiddie pool appear in the 3D view and map for guidance. They can't be booked on their own.
- GCash, Maya and bank payments are checked by hand. There is no "Pay online" button yet.
- No push or SMS notifications.
- One promotion per booking. Guests can't reschedule by themselves.
