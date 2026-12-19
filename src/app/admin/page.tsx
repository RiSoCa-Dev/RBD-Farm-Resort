import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Banknote, CalendarCheck, CalendarClock, CircleDollarSign, Clock, CreditCard, Hourglass, Receipt, TrendingUp, Wallet } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { resolveRange } from "@/lib/dates";
import { firstParam } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { RangeFilter } from "@/components/admin/range-filter";
import { Card, CardBody, CardHeader, EmptyState, Stat } from "@/components/ui/card";
import { BookingStatusBadge } from "@/components/shared/status-badge";
import { CountBarChart, DonutChart, MoneyAreaChart } from "@/components/admin/charts";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHOD, formatDate, formatDateTime, peso } from "@/lib/format";
import type { BookingStatus, PaymentMethod } from "@/types";

export const metadata: Metadata = { title: "Overview" };

interface Dashboard {
  ops: {
    today: string;
    todays_bookings: number;
    todays_checked_in: number;
    pending_reservations: number;
    confirmed_upcoming: number;
    range_bookings: number;
    pending_payment_approvals: number;
    cancellation_requests: number;
    occupancy: { pool: string; booked_days: number; days: number; rate: number }[];
    booking_trend: { date: string; bookings: number; cancelled: number }[];
    upcoming_checkins: { id: string; reference: string; customer: string; pool: string; period: string; date: string; guests: number; status: BookingStatus }[];
    recent_reservations: { id: string; reference: string; customer: string; pool: string; date: string; status: BookingStatus; total: number; created_at: string }[];
    recent_activity: { summary: string; action: string; at: string; actor: string }[];
  };
  financial: null | {
    todays_expected_revenue: number;
    payments_collected: number;
    refunds: number;
    expenses: number;
    outstanding_balances: number;
    pending_payment_amount: number;
    month_revenue: number;
    month_expenses: number;
    net_cash_position: number;
    revenue_series: { date: string; received: number; expenses: number }[];
    payment_breakdown: { method: PaymentMethod; amount: number }[];
  };
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("dashboard.view");
  const sp = await searchParams;
  const range = resolveRange(firstParam(sp.range) ?? "month", firstParam(sp.from), firstParam(sp.to));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("dashboard_summary", { p_from: range.from, p_to: range.to });

  if (error || !data) {
    return (
      <Card>
        <EmptyState icon={<AlertCircle />} title="Dashboard data could not be loaded" description="Please refresh the page. If this continues, check the database connection." />
      </Card>
    );
  }
  const d = data as Dashboard;
  const fin = d.financial;
  const occupancyAvg = d.ops.occupancy.length ? d.ops.occupancy.reduce((s, o) => s + Number(o.rate), 0) / d.ops.occupancy.length : 0;

  return (
    <>
      <PageHeader
        title={`Good ${greeting()}, ${user.fullName.split(" ")[0] || "there"}`}
        description={`Here's what is happening at RBD Farms today, ${formatDate(d.ops.today, "long")}.`}
        actions={
          user.permissions.has("bookings.manage") ? (
            <Button asChild variant="book">
              <Link href="/admin/bookings/new"><CalendarCheck /> New reservation</Link>
            </Button>
          ) : null
        }
      />

      <section aria-label="Today" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Today's bookings" value={d.ops.todays_bookings} hint={`${d.ops.todays_checked_in} checked in`} icon={<CalendarClock />} accent />
        <Stat label="Pending reservations" value={d.ops.pending_reservations} hint="Awaiting payment or review" icon={<Hourglass />} />
        <Stat label="Confirmed upcoming" value={d.ops.confirmed_upcoming} hint="From today onward" icon={<CalendarCheck />} />
        {fin ? (
          <Stat label="Today's expected revenue" value={peso(fin.todays_expected_revenue)} hint="Confirmed bookings today" icon={<TrendingUp />} />
        ) : (
          <Stat label="Payments to verify" value={d.ops.pending_payment_approvals} icon={<CreditCard />} />
        )}
      </section>

      {d.ops.pending_payment_approvals > 0 || d.ops.cancellation_requests > 0 ? (
        <div className="mt-4 flex flex-wrap gap-3">
          {d.ops.pending_payment_approvals > 0 && user.permissions.has("payments.view") ? (
            <Link href="/admin/payments?status=pending" className="flex items-center gap-2 rounded-full bg-sun-100 px-4 py-2 text-sm font-semibold text-gold-700 ring-1 ring-gold/30 hover:bg-sun/40">
              <CreditCard className="size-4" /> {d.ops.pending_payment_approvals} payment{d.ops.pending_payment_approvals === 1 ? "" : "s"} awaiting verification
            </Link>
          ) : null}
          {d.ops.cancellation_requests > 0 ? (
            <Link href="/admin/bookings?cancel=requested" className="flex items-center gap-2 rounded-full bg-danger-50 px-4 py-2 text-sm font-semibold text-danger ring-1 ring-danger/20">
              <AlertCircle className="size-4" /> {d.ops.cancellation_requests} cancellation request{d.ops.cancellation_requests === 1 ? "" : "s"}
            </Link>
          ) : null}
        </div>
      ) : null}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-sans text-lg font-semibold text-navy">Performance · {formatDate(range.from)} – {formatDate(range.to)}</h2>
        <RangeFilter preset={range.preset} from={range.from} to={range.to} />
      </div>

      {fin ? (
        <section aria-label="Finance" className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Payments collected" value={peso(fin.payments_collected)} hint="Verified payments in range" icon={<Banknote />} />
          <Stat label="Expenses" value={peso(fin.expenses)} hint={fin.refunds > 0 ? `+ ${peso(fin.refunds)} refunds` : "Recorded expenses"} icon={<Receipt />} />
          <Stat label="Net cash position" value={peso(fin.net_cash_position)} hint="Collected − refunds − expenses" icon={<Wallet />} accent />
          <Stat label="Outstanding balances" value={peso(fin.outstanding_balances)} hint={`${peso(fin.pending_payment_amount)} under verification`} icon={<CircleDollarSign />} />
          <Stat label="Revenue this month" value={peso(fin.month_revenue)} icon={<TrendingUp />} />
          <Stat label="Expenses this month" value={peso(fin.month_expenses)} icon={<Receipt />} />
          <Stat label="Bookings in range" value={d.ops.range_bookings} icon={<CalendarCheck />} />
          <Stat label="Average pool occupancy" value={`${occupancyAvg.toFixed(0)}%`} hint="Booked days in range" icon={<Clock />} />
        </section>
      ) : (
        <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="Bookings in range" value={d.ops.range_bookings} icon={<CalendarCheck />} />
          <Stat label="Average pool occupancy" value={`${occupancyAvg.toFixed(0)}%`} icon={<Clock />} />
        </section>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        {fin ? (
          <Card className="xl:col-span-2">
            <CardHeader title="Revenue vs expenses" description="Verified payments received and expenses recorded per day" />
            <CardBody>
              <MoneyAreaChart
                data={fin.revenue_series.map((r) => ({ date: r.date, received: Number(r.received), expenses: Number(r.expenses) }))}
                series={[
                  { key: "received", label: "Payments received", color: "royal" },
                  { key: "expenses", label: "Expenses", color: "gold" },
                ]}
              />
            </CardBody>
          </Card>
        ) : null}
        {fin ? (
          <Card>
            <CardHeader title="Payment methods" description="Verified payments in range" />
            <CardBody>
              <DonutChart data={fin.payment_breakdown.map((p) => ({ label: PAYMENT_METHOD[p.method], value: Number(p.amount) }))} />
            </CardBody>
          </Card>
        ) : null}
        <Card className={fin ? "xl:col-span-2" : "xl:col-span-2"}>
          <CardHeader title="Booking trend" description="Reservations created and cancelled per day" />
          <CardBody>
            <CountBarChart
              data={d.ops.booking_trend}
              series={[
                { key: "bookings", label: "New bookings", color: "royal" },
                { key: "cancelled", label: "Cancelled", color: "gold" },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Pool occupancy" description="Days with a confirmed booking" />
          <CardBody className="space-y-4">
            {d.ops.occupancy.length === 0 ? <p className="text-sm text-slate">No active pools.</p> : null}
            {d.ops.occupancy.map((o) => (
              <div key={o.pool}>
                <div className="flex justify-between text-sm">
                  <span className="font-medium text-navy">{o.pool}</span>
                  <span className="tabular-nums text-slate">{o.booked_days}/{o.days} days · {Number(o.rate).toFixed(0)}%</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-pale">
                  <div className="h-full rounded-full bg-gradient-to-r from-royal to-sky" style={{ width: `${Math.min(100, Number(o.rate))}%` }} />
                </div>
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Upcoming check-ins" description="Next 7 days" action={<Link href="/admin/calendar" className="text-sm font-semibold text-royal hover:underline">Calendar</Link>} />
          {d.ops.upcoming_checkins.length === 0 ? (
            <EmptyState title="No confirmed arrivals this week" />
          ) : (
            <ul className="divide-y divide-line">
              {d.ops.upcoming_checkins.map((b) => (
                <li key={b.id}>
                  <Link href={`/admin/bookings/${b.id}`} className="block px-5 py-3 hover:bg-pale/60">
                    <p className="text-sm font-semibold text-navy">{b.customer}</p>
                    <p className="text-xs text-slate">{formatDate(b.date)} · {b.pool} · {b.guests} guests</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent reservations" action={<Link href="/admin/bookings" className="text-sm font-semibold text-royal hover:underline">All bookings</Link>} />
          {d.ops.recent_reservations.length === 0 ? (
            <EmptyState title="No reservations yet" />
          ) : (
            <ul className="divide-y divide-line">
              {d.ops.recent_reservations.map((b) => (
                <li key={b.id}>
                  <Link href={`/admin/bookings/${b.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-pale/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">{b.customer}</p>
                      <p className="truncate text-xs text-slate">{b.reference} · {b.pool} · {formatDate(b.date)}</p>
                    </div>
                    <BookingStatusBadge status={b.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent activity" action={user.permissions.has("audit.view") ? <Link href="/admin/activity" className="text-sm font-semibold text-royal hover:underline">Activity log</Link> : null} />
          {d.ops.recent_activity.length === 0 ? (
            <EmptyState title={user.permissions.has("audit.view") ? "No activity yet" : "Activity is visible to managers"} />
          ) : (
            <ul className="divide-y divide-line">
              {d.ops.recent_activity.map((a, i) => (
                <li key={i} className="px-5 py-3">
                  <p className="text-sm text-navy">{a.summary}</p>
                  <p className="text-xs text-slate">{a.actor} · {formatDateTime(a.at)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone: "Asia/Manila" }).format(new Date()));
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}
