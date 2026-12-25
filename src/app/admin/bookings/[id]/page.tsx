import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, Clock, FileText, Mail, Phone, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getStaffCatalog, PAYMENT_SELECT, receiptNumber, type PaymentRow } from "@/server/admin-data";
import { getPublicSettings } from "@/lib/settings";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { BookingStatusBadge, PaymentStateBadge, PaymentStatusBadge } from "@/components/shared/status-badge";
import { EditBookingDialog, RecordPaymentDialog, RefundDialog, ReissueAccessDialog, StatusAction } from "@/components/admin/booking-actions";
import { statusActions } from "@/lib/booking-status";
import { PrintButton } from "@/components/shared/print-button";
import { BOOKING_STATUS, PAYMENT_KIND, PAYMENT_METHOD, formatDate, formatDateTime, peso } from "@/lib/format";
import { resortToday } from "@/lib/dates";
import type { BookingStatus, PaymentState, Selection } from "@/types";

export const metadata: Metadata = { title: "Booking details" };

interface Detail {
  id: string;
  reference: string;
  booking_date: string;
  start_at: string;
  end_at: string;
  guests: number;
  status: BookingStatus;
  subtotal: number;
  discount: number;
  total_amount: number;
  reservation_fee: number;
  special_requests: string;
  internal_notes: string;
  source: string;
  hold_expires_at: string | null;
  preferred_payment_method: string | null;
  cancellation_reason: string | null;
  cancellation_requested_at: string | null;
  cancellation_request_reason: string | null;
  created_at: string;
  pool_id: string;
  end_date: string | null;
  adults: number | null;
  children: number;
  toddlers: number;
  schedule_label: string | null;
  contact_name: string | null;
  event_type: string | null;
  setup_requirements: string | null;
  promo_code: string | null;
  selection: Partial<Selection> | null;
  customers: { id: string; full_name: string; mobile: string; email: string | null };
  pools: { name: string };
  booking_periods: { name: string } | null;
  booking_items: { description: string; quantity: number; unit_price: number; amount: number }[];
  booking_status_history: { from_status: BookingStatus | null; to_status: BookingStatus; reason: string | null; changed_by_label: string; created_at: string }[];
  refunds: { id: string; amount: number; method: string; reason: string; processed_at: string }[];
}

export default async function BookingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("bookings.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const canPayments = user.permissions.has("payments.view");

  const [{ data }, { data: balance }, { data: payments }, catalog, settings, { data: audit }, { data: checkin }] = await Promise.all([
    supabase
      .from("bookings")
      .select(
        "id, reference, booking_date, start_at, end_at, guests, status, subtotal, discount, total_amount, reservation_fee, special_requests, internal_notes, source, hold_expires_at, preferred_payment_method, cancellation_reason, cancellation_requested_at, cancellation_request_reason, created_at, pool_id, end_date, adults, children, toddlers, schedule_label, contact_name, event_type, setup_requirements, promo_code, selection, customers(id, full_name, mobile, email), pools(name), booking_periods(name), booking_items(description, quantity, unit_price, amount), booking_status_history(from_status, to_status, reason, changed_by_label, created_at), refunds(id, amount, method, reason, processed_at)",
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.from("booking_balances").select("net_paid, pending_amount, balance_due, payment_state, refunded").eq("booking_id", id).maybeSingle(),
    canPayments ? supabase.from("payments").select(PAYMENT_SELECT).eq("booking_id", id).order("created_at") : Promise.resolve({ data: [] }),
    getStaffCatalog(),
    getPublicSettings(),
    user.permissions.has("audit.view")
      ? supabase.from("audit_logs").select("id, action, summary, created_at, details, profiles(full_name)").eq("entity_id", id).order("created_at", { ascending: false }).limit(30)
      : Promise.resolve({ data: [] }),
    supabase.from("booking_checkins").select("checked_in_at, profiles(full_name)").eq("booking_id", id).maybeSingle(),
  ]);
  if (!data) notFound();
  const b = data as unknown as Detail;
  const bal = balance
    ? { net: Number(balance.net_paid), pending: Number(balance.pending_amount), due: Number(balance.balance_due), state: balance.payment_state as PaymentState, refunded: Number(balance.refunded) }
    : { net: 0, pending: 0, due: Number(b.total_amount), state: "unpaid" as PaymentState, refunded: 0 };
  const pays = (payments ?? []) as unknown as PaymentRow[];
  const history = [...b.booking_status_history].sort((x, y) => x.created_at.localeCompare(y.created_at));
  const actions = statusActions(b.status, { approve: user.permissions.has("bookings.approve"), manage: user.permissions.has("bookings.manage"), checkin: user.permissions.has("checkin.manage") });
  const guest = b.contact_name ?? b.customers.full_name;
  const arrival = checkin as unknown as { checked_in_at: string | null; profiles: { full_name: string } | null } | null;
  const editable = user.permissions.has("bookings.manage") && ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in"].includes(b.status);
  const payable = Math.max(0, Math.round((bal.due - bal.pending) * 100) / 100);

  return (
    <>
      <Link href="/admin/bookings" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-palm hover:underline no-print">
        <ArrowLeft className="size-4" /> Bookings
      </Link>
      <PageHeader
        title={guest}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-mono font-semibold text-palm">{b.reference}</span>
            <BookingStatusBadge status={b.status} />
            {canPayments ? <PaymentStateBadge state={bal.state} /> : null}
            <span className="text-xs">{SOURCE[b.source] ?? b.source}, {formatDateTime(b.created_at)}</span>
          </span>
        }
        actions={
          <>
            {editable ? <EditBookingDialog booking={{ ...b, discount: Number(b.discount) }} catalog={catalog} today={resortToday()} canDiscount={user.permissions.has("bookings.approve")} /> : null}
            {user.permissions.has("bookings.manage") ? <ReissueAccessDialog bookingId={b.id} /> : null}
            <PrintButton />
          </>
        }
      />

      {b.cancellation_requested_at && ["pending", "awaiting_payment", "payment_verification", "confirmed"].includes(b.status) ? (
        <div className="mb-4 rounded-2xl border border-danger/20 bg-danger-50 p-4 text-sm text-danger">
          <strong>Customer requested cancellation</strong> on {formatDateTime(b.cancellation_requested_at)}: “{b.cancellation_request_reason}”
        </div>
      ) : null}
      {b.cancellation_reason && ["cancelled", "rejected", "no_show"].includes(b.status) ? (
        <div className="mb-4 rounded-2xl bg-mist p-4 text-sm text-slate">
          <strong className="text-forest">{BOOKING_STATUS[b.status].label}:</strong> {b.cancellation_reason}
        </div>
      ) : null}

      {actions.length ? (
        <div className="mb-6 flex flex-wrap gap-2 no-print">
          {actions.map((a) => (
            <StatusAction key={a.to} bookingId={b.id} {...a} />
          ))}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Card className="print-area">
            <CardHeader title="Reservation" />
            <CardBody>
              <dl className="grid gap-5 text-sm sm:grid-cols-2 lg:grid-cols-4">
                <Item icon={<CalendarDays />} label="Date" value={b.end_date && b.end_date > b.booking_date ? `${formatDate(b.booking_date)} to ${formatDate(b.end_date)}` : formatDate(b.booking_date, "long")} />
                <Item icon={<Clock />} label={b.pools.name} value={b.schedule_label ?? b.booking_periods?.name ?? ""} />
                <Item icon={<Users />} label="Guests" value={partyLabel(b)} />
                <Item icon={<FileText />} label="Preferred payment" value={b.preferred_payment_method ? PAYMENT_METHOD[b.preferred_payment_method as keyof typeof PAYMENT_METHOD] : "—"} />
              </dl>
              {b.hold_expires_at && ["pending", "awaiting_payment"].includes(b.status) ? (
                <p className="mt-4 rounded-xl bg-warning-50 px-3 py-2 text-xs text-warning">Hold expires {formatDateTime(b.hold_expires_at)} if no payment is submitted.</p>
              ) : null}
              {arrival?.checked_in_at ? <p className="mt-4 rounded-xl bg-success-50 px-3 py-2 text-sm text-success">Checked in {formatDateTime(arrival.checked_in_at)}{arrival.profiles ? ` by ${arrival.profiles.full_name}` : ""}.</p> : null}
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                {b.event_type || b.setup_requirements ? (
                  <div className="sm:col-span-2">
                    <p className="text-xs font-semibold text-slate">Event</p>
                    <p className="mt-1 whitespace-pre-line text-sm text-ink">{[b.event_type, b.setup_requirements].filter(Boolean).join("\n")}</p>
                  </div>
                ) : null}
                <div>
                  <p className="text-xs font-semibold text-slate">Special requests</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-ink">{b.special_requests || "None"}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate">Internal notes</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-ink">{b.internal_notes || "None"}</p>
                </div>
              </div>
            </CardBody>
          </Card>

          {canPayments ? (
            <Card>
              <CardHeader
                title="Payments"
                description="Recorded amounts are permanent. Rejected payments stay on record."
                action={
                  <div className="flex gap-2 no-print">
                    {user.permissions.has("payments.record") && ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in", "completed"].includes(b.status) ? (
                      <RecordPaymentDialog bookingId={b.id} balance={payable} canVerify={user.permissions.has("payments.verify")} />
                    ) : null}
                    {user.permissions.has("refunds.manage") ? (
                      <RefundDialog
                        bookingId={b.id}
                        netPaid={bal.net}
                        feeRefundable={settings.feeRefundable}
                        payments={pays.filter((p) => p.status === "verified").map((p) => ({ id: p.id, label: `${p.reference} · ${peso(p.amount)} · ${PAYMENT_METHOD[p.method]}` }))}
                      />
                    ) : null}
                  </div>
                }
              />
              {pays.length === 0 ? (
                <EmptyState title="No payments yet" />
              ) : (
                <Table>
                  <thead>
                    <tr>
                      <Th>Reference</Th>
                      <Th>Type</Th>
                      <Th>Method</Th>
                      <Th className="text-right">Amount</Th>
                      <Th>Status</Th>
                      <Th>Verified by</Th>
                      <Th>Receipt</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {pays.map((p) => (
                      <Tr key={p.id}>
                        <Td>
                          <Link href={`/admin/payments/${p.id}`} className="font-mono text-xs font-semibold text-palm hover:underline">{p.reference}</Link>
                          <p className="text-xs text-slate">{formatDateTime(p.paid_at)}</p>
                        </Td>
                        <Td>{PAYMENT_KIND[p.kind]}</Td>
                        <Td>{PAYMENT_METHOD[p.method]}{p.external_reference ? <p className="text-xs text-slate">{p.external_reference}</p> : null}</Td>
                        <Td className="text-right font-semibold tabular-nums">{peso(p.amount)}</Td>
                        <Td><PaymentStatusBadge status={p.status} /></Td>
                        <Td className="text-xs">{p.verifier?.full_name ?? "—"}</Td>
                        <Td>
                          {receiptNumber(p.receipts) ? (
                            <Link href={`/admin/payments/${p.id}/receipt`} className="text-xs font-semibold text-palm hover:underline">{receiptNumber(p.receipts)}</Link>
                          ) : "—"}
                        </Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
              {b.refunds.length ? (
                <div className="border-t border-line px-5 py-4">
                  <p className="text-xs font-semibold text-slate">Refunds</p>
                  <ul className="mt-2 space-y-1 text-sm">
                    {b.refunds.map((r) => (
                      <li key={r.id} className="flex justify-between gap-3">
                        <span>{formatDateTime(r.processed_at)} · {r.reason}</span>
                        <span className="font-semibold text-danger">−{peso(r.amount)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Card>
          ) : null}

          <Card>
            <CardHeader title="Activity timeline" />
            <CardBody>
              <ol className="relative space-y-5 border-l-2 border-ivory pl-6">
                {history.map((h, i) => (
                  <li key={`h${i}`} className="relative">
                    <span className="absolute -left-[31px] top-1 size-3.5 rounded-full border-2 border-white bg-palm shadow" aria-hidden="true" />
                    <p className="text-sm font-semibold text-forest">
                      {h.from_status ? `${BOOKING_STATUS[h.from_status].label} → ` : ""}
                      {BOOKING_STATUS[h.to_status].label}
                    </p>
                    <p className="text-xs text-slate">{h.changed_by_label} · {formatDateTime(h.created_at)}</p>
                    {h.reason ? <p className="mt-1 text-sm text-ink">{h.reason}</p> : null}
                  </li>
                ))}
                {((audit ?? []) as unknown as { id: number; summary: string; action: string; created_at: string; profiles: { full_name: string } | null }[])
                  .filter((a) => !["booking.status_changed", "booking.created"].includes(a.action))
                  .map((a) => (
                    <li key={`a${a.id}`} className="relative">
                      <span className="absolute -left-[31px] top-1 size-3.5 rounded-full border-2 border-white bg-gold shadow" aria-hidden="true" />
                      <p className="text-sm font-medium text-forest">{a.summary}</p>
                      <p className="text-xs text-slate">{a.profiles?.full_name ?? "System"} · {formatDateTime(a.created_at)}</p>
                    </li>
                  ))}
              </ol>
            </CardBody>
          </Card>
        </div>

        <aside className="space-y-6">
          <Card>
            <CardHeader title="Customer" action={user.permissions.has("customers.view") ? <Link href={`/admin/customers/${b.customers.id}`} className="text-sm font-semibold text-palm hover:underline no-print">Profile</Link> : null} />
            <CardBody className="space-y-2 text-sm">
              <p className="text-base font-semibold text-forest">{guest}</p>
              <a href={`tel:${b.customers.mobile}`} className="flex items-center gap-2 text-ink hover:text-palm"><Phone className="size-4 text-slate" />{b.customers.mobile}</a>
              {b.customers.email ? <a href={`mailto:${b.customers.email}`} className="flex items-center gap-2 text-ink hover:text-palm"><Mail className="size-4 text-slate" />{b.customers.email}</a> : null}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Amounts" />
            <CardBody>
              <dl className="space-y-2 text-sm">
                {b.booking_items.map((it, i) => (
                  <Line key={i} label={it.description} value={peso(it.amount)} />
                ))}
                {Number(b.discount) > 0 ? <Line label={b.promo_code ? `Discount (${b.promo_code})` : "Discount"} value={`−${peso(b.discount)}`} /> : null}
                <Line label="Total" value={peso(b.total_amount)} strong />
                <Line label="Deposit" value={peso(b.reservation_fee)} muted />
                {canPayments ? (
                  <>
                <div className="border-t border-dashed border-line pt-2" />
                <Line label="Verified payments (net)" value={peso(bal.net)} />
                {bal.refunded > 0 ? <Line label="Refunded" value={peso(bal.refunded)} muted /> : null}
                {bal.pending > 0 ? <Line label="Awaiting verification" value={peso(bal.pending)} muted /> : null}
                <Line label="Balance" value={peso(bal.due)} strong />
                  </>
                ) : null}
              </dl>
            </CardBody>
          </Card>
        </aside>
      </div>
    </>
  );
}

const SOURCE: Record<string, string> = { online: "Booked online", walk_in: "Walk-in", phone: "Phone or message", admin: "Added by staff" };

const count = (n: number, one: string, many: string) => (n ? `${n} ${n === 1 ? one : many}` : "");

function partyLabel(b: Detail) {
  if (b.adults === null) return `${b.guests}`;
  return [count(b.adults, "adult", "adults"), count(b.children, "child", "children"), count(b.toddlers, "toddler", "toddlers")].filter(Boolean).join(", ");
}

function Item({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex gap-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-ivory text-palm [&_svg]:size-4">{icon}</span>
      <div>
        <dt className="text-xs font-semibold text-slate">{label}</dt>
        <dd className="font-medium text-forest">{value}</dd>
      </div>
    </div>
  );
}

function Line({ label, value, strong, muted }: { label: string; value: string; strong?: boolean; muted?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={muted ? "text-slate/80" : "text-slate"}>{label}</dt>
      <dd className={`tabular-nums ${strong ? "text-base font-bold text-forest" : muted ? "text-slate" : "font-semibold text-forest"}`}>{value}</dd>
    </div>
  );
}
