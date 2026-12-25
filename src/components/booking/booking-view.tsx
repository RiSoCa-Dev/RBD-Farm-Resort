import Link from "next/link";
import { CheckCircle2, Clock3, Mail, Phone } from "lucide-react";
import { PrintButton } from "@/components/shared/print-button";
import { BookingStatusBadge, PaymentStateBadge, PaymentStatusBadge } from "@/components/shared/status-badge";
import { PaymentPanel, type PayTarget } from "@/components/booking/payment-upload-form";
import { CancelBookingDialog } from "@/components/booking/cancel-form";
import { Voucher, VoucherActions, type VoucherData } from "@/components/booking/voucher";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BOOKING_STATUS, PAYMENT_KIND, PAYMENT_METHOD, formatDateTime, peso } from "@/lib/format";
import type { PublicSettings } from "@/lib/settings";
import type { GuestBooking } from "@/types";
import { cn } from "@/lib/utils";

export function BookingView({ booking: b, settings, token, isNew, voucher, payTargets }: { booking: GuestBooking; settings: PublicSettings; token?: string; isNew?: boolean; voucher: VoucherData; payTargets: PayTarget[] }) {
  const net = Number(b.net_paid);
  const pending = Number(b.pending_amount);
  const balance = Number(b.balance_due);
  const fee = Number(b.reservation_fee);
  const depositDue = Math.max(0, Math.round((fee - net - pending) * 100) / 100);
  const payable = Math.max(0, Math.round((balance - pending) * 100) / 100);
  const waiting = ["pending", "awaiting_payment", "payment_verification"].includes(b.status);
  const active = waiting || ["confirmed", "checked_in"].includes(b.status);
  const canPay = active && payable > 0 && payTargets.length > 0;
  const cash = b.preferred_payment_method === "cash";
  const unpaid = net + pending <= 0;
  const canCancel =
    settings.allowCustomerCancellation &&
    (waiting || b.status === "confirmed") &&
    !b.cancellation_requested_at &&
    ((unpaid && b.status !== "confirmed") || hoursUntil(b.start_at) > settings.cancellationCutoffHours);

  return (
    <div className="mx-auto max-w-5xl">
      {isNew ? (
        <div role="status" className="mb-6 flex gap-4 rounded-[var(--radius-card)] bg-success-50 p-5">
          <CheckCircle2 className="size-7 shrink-0 text-success" aria-hidden="true" />
          <div>
            <h1 className="text-2xl text-forest">{cash ? "Request received" : "Your slot is on hold"}</h1>
            <p className="mt-1 text-ink">
              {cash
                ? "Our team will review it and confirm your booking. Save your voucher and verification code now."
                : `Send the ${peso(depositDue || fee)} deposit and upload your receipt to continue. Save your voucher and verification code now.`}
            </p>
          </div>
        </div>
      ) : (
        <h1 className="sr-only">Booking {b.reference}</h1>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-5">
          <Voucher v={voucher} />
          <VoucherActions v={voucher} />
          {waiting && b.hold_expires_at ? (
            <p className="flex items-start gap-2 rounded-2xl bg-warning-50 px-4 py-3 text-sm text-warning">
              <Clock3 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>Held until <strong>{formatDateTime(b.hold_expires_at)}</strong>. After that the slot opens again for other guests.</span>
            </p>
          ) : null}
          {b.status === "expired" ? <p className="rounded-2xl bg-mist px-4 py-3 text-sm text-ink">This hold ended before the deposit was received. <Link href="/book" className="font-semibold text-palm underline">Book again</Link>.</p> : null}
          {b.cancellation_requested_at && active ? <p className="rounded-2xl bg-warning-50 px-4 py-3 text-sm text-warning">Cancellation requested. Our team will contact you.</p> : null}
          {["cancelled", "rejected", "no_show"].includes(b.status) && b.cancellation_reason ? (
            <p className="rounded-2xl bg-danger-50 px-4 py-3 text-sm text-danger">{BOOKING_STATUS[b.status].label}: {b.cancellation_reason}</p>
          ) : null}
        </div>

        <div className="space-y-5">
          {canPay ? (
            <PaymentPanel reference={b.reference} token={token} depositDue={depositDue} balance={payable} allowFull={settings.allowFullPayment} targets={payTargets} note={settings.paymentNote} preferred={b.preferred_payment_method} />
          ) : null}

          <Card>
            <CardHeader title="Payment summary" action={<PaymentStateBadge state={b.payment_state} />} />
            <CardBody>
              <dl className="space-y-2 text-sm">
                {b.items.map((i, n) => (
                  <Line key={n} label={`${i.description}${i.quantity > 1 ? ` × ${i.quantity}` : ""}`} value={Number(i.amount) ? peso(i.amount) : "Free"} />
                ))}
                {Number(b.discount) > 0 ? <Line label={b.promo_code ? `Discount (${b.promo_code})` : "Discount"} value={`-${peso(b.discount)}`} /> : null}
                <div className="border-t border-line pt-2"><Line label="Total" value={peso(b.total_amount)} strong /></div>
                {fee > 0 ? <Line label="Deposit" value={peso(fee)} /> : null}
                <Line label="Paid and verified" value={peso(net)} />
                {pending > 0 ? <Line label="Being checked" value={peso(pending)} /> : null}
                <Line label="Remaining balance" value={peso(balance)} />
              </dl>
              {b.payments.length ? (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {b.payments.map((p) => (
                    <li key={p.reference} className="flex items-start justify-between gap-3 py-3">
                      <div>
                        <p className="font-semibold text-forest">{peso(p.amount)} <span className="font-normal text-slate">{PAYMENT_METHOD[p.method]}, {PAYMENT_KIND[p.kind].toLowerCase()}</span></p>
                        <p className="text-xs text-slate">{formatDateTime(p.paid_at)}{p.receipt_number ? `, receipt ${p.receipt_number}` : ""}</p>
                        {p.review_note ? <p className="mt-1 text-xs text-danger">Reason: {p.review_note}</p> : null}
                      </div>
                      <PaymentStatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-4 text-xs text-slate">Uploading a receipt doesn&apos;t mark a payment as paid. Our staff check every payment first.</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Your booking" action={<BookingStatusBadge status={b.status} />} />
            <CardBody className="space-y-4 text-sm">
              <div>
                <p className="font-semibold text-forest">{b.customer_name}</p>
                <p className="text-slate">{b.customer_mobile}</p>
                {b.customer_email ? <p className="text-slate">{b.customer_email}</p> : null}
              </div>
              {b.event_type ? <p><span className="text-slate">Event: </span>{b.event_type}</p> : null}
              {b.setup_requirements ? <p><span className="text-slate">Setup: </span>{b.setup_requirements}</p> : null}
              {b.special_requests ? <p><span className="text-slate">Requests: </span>{b.special_requests}</p> : null}
              <ol className="space-y-2 border-t border-line pt-4">
                {b.history.map((h, i) => (
                  <li key={i} className="flex justify-between gap-3">
                    <span className={cn(i === b.history.length - 1 ? "font-semibold text-forest" : "text-slate")}>{BOOKING_STATUS[h.status].label}</span>
                    <span className="text-slate">{formatDateTime(h.at)}</span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>

          <div className="no-print flex flex-wrap gap-2">
            {settings.phone ? <Button asChild variant="outline" size="sm"><a href={`tel:${settings.phone}`}><Phone /> Call the resort</a></Button> : null}
            <Button asChild variant="outline" size="sm"><Link href="/contact"><Mail /> Contact us</Link></Button>
            <PrintButton />
            {canCancel ? (
              <CancelBookingDialog
                reference={b.reference}
                token={token}
                note={unpaid ? "No payment is attached, so your booking is cancelled right away and the slot opens for other guests." : "Your request goes to our team. Refunds follow the cancellation policy."}
              />
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-semibold text-forest" : "text-slate"}>{label}</dt>
      <dd className={cn("tabular-nums text-forest", strong ? "text-lg font-semibold" : "font-medium")}>{value}</dd>
    </div>
  );
}

/** Hours from now until an ISO timestamp (module-level so render stays pure). */
function hoursUntil(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / 3_600_000;
}
