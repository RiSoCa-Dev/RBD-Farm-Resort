# Booking workflow

## Guest booking (online)

Seven steps: facility, date, schedule, guests, review, payment, confirmation. No account is needed.

| Facility | Schedule | Shared or exclusive |
| --- | --- | --- |
| Public pool, walk-in | One session a day part (morning, afternoon, evening), optional cottages | Shared, up to the session's guest limit. Closed while the whole pool is reserved |
| Public pool, whole pool | The full opening day | One group. Not possible once walk-in guests are booked |
| Private pool | Package, start time, optional extra hours | One group at a time |
| Room unit | Check-in date and nights | One stay at a time. Check-out day is free for the next guest |
| Event area | Package, start time, optional extra hours | One event at a time |

1. The calendar and times come from `get_facility_calendar()` and `get_day_options()`. The live price comes from `quote_reservation()`.
2. `create_reservation()` runs as one transaction. It locks the facility, checks dates, notice, opening hours, special dates, blocks and guest limits, works out the price itself, and stores the booking. An exclusion constraint rejects overlaps, and the session limit is counted under the lock.
3. A repeated submission with the same key returns the same booking, so a lost connection can't book twice.
4. The guest gets a reference such as `RBD-2026-000001`, a 10-character verification code and a private link. The reference alone opens nothing.
5. Online payment starts as **Awaiting payment**, held for 24 hours. Pay at the resort starts as **Pending**, held for 24 hours, until staff confirm it. Both times are in Settings.
6. The guest uploads a receipt, which moves the booking to **Checking payment**. When staff verify enough to cover the deposit, the booking becomes **Confirmed** and the voucher shows its QR code.
7. At the gate staff scan the QR code: **Checked in**, then **Completed**. No-shows can be marked after the start time.

Unpaid holds expire automatically (`expire_stale_holds`) and the slot becomes available again.

## Statuses and transitions

| From | Allowed next | Who |
| --- | --- | --- |
| Pending | Awaiting Payment, Payment Verification, Confirmed, Cancelled, Rejected | Confirm/Reject/Cancel: `bookings.approve`; others `bookings.manage` |
| Awaiting Payment | Payment Verification, Confirmed, Cancelled, Rejected | same |
| Payment Verification | Awaiting Payment, Confirmed, Cancelled, Rejected | same |
| Confirmed | Checked In, Cancelled, No Show | Check-in: `checkin.manage`; No-show: `bookings.manage`; Cancel: `bookings.approve` |
| Checked In | Completed | `bookings.manage` |
| Completed, Cancelled, Rejected, No Show | — (final) | |

Confirming without a verified deposit needs an **override reason** (logged). Every change is stored in `booking_status_history` and the activity log.

## Walk-in, phone and admin bookings

Staff with `bookings.manage` create bookings from **Admin > Bookings > New booking**. The same availability and overlap rules apply. Staff bookings start as **Pending** with no payment hold.

## Editing a booking

`update_reservation()` lets staff change facility, schedule, guests, extras, notes and discount. It re-checks availability (excluding the booking itself) and re-quotes the price. Discounts need `bookings.approve`. The new total cannot be lower than what was already paid.

## Cancellations

- **Customer**: from the tracking page, until `booking.cancellation_cutoff_hours` before the start. Unpaid bookings cancel immediately; paid bookings become a **cancellation request** for staff (refunds follow the policy).
- **Staff**: cancel with a reason; refunds are recorded separately (see [PAYMENT-WORKFLOW](PAYMENT-WORKFLOW.md)).

## Maintenance and blocked dates

`schedule_maintenance()` blocks a facility for a time range. If active bookings overlap, it returns the conflicts; a manager can proceed only with a written resolution (needs `bookings.approve`). Blocked times show as *Closed* to customers.

## Double-booking protection (summary)

1. A row lock handles booking attempts one at a time per facility.
2. An exclusion constraint on facility and time for exclusive facilities, and a counted limit for the public pool.
3. Idempotency key on each submission.
4. Verified by `supabase/tests/concurrency.sh`: 12 simultaneous requests for one slot make exactly 1 booking. `concurrency_capacity.sh` does the same for a nearly full session and the room.
