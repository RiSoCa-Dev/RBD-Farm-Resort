import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, FileText, Printer, ShieldAlert } from "lucide-react";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PAYMENT_SELECT, receiptNumber, type PaymentRow } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { PaymentReview } from "@/components/admin/payment-review";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { BookingStatusBadge, PaymentStateBadge, PaymentStatusBadge } from "@/components/shared/status-badge";
import { PAYMENT_KIND, PAYMENT_METHOD, formatDate, formatDateTime, peso } from "@/lib/format";
import type { BookingStatus, PaymentState } from "@/types";

export const metadata: Metadata = { title: "Payment" };

interface BookingInfo {
  id: string;
  reference: string;
  booking_date: string;
  status: BookingStatus;
  total_amount: number;
  reservation_fee: number;
  customers: { full_name: string; mobile: string; email: string } | null;
  pools: { name: string } | null;
}

export default async function PaymentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePermission("payments.view", `/admin/payments/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("payments")
    .select(`${PAYMENT_SELECT}, booking_id, bookings(id, reference, booking_date, status, total_amount, reservation_fee, customers(full_name, mobile, email), pools(name))`)
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const p = data as unknown as PaymentRow & { booking_id: string; bookings: BookingInfo };
  const b = p.bookings;
  const [{ data: bal }, { data: dupes }] = await Promise.all([
    supabase.from("booking_balances").select("net_paid, pending_amount, balance_due, payment_state").eq("booking_id", p.booking_id).maybeSingle(),
    p.external_reference
      ? supabase.from("payments").select("id, reference, status").eq("external_reference", p.external_reference).neq("id", p.id).limit(5)
      : Promise.resolve({ data: [] as { id: string; reference: string; status: string }[] }),
  ]);
  const receipt = receiptNumber(p.receipts);
  const canVerify = user.permissions.has("payments.verify");

  return (
    <>
      <Link href="/admin/payments" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-palm hover:underline">
        <ArrowLeft className="size-4" /> Payments
      </Link>
      <PageHeader
        title={`Payment ${p.reference}`}
        description={`${PAYMENT_KIND[p.kind]} · ${PAYMENT_METHOD[p.method]} · ${p.submitted_by_customer ? "submitted online by the customer" : `recorded by ${p.recorder?.full_name || "staff"}`}`}
        actions={
          receipt ? (
            <Button asChild variant="outline">
              <Link href={`/admin/payments/${p.id}/receipt`}><Printer /> Receipt {receipt}</Link>
            </Button>
          ) : null
        }
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="grid gap-6">
          <Card>
            <CardHeader title="Payment details" action={<PaymentStatusBadge status={p.status} />} />
            <CardBody>
              <dl className="grid gap-4 text-sm sm:grid-cols-2">
                <Item label="Amount"><span className="text-2xl font-bold text-forest">{peso(p.amount)}</span></Item>
                <Item label="GCash / bank reference">{p.external_reference ? <span className="font-mono">{p.external_reference}</span> : "—"}</Item>
                <Item label="Paid at (as stated)">{formatDateTime(p.paid_at)}</Item>
                <Item label="Submitted">{formatDateTime(p.created_at)}</Item>
                {p.notes ? <Item label="Notes" wide>{p.notes}</Item> : null}
                {p.status !== "pending" ? (
                  <Item label={p.status === "verified" ? "Verified by" : "Rejected by"}>
                    {p.verifier?.full_name || "—"} · {formatDateTime(p.verified_at)}
                  </Item>
                ) : null}
                {p.review_note ? <Item label="Review note" wide>{p.review_note}</Item> : null}
              </dl>
              {dupes && dupes.length ? (
                <div className="mt-4 flex gap-2 rounded-xl border border-warning/30 bg-warning-50 p-3 text-sm text-warning" role="alert">
                  <ShieldAlert className="size-5 shrink-0" />
                  <p>
                    This reference number was also used on{" "}
                    {dupes.map((d, i) => (
                      <span key={d.id}>
                        {i ? ", " : ""}
                        <Link className="font-mono underline" href={`/admin/payments/${d.id}`}>{d.reference}</Link> ({d.status})
                      </span>
                    ))}
                    . Check for a duplicate submission before verifying.
                  </p>
                </div>
              ) : null}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Proof of payment" description="Private file. Links expire after 60 seconds." />
            <CardBody>
              {p.payment_proofs.length === 0 ? (
                <p className="text-sm text-slate">No file was attached to this payment.</p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {p.payment_proofs.map((f) => {
                    const href = `/api/admin/files?bucket=payment-proofs&path=${encodeURIComponent(f.storage_path)}`;
                    return f.mime_type === "application/pdf" ? (
                      <a key={f.id} href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-line p-4 hover:border-palm">
                        <FileText className="size-8 text-palm" />
                        <span className="text-sm font-semibold text-forest">Open PDF proof <ExternalLink className="inline size-3.5" /></span>
                      </a>
                    ) : (
                      <a key={f.id} href={href} target="_blank" rel="noopener noreferrer" className="group block overflow-hidden rounded-xl border border-line">
                        {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL, not optimisable */}
                        <img src={href} alt="Uploaded proof of payment" className="max-h-[520px] w-full bg-mist object-contain" />
                        <span className="block px-3 py-2 text-xs font-semibold text-palm group-hover:underline">Open full size <ExternalLink className="inline size-3" /></span>
                      </a>
                    );
                  })}
                </div>
              )}
            </CardBody>
          </Card>
        </div>

        <div className="grid content-start gap-6">
          {p.status === "pending" ? (
            <Card className="border-champagne/60">
              <CardHeader title="Verify this payment" description="Check your GCash/bank app or cash count first." />
              <CardBody>
                {canVerify ? (
                  <PaymentReview paymentId={p.id} amountLabel={peso(p.amount)} />
                ) : (
                  <p className="text-sm text-slate">Only cashiers, managers and administrators can verify payments.</p>
                )}
              </CardBody>
            </Card>
          ) : null}
          <Card>
            <CardHeader title="Booking" action={<BookingStatusBadge status={b.status} />} />
            <CardBody className="grid gap-3 text-sm">
              <Link href={`/admin/bookings/${b.id}`} className="font-mono font-semibold text-palm hover:underline">{b.reference}</Link>
              <p className="text-ink">{b.customers?.full_name}<span className="block text-xs text-slate">{b.customers?.mobile} · {b.customers?.email}</span></p>
              <p className="text-slate">{b.pools?.name} · {formatDate(b.booking_date, "long")}</p>
              <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-line pt-3">
                <dt className="text-slate">Total</dt>
                <dd className="text-right font-semibold">{peso(b.total_amount)}</dd>
                <dt className="text-slate">Deposit</dt>
                <dd className="text-right">{peso(b.reservation_fee)}</dd>
                <dt className="text-slate">Verified paid</dt>
                <dd className="text-right text-success">{peso(bal?.net_paid ?? 0)}</dd>
                <dt className="text-slate">Under review</dt>
                <dd className="text-right">{peso(bal?.pending_amount ?? 0)}</dd>
                <dt className="font-semibold text-forest">Balance due</dt>
                <dd className="text-right font-bold text-forest">{peso(bal?.balance_due ?? b.total_amount)}</dd>
              </dl>
              {bal ? <PaymentStateBadge state={bal.payment_state as PaymentState} /> : null}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}

function Item({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "sm:col-span-2" : undefined}>
      <dt className="text-xs font-semibold uppercase tracking-wider text-slate">{label}</dt>
      <dd className="mt-1 text-ink">{children}</dd>
    </div>
  );
}
