# Payment workflow

There is **no live payment gateway**. Guests pay in their own GCash, Maya or bank app and staff verify by hand. The system never marks a payment as paid because a screenshot was uploaded.

## Amounts

- **Deposit**: 30% of the total (provisional), set in Settings or per facility. It is part of the total, not an extra charge.
- **Balance**: total − verified payments + refunds. Shown everywhere from the `booking_balances` view.
- **Full payment online**: allowed when `booking.allow_full_payment` is on.

## Guest payment by GCash, Maya or bank transfer

1. A method appears only after its account name and number are saved in Admin > Settings.
2. After booking, the guest sees the account details and the amount due.
3. They upload proof (JPG, PNG, WebP or PDF, max 5 MB) with the reference number.
4. The server checks access to the booking, rate-limits uploads, verifies the file by its content (magic bytes), stores it in the private `payment-proofs` bucket with a random name and records a **pending** payment. The booking moves to **Payment Verification** and staff are notified.

## Staff verification

1. **Admin → Payments → Needs verification** lists pending payments (oldest first).
2. Open a payment: the proof is shown through a 60-second signed link; duplicate GCash reference numbers are flagged.
3. **Verify** requires ticking that the money was actually received (checked in the GCash/bank app or cash drawer). **Reject** requires a reason, which is sent to the customer.
4. `review_payment()` (needs `payments.verify`):
   - can change a payment only once (pending → verified/rejected);
   - verified: issues a receipt number `OR-YYYY-000001`; if the fee is covered and nothing else is pending, the booking is confirmed automatically;
   - rejected: the booking returns to Awaiting Payment.
5. Overpayments are refused (`OVERPAYMENT`).

## Cash and other payments recorded by staff

From the reservation page, **Record payment**: amount, method (cash, GCash, bank transfer, other), type and reference. A user with `payments.verify` records it as verified immediately (receipt issued); otherwise it waits for a cashier.

## Receipts

Every verified payment has a printable acknowledgement receipt (Admin → Payments → payment → Receipt) with the running balance. It states that it is not an official BIR receipt unless issued with one.

## Refunds

**Refund** on the reservation page (needs `refunds.manage`): amount (cannot exceed net paid), method, optional link to the original payment, reference and reason. Refunds are append-only and appear in financial reports. The deposit's refundability follows the setting `booking.fee_refundable` (shown as a warning).

## Online gateway (prepared, off)

`POST /api/webhooks/paymongo` is ready for PayMongo Checkout and answers 404 until `PAYMONGO_WEBHOOK_SECRET` is set.

- It checks PayMongo's signature on the raw message and refuses messages older than 5 minutes.
- `record_gateway_payment()` applies each event once. A payment that doesn't match a booking or exceeds the balance goes to staff for review.
- Test events are refused when `PAYMONGO_LIVE=true`.

**Still to do before using it:** a PayMongo merchant account, a "Pay online" button that creates a Checkout session with the booking reference as `reference_number`, and an end-to-end test in PayMongo's test mode. The webhook follows PayMongo's documentation but has not been tested with PayMongo.

## Integrity rules (enforced in the database)

- Payments cannot be deleted; amount, method, booking and reference cannot change after creation.
- Proofs, receipts, refunds and status history are append-only.
- Customers can never verify their own payments; the submission function is server-only.
- All money is `numeric(12,2)`.

## Financial reports

**Admin → Reports** (needs `reports.financial` for money): payments received (by payment date), refunds, expenses, net cash movement, booking sales (by visit date), average booking value, outstanding receivables, payments under review, breakdowns by pool, method and expense category, plus CSV export and print.
