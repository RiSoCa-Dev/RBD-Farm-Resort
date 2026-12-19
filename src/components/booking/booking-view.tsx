import Link from "next/link";
import { CalendarDays, CheckCircle2, Clock, CreditCard, Users, Waves } from "lucide-react";
import { PrintButton } from "@/components/shared/print-button";
import { BookingStatusBadge, PaymentStateBadge, PaymentStatusBadge } from "@/components/shared/status-badge";
import { ResortImage } from "@/components/shared/resort-image";
import { PaymentUploadForm } from "@/components/booking/payment-upload-form";
import { CancelBookingDialog } from "@/components/booking/cancel-form";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { BOOKING_STATUS, PAYMENT_KIND, PAYMENT_METHOD, formatDate, formatDateTime, peso } from "@/lib/format";
import type { PublicSettings } from "@/lib/settings";
import type { GuestBooking } from "@/types";
import { cn } from "@/lib/utils";

const FLOW = ["awaiting_payment", "payment_verification", "confirmed", "checked_in", "completed"] as const;

export function BookingView({
  booking,
  settings,
  token,
  isNew,
  gcashReady,
}: {
  booking: GuestBooking;
  settings: PublicSettings;
  token?: string;
  isNew?: boolean;
  gcashReady: boolean;
}) {
  const b = booking;
  const toNum = (v: number | string) => Number(v);
  const net = toNum(b.net_paid);
  const pending = toNum(b.pending_amount);
  const balance = toNum(b.balance_due);
  const fee = toNum(b.reservation_fee);
  const feeDue = Math.max(0, Math.round((fee - net - pending) * 100) / 100);
  const payable = Math.max(0, Math.round((balance - pending) * 100) / 100);
  const active = ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in"].includes(b.status);
  const canPay = active && payable > 0 && gcashReady && settings.paymentMethods.includes("gcash");
  const canCancel =
    settings.allowCustomerCancellation &&
    ["pending", "awaiting_payment", "payment_verification", "confirmed"].includes(b.status) &&
    !b.cancellation_requested_at &&
    hoursUntil(b.start_at) > settings.cancellationCutoffHours;
  const flowIndex = FLOW.indexOf(b.status as (typeof FLOW)[number]);

  return (
    <div className="space-y-6">
      {isNew ? (
        <div role="status" className="flex gap-4 rounded-[var(--radius-card)] border border-success/20 bg-success-50 p-5">
          <CheckCircle2 className="size-7 shrink-0 text-success" aria-hidden="true" />
          <div>
            <p className="text-lg font-semibold text-navy">Reservation received!</p>
            <p className="mt-1 text-sm text-ink">
              Your booking reference is <strong className="font-mono">{b.reference}</strong>. Save it, or bookmark this page: the link is private to you.
              {fee > 0 ? ` Pay the ${peso(fee)} reservation fee within ${settings.holdHours} hours to keep your date.` : ""}
            </p>
          </div>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        <div className="grid md:grid-cols-[260px_1fr]">
          <div className="relative min-h-44">
            <ResortImage src={b.pool.image} alt={b.pool.name} fill sizes="260px" className="object-cover" />
          </div>
          <div className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-mono text-sm font-semibold text-royal">{b.reference}</p>
                <h1 className="mt-1 text-3xl font-semibold text-navy">{b.pool.name}</h1>
              </div>
              <div className="flex flex-wrap gap-2">
                <BookingStatusBadge status={b.status} />
                <PaymentStateBadge state={b.payment_state} />
              </div>
            </div>
            <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-3">
              <Info icon={CalendarDays} label="Date" value={formatDate(b.booking_date, "long")} />
              <Info icon={Clock} label="Period" value={b.period} />
              <Info icon={Users} label="Guests" value={String(b.guests)} />
            </dl>
            {b.status === "awaiting_payment" && b.hold_expires_at ? (
              <p className="mt-4 rounded-xl bg-warning-50 px-4 py-2.5 text-sm text-warning">
                Held until <strong>{formatDateTime(b.hold_expires_at)}</strong>. Unpaid reservations are released automatically after that.
              </p>
            ) : null}
            {b.cancellation_requested_at && active ? (
              <p className="mt-4 rounded-xl bg-warning-50 px-4 py-2.5 text-sm text-warning">Cancellation requested. Our team will contact you.</p>
            ) : null}
            {["cancelled", "rejected", "no_show"].includes(b.status) && b.cancellation_reason ? (
              <p className="mt-4 rounded-xl bg-danger-50 px-4 py-2.5 text-sm text-danger">
                {BOOKING_STATUS[b.status].label}: {b.cancellation_reason}
              </p>
            ) : null}
          </div>
        </div>
        {flowIndex >= 0 ? (
          <ol className="grid grid-cols-5 border-t border-line text-center text-[11px] font-semibold sm:text-xs" aria-label="Booking progress">
            {FLOW.map((s, i) => (
              <li key={s} className={cn("px-1 py-3", i <= flowIndex ? "bg-pale text-royal" : "text-slate")} aria-current={i === flowIndex ? "step" : undefined}>
                {BOOKING_STATUS[s].label}
              </li>
            ))}
          </ol>
        ) : null}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {canPay ? (
            <Card>
              <CardHeader title="Pay with GCash" description="Send the amount, then upload your receipt. Staff verify every payment manually." />
              <CardBody className="space-y-5">
                <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-pale p-4">
                  {settings.gcash.qr_image_url ? (
                    <ResortImage src={settings.gcash.qr_image_url} alt="GCash QR code" width={120} height={120} className="rounded-xl bg-white p-1" />
                  ) : null}
                  <dl className="text-sm">
                    <dt className="text-xs font-semibold uppercase tracking-wider text-slate">GCash account name</dt>
                    <dd className="font-semibold text-navy">{settings.gcash.account_name}</dd>
                    <dt className="mt-2 text-xs font-semibold uppercase tracking-wider text-slate">GCash number</dt>
                    <dd className="font-mono text-lg font-bold text-navy">{settings.gcash.account_number}</dd>
                  </dl>
                </div>
                <PaymentUploadForm reference={b.reference} token={token} feeDue={feeDue} balance={payable} allowFull={settings.allowFullPayment} />
              </CardBody>
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Payments" />
            <CardBody className="p-0">
              {b.payments.length === 0 ? (
                <p className="px-5 py-6 text-sm text-slate">No payments yet.</p>
              ) : (
                <ul className="divide-y divide-line">
                  {b.payments.map((p) => (
                    <li key={p.reference} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                      <div>
                        <p className="font-semibold text-navy">
                          {peso(p.amount)} <span className="text-sm font-normal text-slate">· {PAYMENT_METHOD[p.method]} · {PAYMENT_KIND[p.kind]}</span>
                        </p>
                        <p className="text-xs text-slate">
                          {p.reference} · {formatDateTime(p.paid_at)}
                          {p.receipt_number ? ` · Receipt ${p.receipt_number}` : ""}
                        </p>
                        {p.review_note ? <p className="mt-1 text-xs text-danger">Reason: {p.review_note}</p> : null}
                      </div>
                      <PaymentStatusBadge status={p.status} />
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Booking history" />
            <CardBody>
              <ol className="relative space-y-4 border-l-2 border-pale pl-5">
                {b.history.map((h, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[27px] top-1 size-3 rounded-full border-2 border-white bg-royal" aria-hidden="true" />
                    <p className="text-sm font-semibold text-navy">{BOOKING_STATUS[h.status].label}</p>
                    <p className="text-xs text-slate">{formatDateTime(h.at)}</p>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Amount summary" />
            <CardBody>
              <dl className="space-y-2 text-sm">
                <Line label="Booking total" value={peso(b.total_amount)} />
                {fee > 0 ? <Line label="Reservation fee" value={peso(fee)} muted /> : null}
                <Line label="Paid (verified)" value={peso(net)} />
                {pending > 0 ? <Line label="Under verification" value={peso(pending)} muted /> : null}
                <div className="border-t border-dashed border-line pt-2">
                  <Line label="Remaining balance" value={peso(balance)} strong />
                </div>
              </dl>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Guest" />
            <CardBody className="space-y-1 text-sm">
              <p className="font-semibold text-navy">{b.customer_name}</p>
              <p className="text-slate">{b.customer_email}</p>
              <p className="text-slate">{b.customer_mobile}</p>
              {b.special_requests ? <p className="pt-2 text-slate">“{b.special_requests}”</p> : null}
            </CardBody>
          </Card>
          <div className="flex flex-wrap gap-2 no-print">
            {canCancel ? (
              <CancelBookingDialog
                reference={b.reference}
                token={token}
                note={
                  net > 0 || pending > 0
                    ? "Your request will be sent to our team. Refunds follow the cancellation policy."
                    : "This booking has no payments, so it will be cancelled immediately and the date released."
                }
              />
            ) : null}
            <PrintButton />
            <Link href="/book" className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-royal hover:bg-pale">
              <Waves className="size-4" /> Book again
            </Link>
          </div>
          <p className="text-xs text-slate">
            <CreditCard className="mr-1 inline size-3.5" aria-hidden="true" />
            Uploading a screenshot doesn&apos;t mark a payment as paid. It is confirmed once our cashier verifies it.
          </p>
        </aside>
      </div>
    </div>
  );
}

function Info({ icon: Icon, label, value }: { icon: typeof Clock; label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <Icon className="mt-0.5 size-4 text-royal" aria-hidden="true" />
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</dt>
        <dd className="font-medium text-navy">{value}</dd>
      </div>
    </div>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? "text-slate/80" : "text-slate"}>{label}</dt>
      <dd className={cn("font-semibold tabular-nums", strong ? "text-lg text-navy" : muted ? "text-slate" : "text-navy")}>{value}</dd>
    </div>
  );
}

/** Hours from now until an ISO timestamp (module-level so render stays pure). */
function hoursUntil(iso: string): number {
  return (new Date(iso).getTime() - Date.now()) / 3_600_000;
}
