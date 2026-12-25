import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CircleCheck, Clock } from "lucide-react";
import { StatusAction } from "@/components/admin/booking-actions";
import { CheckinScanner } from "@/components/admin/checkin-scanner";
import { PageHeader } from "@/components/admin/page-header";
import { BookingStatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth";
import { resortToday } from "@/lib/dates";
import { parseDbError } from "@/lib/errors";
import { formatClock, formatDate, formatDateTime, peso } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { firstParam } from "@/lib/utils";
import { REFERENCE } from "@/lib/validation";
import type { BookingStatus } from "@/types";

export const metadata: Metadata = { title: "Check-in" };

interface Arrival {
  id: string;
  reference: string;
  status: BookingStatus;
  guest: string;
  mobile: string;
  facility: string;
  schedule: string;
  booking_date: string;
  end_date: string | null;
  start_at: string;
  end_at: string;
  guests: number;
  event_type: string | null;
  special_requests: string;
  total_amount: number;
  net_paid: number;
  balance_due: number;
  pending_amount: number;
  checked_in_at: string | null;
  checked_in_by: string | null;
  is_today: boolean;
  can_check_in: boolean;
}

export default async function CheckInPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("checkin.manage", "/admin/check-in");
  const sp = await searchParams;
  const token = firstParam(sp.c) ?? "";
  const reference = (firstParam(sp.ref) ?? "").trim().toUpperCase();
  const supabase = await createClient();
  const today = resortToday();

  let arrival: Arrival | null = null;
  let problem = "";
  if (token || reference) {
    if (token ? !/^[0-9a-f]{48}$/.test(token) : !REFERENCE.test(reference)) problem = token ? "This QR code isn't a valid voucher." : "Booking references look like RBD-2026-000001.";
    else {
      const { data, error } = await supabase.rpc("lookup_checkin", token ? { p_token: token } : { p_reference: reference });
      if (error) problem = parseDbError(error).message;
      else arrival = data as Arrival;
    }
  }
  const { data: due } = await supabase
    .from("bookings")
    .select("id, reference, status, start_at, guests, contact_name, customers(full_name), pools(name)")
    .eq("booking_date", today)
    .in("status", ["confirmed", "checked_in"])
    .order("status")
    .order("start_at");
  const list = (due ?? []) as unknown as { id: string; reference: string; status: BookingStatus; start_at: string; guests: number; contact_name: string | null; customers: { full_name: string } | null; pools: { name: string } | null }[];

  return (
    <>
      <PageHeader title="Check-in" description={`Arrivals for ${formatDate(today, "long")}.`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="grid content-start gap-6">
          {problem ? (
            <div role="alert" className="flex gap-3 rounded-2xl border border-danger/20 bg-danger-50 p-4 text-danger"><AlertTriangle className="size-5 shrink-0" /> {problem}</div>
          ) : null}
          {arrival ? <ArrivalCard a={arrival} canOpen={user.permissions.has("bookings.view")} /> : null}
          <Card><CardBody><CheckinScanner reference={reference} /></CardBody></Card>
        </div>
        <Card className="h-fit">
          <CardHeader title="Today" description={`${list.filter((b) => b.status === "checked_in").length} of ${list.length} checked in`} />
          {list.length === 0 ? <EmptyState title="No confirmed arrivals today" /> : (
            <ul className="divide-y divide-line">
              {list.map((b) => (
                <li key={b.id}>
                  <Link href={`/admin/check-in?ref=${b.reference}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-ivory/60">
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-forest">{b.contact_name ?? b.customers?.full_name}</span>
                      <span className="block truncate text-sm text-slate">{formatClock(b.start_at)}, {b.pools?.name}, {b.guests} {b.guests === 1 ? "guest" : "guests"}</span>
                    </span>
                    <BookingStatusBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function ArrivalCard({ a, canOpen }: { a: Arrival; canOpen: boolean }) {
  const balance = Number(a.balance_due);
  const rows: [string, string][] = [
    ["Facility", a.facility],
    ["Date", a.end_date && a.end_date > a.booking_date ? `${formatDate(a.booking_date)} to ${formatDate(a.end_date)}` : formatDate(a.booking_date, "long")],
    ["Schedule", a.schedule || `${formatClock(a.start_at)} to ${formatClock(a.end_at)}`],
    ["Guests", String(a.guests)],
    ["Mobile", a.mobile],
    ...(a.event_type ? ([["Event", a.event_type]] as [string, string][]) : []),
    ...(a.special_requests ? ([["Requests", a.special_requests]] as [string, string][]) : []),
  ];
  return (
    <Card className="overflow-hidden">
      <div className="flex items-start justify-between gap-3 bg-forest p-5 text-ivory">
        <div>
          <h2 className="font-sans text-xl font-semibold">{a.guest}</h2>
          <p className="font-mono text-sm text-champagne">{a.reference}</p>
        </div>
        <BookingStatusBadge status={a.status} />
      </div>
      <CardBody className="space-y-5">
        <dl className="grid gap-2 text-sm">
          {rows.map(([k, v]) => <div key={k} className="grid grid-cols-[6rem_1fr] gap-2"><dt className="text-slate">{k}</dt><dd className="font-medium text-forest">{v}</dd></div>)}
        </dl>
        <p className={`rounded-xl p-4 text-lg font-semibold ${balance > 0 ? "bg-warning-50 text-warning" : "bg-success-50 text-success"}`}>
          {balance > 0 ? `Collect ${peso(balance)}` : "Fully paid"}
          {Number(a.pending_amount) > 0 ? <span className="block text-sm font-normal">{peso(a.pending_amount)} more is waiting to be verified.</span> : null}
        </p>
        {a.checked_in_at ? (
          <p className="flex items-center gap-2 font-medium text-success"><CircleCheck className="size-5" /> Checked in {formatDateTime(a.checked_in_at)}{a.checked_in_by ? ` by ${a.checked_in_by}` : ""}</p>
        ) : !a.can_check_in ? (
          <p className="flex items-center gap-2 font-medium text-danger"><Clock className="size-5" /> {a.status === "confirmed" ? (a.is_today ? "This booking has ended." : `This booking is for ${formatDate(a.booking_date)}.`) : "Only confirmed bookings can be checked in."}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {a.can_check_in ? <StatusAction bookingId={a.id} to="checked_in" label="Check in" variant="success" description={balance > 0 ? `${a.guest}, ${a.guests} guests. ${peso(balance)} is still to be paid.` : `${a.guest}, ${a.guests} guests.`} /> : null}
          {canOpen ? <Button asChild variant="outline" size="sm"><Link href={`/admin/bookings/${a.id}`}>Open booking</Link></Button> : null}
        </div>
      </CardBody>
    </Card>
  );
}
