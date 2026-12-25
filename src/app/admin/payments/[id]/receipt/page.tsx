import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getPublicSettings } from "@/lib/settings";
import { LogoMark } from "@/components/shared/logo";
import { PrintButton } from "@/components/shared/print-button";
import { PAYMENT_KIND, PAYMENT_METHOD, formatDate, formatDateTime, peso } from "@/lib/format";
import type { PaymentKind, PaymentMethod } from "@/types";

export const metadata: Metadata = { title: "Receipt" };

interface ReceiptData {
  receipt_number: string;
  issued_at: string;
  issuer: { full_name: string } | null;
  payments: {
    id: string;
    reference: string;
    amount: number;
    method: PaymentMethod;
    kind: PaymentKind;
    external_reference: string | null;
    paid_at: string;
    booking_id: string;
    bookings: {
      reference: string;
      booking_date: string;
      guests: number;
      total_amount: number;
      customers: { full_name: string; mobile: string; email: string } | null;
      pools: { name: string } | null;
      booking_periods: { name: string } | null;
    };
  };
}

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission("payments.view", `/admin/payments/${id}/receipt`);
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("receipts")
    .select(
      "receipt_number, issued_at, issuer:profiles!receipts_issued_by_fkey(full_name), payments!inner(id, reference, amount, method, kind, external_reference, paid_at, booking_id, bookings(reference, booking_date, guests, total_amount, customers(full_name, mobile, email), pools(name), booking_periods(name)))",
    )
    .eq("payment_id", id)
    .maybeSingle();
  if (!data) notFound();
  const r = data as unknown as ReceiptData;
  const p = r.payments;
  const b = p.bookings;
  const [settings, { data: bal }] = await Promise.all([
    getPublicSettings(),
    supabase.from("booking_balances").select("net_paid, balance_due").eq("booking_id", p.booking_id).maybeSingle(),
  ]);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Link href={`/admin/payments/${p.id}`} className="inline-flex items-center gap-1 text-sm font-semibold text-palm hover:underline">
          <ArrowLeft className="size-4" /> Back to payment
        </Link>
        <PrintButton label="Print receipt" />
      </div>
      <article className="print-sheet rounded-2xl border border-line bg-white p-8 shadow-soft print:border-0 print:shadow-none">
        <header className="flex items-start justify-between gap-4 border-b-2 border-forest pb-5">
          <div className="flex items-center gap-3">
            <LogoMark className="size-12" />
            <div>
              <p className="font-display text-xl font-semibold text-forest">{settings.name}</p>
              {settings.address ? <p className="text-xs text-slate">{settings.address}</p> : null}
              <p className="text-xs text-slate">{[settings.phone, settings.email].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate">Acknowledgement receipt</p>
            <p className="font-mono text-lg font-bold text-forest">{r.receipt_number}</p>
            <p className="text-xs text-slate">{formatDateTime(r.issued_at)}</p>
          </div>
        </header>

        <section className="grid gap-4 py-5 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate">Received from</p>
            <p className="font-semibold text-ink">{b.customers?.full_name}</p>
            <p className="text-slate">{b.customers?.mobile}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate">Booking</p>
            <p className="font-mono font-semibold text-ink">{b.reference}</p>
            <p className="text-slate">{b.pools?.name} · {formatDate(b.booking_date, "long")}</p>
            <p className="text-slate">{b.booking_periods?.name} · {b.guests} guests</p>
          </div>
        </section>

        <table className="w-full text-sm">
          <thead>
            <tr className="border-y border-line bg-mist text-left text-xs uppercase tracking-wider text-slate">
              <th className="px-3 py-2">Description</th>
              <th className="px-3 py-2">Method</th>
              <th className="px-3 py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-line">
              <td className="px-3 py-3">
                {PAYMENT_KIND[p.kind]}
                <span className="block font-mono text-xs text-slate">{p.reference}{p.external_reference ? ` · Ref ${p.external_reference}` : ""}</span>
              </td>
              <td className="px-3 py-3">{PAYMENT_METHOD[p.method]}</td>
              <td className="px-3 py-3 text-right font-semibold tabular-nums">{peso(p.amount)}</td>
            </tr>
          </tbody>
        </table>

        <dl className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-1.5 text-sm">
          <dt className="text-slate">Booking total</dt>
          <dd className="text-right tabular-nums">{peso(b.total_amount)}</dd>
          <dt className="text-slate">Total paid to date</dt>
          <dd className="text-right tabular-nums">{peso(bal?.net_paid ?? p.amount)}</dd>
          <dt className="font-semibold text-forest">Balance due</dt>
          <dd className="text-right font-bold tabular-nums text-forest">{peso(bal?.balance_due ?? 0)}</dd>
        </dl>

        <footer className="mt-10 grid gap-6 border-t border-line pt-5 text-xs text-slate sm:grid-cols-2">
          <p>Payment date: {formatDateTime(p.paid_at)}<br />Issued by: {r.issuer?.full_name || "Staff"}</p>
          <div className="sm:text-right">
            <div className="mb-1 h-8 border-b border-ink/40" />
            Authorised signature
          </div>
          <p className="sm:col-span-2">This is an acknowledgement receipt for a payment verified by resort staff. It is not an official BIR receipt unless issued with one.</p>
        </footer>
      </article>
    </div>
  );
}
