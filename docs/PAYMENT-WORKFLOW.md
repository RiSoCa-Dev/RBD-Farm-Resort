# Payment workflow

There is **no live payment gateway**. GCash payments are made by the customer in their own GCash app and verified manually by staff. The system never marks a payment as paid because a screenshot was uploaded.

## Amounts

- **Reservation fee**: setting `booking.reservation_fee` (draft value ₱1,000 — confirm before launch). It is part of the total, not an extra charge. It can never exceed the booking total.
- **Balance**: total − verified payments + refunds. Shown everywhere from the `booking_balances` view.
- **Full payment online**: allowed when `booking.allow_full_payment` is on.

## Customer GCash payment

1. GCash appears as a payment option only after an administrator enters the account name and number (Admin → Settings → GCash).
2. After booking, the customer sees the GCash details and the amount due.
3. They upload proof (JPG, PNG, WebP or PDF, max 5 MB) with the GCash reference number.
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

**Refund** on the reservation page (needs `refunds.manage`): amount (cannot exceed net paid), method, optional link to the original payment, reference and reason. Refunds are append-only and appear in financial reports. The reservation fee's refundability follows the setting `booking.fee_refundable` (shown as a warning).

## Integrity rules (enforced in the database)

- Payments cannot be deleted; amount, method, booking and reference cannot change after creation.
- Proofs, receipts, refunds and status history are append-only.
- Customers can never verify their own payments; the submission function is server-only.
- All money is `numeric(12,2)`.

## Financial reports

**Admin → Reports** (needs `reports.financial` for money): payments received (by payment date), refunds, expenses, net cash movement, booking sales (by visit date), average booking value, outstanding receivables, payments under review, breakdowns by pool, method and expense category, plus CSV export and print.
