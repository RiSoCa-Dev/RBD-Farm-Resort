# Booking workflow

## Customer booking (online)

1. **Choose a pool** — only published, active pools are listed, with capacity and starting price.
2. **Choose a date and period** — the calendar shows available / partly booked / fully booked / closed days from `get_public_availability()`. Booking mode (`whole_day`, `time_slot`, `both`) decides which periods appear.
3. **Enter details** — name, mobile, email, number of guests (checked against pool capacity), special requests, payment method, and acceptance of the terms.
4. **Review & confirm** — the price is quoted by the server (`quote_price`), never taken from the browser.
5. `create_booking()` runs as one transaction:
   - locks the pool row (`FOR UPDATE`) so concurrent requests queue;
   - validates date (not past, minimum notice, maximum days ahead), period, capacity, maintenance blocks and pool status;
   - re-computes the price and reservation fee;
   - inserts the booking; the **exclusion constraint** rejects any overlap (`SLOT_TAKEN`);
   - is idempotent: a repeated submit with the same key returns the same booking.
6. The booking starts in **Awaiting Payment** with a payment hold (`booking.hold_hours`, default 24 h). The customer gets the reference `RBD-XXXXXXXX` and a private tracking link.
7. The customer pays the reservation fee (or full amount, if allowed) by GCash and uploads proof → **Payment Verification**.
8. Staff verify the payment → the booking is **Confirmed** automatically when the verified amount covers the reservation fee (setting `booking.auto_confirm_on_payment`).
9. On the day: **Checked In** (not allowed before the booking date) → **Completed**. Missed bookings: **No Show** (only after the start time).

Unpaid holds expire automatically (`expire_stale_holds`) and the slot becomes available again.

## Statuses and transitions

| From | Allowed next | Who |
| --- | --- | --- |
| Pending | Awaiting Payment, Payment Verification, Confirmed, Cancelled, Rejected | Confirm/Reject/Cancel: `bookings.approve`; others `bookings.manage` |
| Awaiting Payment | Payment Verification, Confirmed, Cancelled, Rejected | same |
| Payment Verification | Awaiting Payment, Confirmed, Cancelled, Rejected | same |
| Confirmed | Checked In, Cancelled, No Show | Check-in/No-show: `bookings.manage`; Cancel: `bookings.approve` |
| Checked In | Completed | `bookings.manage` |
| Completed, Cancelled, Rejected, No Show | — (final) | |

Confirming without a verified reservation fee needs an **override reason** (logged). Every change is stored in `booking_status_history` and the activity log.

## Walk-in, phone and admin bookings

Staff with `bookings.manage` create bookings from **Admin → Bookings → New reservation**. The same availability and overlap rules apply. Staff bookings start as **Pending** with no payment hold.

## Editing a booking

`update_booking()` lets staff change pool, date, period, guests, notes and discount. It re-checks availability (excluding the booking itself) and re-quotes the price. Discounts need `bookings.approve`. The new total cannot be lower than what was already paid.

## Cancellations

- **Customer**: from the tracking page, until `booking.cancellation_cutoff_hours` before the start. Unpaid bookings cancel immediately; paid bookings become a **cancellation request** for staff (refunds follow the policy).
- **Staff**: cancel with a reason; refunds are recorded separately (see [PAYMENT-WORKFLOW](PAYMENT-WORKFLOW.md)).

## Maintenance and blocked dates

`schedule_maintenance()` blocks a pool for a time range. If active bookings overlap, it returns the conflicts; a manager can proceed only with a written resolution (needs `bookings.approve`). Blocked times show as *Closed* to customers.

## Double-booking protection (summary)

1. Pool row lock serialises booking attempts per pool.
2. Exclusion constraint on `(pool_id, tstzrange(start_at, end_at))` for all active statuses.
3. Idempotency key on each submission.
4. Verified by `supabase/tests/concurrency.sh`: 12 simultaneous requests for the same slot → exactly 1 booking.
