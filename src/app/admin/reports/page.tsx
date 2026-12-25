import type { Metadata } from "next";
import { AlertCircle, Download } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { resolveRange } from "@/lib/dates";
import { firstParam } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { RangeFilter } from "@/components/admin/range-filter";
import { CountBarChart, DonutChart, HorizontalMoneyBars, MoneyAreaChart } from "@/components/admin/charts";
import { PrintButton } from "@/components/shared/print-button";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, EmptyState, Stat } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { BOOKING_STATUS, PAYMENT_METHOD, formatDate, peso } from "@/lib/format";
import type { BookingStatus, PaymentMethod } from "@/types";

export const metadata: Metadata = { title: "Reports" };

interface Financial {
  bucket: "day" | "month";
  totals: {
    booking_sales: number;
    bookings_count: number;
    average_booking_value: number;
    payments_received: number;
    refunds: number;
    expenses_paid: number;
    net_cash_movement: number;
    pending_payments: number;
    pending_payments_count: number;
    outstanding_receivables: number;
    cancelled_count: number;
    no_show_count: number;
  };
  series: { bucket: string; received: number; refunds: number; expenses: number; sales: number; bookings: number; net: number }[];
  by_pool: { pool: string; sales: number; bookings: number; received: number }[];
  by_method: { method: PaymentMethod; amount: number; count: number }[];
  by_category: { category: string; amount: number; count: number }[];
  refund_list: { date: string; amount: number; reason: string; reference: string }[];
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("reports.view", "/admin/reports");
  const sp = await searchParams;
  const range = resolveRange(firstParam(sp.range) ?? "month", firstParam(sp.from), firstParam(sp.to));
  const canFinancial = user.permissions.has("reports.financial");
  const supabase = await createClient();

  const [{ data: bookingRows }, fin, { data: dash }] = await Promise.all([
    supabase.from("bookings").select("status, source, guests, pools(name)").gte("booking_date", range.from).lte("booking_date", range.to).limit(10000),
    canFinancial ? supabase.rpc("financial_report", { p_from: range.from, p_to: range.to }) : Promise.resolve({ data: null, error: null }),
    supabase.rpc("dashboard_summary", { p_from: range.from, p_to: range.to }),
  ]);
  const bookings = (bookingRows ?? []) as unknown as { status: BookingStatus; source: string; guests: number; pools: { name: string } | null }[];
  const report = fin.data as Financial | null;
  const occupancy = ((dash as { ops?: { occupancy?: { pool: string; booked_days: number; days: number; rate: number }[] } } | null)?.ops?.occupancy ?? []);

  const byStatus = Object.keys(BOOKING_STATUS).map((s) => ({ label: BOOKING_STATUS[s as BookingStatus].label, value: bookings.filter((b) => b.status === s).length })).filter((x) => x.value > 0);
  const bySource = ["online", "walk_in", "phone", "admin"].map((s) => ({ label: s.replace("_", "-"), value: bookings.filter((b) => b.source === s).length })).filter((x) => x.value > 0);
  const served = bookings.filter((b) => ["checked_in", "completed"].includes(b.status));
  const guestsServed = served.reduce((s, b) => s + b.guests, 0);
  const qs = `from=${range.from}&to=${range.to}`;

  return (
    <>
      <PageHeader
        title="Reports"
        description={`${formatDate(range.from, "long")} – ${formatDate(range.to, "long")}`}
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button asChild variant="outline">
              <a href={`/api/admin/export/bookings?${qs}`}><Download /> Bookings CSV</a>
            </Button>
            {canFinancial ? (
              <Button asChild variant="outline">
                <a href={`/api/admin/export/report?${qs}`}><Download /> Financial CSV</a>
              </Button>
            ) : null}
            <PrintButton label="Print report" />
          </div>
        }
      />
      <div className="mb-6 print:hidden">
        <RangeFilter preset={range.preset} from={range.from} to={range.to} />
      </div>

      <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wider text-slate">Operations</h2>
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Bookings in range" value={String(bookings.length)} />
        <Stat label="Checked in / completed" value={String(served.length)} />
        <Stat label="Guests served" value={guestsServed.toLocaleString("en-PH")} />
        <Stat label="Cancelled, and no-shows" value={`${bookings.filter((b) => ["cancelled", "rejected"].includes(b.status)).length}, and ${bookings.filter((b) => b.status === "no_show").length}`} />
      </div>
      <div className="mb-8 grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader title="Bookings by status" />
          <CardBody>{byStatus.length ? <DonutChart data={byStatus} /> : <p className="text-sm text-slate">No bookings in this range.</p>}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Booking source" />
          <CardBody>{bySource.length ? <DonutChart data={bySource} /> : <p className="text-sm text-slate">No bookings in this range.</p>}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Occupancy" description="Share of days with a confirmed booking" />
          <CardBody className="grid gap-3">
            {occupancy.map((o) => (
              <div key={o.pool}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-medium text-ink">{o.pool}</span><span className="tabular-nums text-slate">{Number(o.rate).toFixed(0)}%, {o.booked_days}/{o.days} days</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-mist"><div className="h-full rounded-full bg-palm" style={{ width: `${Math.min(100, Number(o.rate))}%` }} /></div>
              </div>
            ))}
            {occupancy.length === 0 ? <p className="text-sm text-slate">No facilities yet.</p> : null}
          </CardBody>
        </Card>
      </div>

      <h2 className="mb-3 font-sans text-sm font-semibold uppercase tracking-wider text-slate">Finance</h2>
      {!canFinancial ? (
        <Card><EmptyState icon={<AlertCircle />} title="Financial reports are restricted" description="Ask an administrator for financial report access." /></Card>
      ) : !report ? (
        <Card><EmptyState icon={<AlertCircle />} title="The financial report could not be loaded" description={fin.error?.message ?? "Please try a shorter date range."} /></Card>
      ) : (
        <>
          <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Payments received" value={peso(report.totals.payments_received)} accent hint="Verified payments by payment date" />
            <Stat label="Refunds" value={peso(report.totals.refunds)} />
            <Stat label="Expenses" value={peso(report.totals.expenses_paid)} />
            <Stat label="Net cash movement" value={peso(report.totals.net_cash_movement)} hint="Received − refunds − expenses" />
            <Stat label="Booking sales" value={peso(report.totals.booking_sales)} hint={`${report.totals.bookings_count} confirmed/served bookings by visit date`} />
            <Stat label="Average booking value" value={peso(report.totals.average_booking_value)} />
            <Stat label="Outstanding receivables" value={peso(report.totals.outstanding_receivables)} hint="Unpaid balances on confirmed bookings (all dates)" />
            <Stat label="Payments under review" value={peso(report.totals.pending_payments)} hint={`${report.totals.pending_payments_count} pending (all dates)`} />
          </div>
          <div className="mb-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            <Card>
              <CardHeader title={`Cash in vs. cash out (by ${report.bucket})`} />
              <CardBody>
                <MoneyAreaChart
                  data={report.series.map((s) => ({ date: s.bucket, received: Number(s.received), expenses: Number(s.expenses), refunds: Number(s.refunds) }))}
                  series={[
                    { key: "received", label: "Received", color: "royal" },
                    { key: "expenses", label: "Expenses", color: "gold" },
                    { key: "refunds", label: "Refunds", color: "danger" },
                  ]}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Received by method" />
              <CardBody>
                {report.by_method.length ? (
                  <DonutChart data={report.by_method.map((m) => ({ label: PAYMENT_METHOD[m.method] ?? m.method, value: Number(m.amount) }))} />
                ) : (
                  <p className="text-sm text-slate">No verified payments in this range.</p>
                )}
              </CardBody>
            </Card>
          </div>
          <div className="mb-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Bookings per period" />
              <CardBody>
                <CountBarChart data={report.series.map((s) => ({ date: s.bucket, bookings: Number(s.bookings) }))} series={[{ key: "bookings", label: "Bookings", color: "royal" }]} />
              </CardBody>
            </Card>
            <Card>
              <CardHeader title="Expenses by category" />
              <CardBody>
                {report.by_category.length ? (
                  <HorizontalMoneyBars data={report.by_category.map((c) => ({ label: c.category, value: Number(c.amount) }))} />
                ) : (
                  <p className="text-sm text-slate">No expenses in this range.</p>
                )}
              </CardBody>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="Revenue by pool" />
              <Table>
                <thead>
                  <tr><Th>Facility</Th><Th className="text-right">Bookings</Th><Th className="text-right">Sales</Th><Th className="text-right">Received</Th></tr>
                </thead>
                <tbody>
                  {report.by_pool.map((p) => (
                    <Tr key={p.pool}>
                      <Td className="font-medium">{p.pool}</Td>
                      <Td className="text-right tabular-nums">{p.bookings}</Td>
                      <Td className="text-right tabular-nums">{peso(p.sales)}</Td>
                      <Td className="text-right font-semibold tabular-nums">{peso(p.received)}</Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </Card>
            <Card>
              <CardHeader title="Refunds" />
              {report.refund_list.length === 0 ? (
                <EmptyState title="No refunds in this range" />
              ) : (
                <Table>
                  <thead>
                    <tr><Th>Date</Th><Th>Booking</Th><Th>Reason</Th><Th className="text-right">Amount</Th></tr>
                  </thead>
                  <tbody>
                    {report.refund_list.map((r, i) => (
                      <Tr key={i}>
                        <Td className="text-xs">{formatDate(r.date)}</Td>
                        <Td className="font-mono text-xs">{r.reference}</Td>
                        <Td className="text-xs">{r.reason}</Td>
                        <Td className="text-right font-semibold tabular-nums">{peso(r.amount)}</Td>
                      </Tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
