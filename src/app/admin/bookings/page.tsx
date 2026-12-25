import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus, Download, Search } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { getAllPools, listBookings } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { BookingStatusBadge, PaymentStateBadge } from "@/components/shared/status-badge";
import { BOOKING_STATUS, PAYMENT_STATE, formatDate, peso } from "@/lib/format";
import { firstParam } from "@/lib/utils";
import { isIsoDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("bookings.view", "/admin/bookings");
  const sp = await searchParams;
  const filters = {
    q: firstParam(sp.q),
    status: firstParam(sp.status),
    pool: firstParam(sp.pool),
    payment: firstParam(sp.payment),
    from: isIsoDate(firstParam(sp.from)) ? firstParam(sp.from) : undefined,
    to: isIsoDate(firstParam(sp.to)) ? firstParam(sp.to) : undefined,
    cancel: firstParam(sp.cancel),
  };
  const [pools, { rows, count, page, pageSize }] = await Promise.all([getAllPools(), listBookings({ ...filters, page: Number(firstParam(sp.page) ?? 1) || 1 })]);
  const exportParams = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Search, filter and manage every booking."
        actions={
          <>
            <Button asChild variant="outline">
              <a href={`/api/admin/export/bookings?${exportParams}`}><Download /> Export CSV</a>
            </Button>
            {user.permissions.has("bookings.manage") ? (
              <Button asChild variant="book">
                <Link href="/admin/bookings/new"><CalendarPlus /> New booking</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <Card>
        <form className="grid gap-3 border-b border-line p-4 md:grid-cols-2 xl:grid-cols-7" role="search">
          <div className="relative xl:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate" aria-hidden="true" />
            <Input name="q" defaultValue={filters.q} placeholder="Name, mobile, email or reference" className="pl-9" aria-label="Search" />
          </div>
          <Select name="status" defaultValue={filters.status ?? ""} aria-label="Booking status">
            <option value="">All statuses</option>
            <option value="active">Active (not closed)</option>
            {Object.entries(BOOKING_STATUS).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </Select>
          <Select name="payment" defaultValue={filters.payment ?? ""} aria-label="Payment status">
            <option value="">All payment states</option>
            {Object.entries(PAYMENT_STATE).map(([k, v]) => (
              <option key={k} value={k}>{v.label}</option>
            ))}
          </Select>
          <Select name="pool" defaultValue={filters.pool ?? ""} aria-label="Facility">
            <option value="">All facilities</option>
            {pools.map((p) => (
              <option key={p.id} value={p.id}>{p.name}</option>
            ))}
          </Select>
          <Input type="date" name="from" defaultValue={filters.from} aria-label="From date" />
          <div className="flex gap-2">
            <Input type="date" name="to" defaultValue={filters.to} aria-label="To date" />
            <Button type="submit" size="icon" aria-label="Apply filters"><Search /></Button>
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyState icon={<Search />} title="No bookings match these filters" description="Try clearing some filters." action={<Button asChild variant="outline"><Link href="/admin/bookings">Clear filters</Link></Button>} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Guest</Th>
                <Th>Facility</Th>
                <Th>Date</Th>
                <Th className="text-right">Total</Th>
                <Th className="text-right">Balance</Th>
                <Th>Payment</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <Tr key={b.id}>
                  <Td>
                    <Link href={`/admin/bookings/${b.id}`} className="whitespace-nowrap font-mono text-xs font-semibold text-palm hover:underline">{b.reference}</Link>
                    {b.cancellation_requested_at && ["pending", "awaiting_payment", "payment_verification", "confirmed"].includes(b.status) ? (
                      <span className="mt-1 block text-[11px] font-semibold text-danger">Cancellation requested</span>
                    ) : null}
                  </Td>
                  <Td>
                    <p className="font-medium text-forest">{b.contact_name ?? b.customers?.full_name}</p>
                    <p className="text-xs text-slate">{b.customers?.mobile}</p>
                  </Td>
                  <Td>
                    <p className="text-forest">{b.pools?.name}</p>
                    <p className="text-xs text-slate">{b.schedule_label ?? b.booking_periods?.name}, {b.guests} {b.guests === 1 ? "guest" : "guests"}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{formatDate(b.booking_date)}{b.end_date && b.end_date > b.booking_date ? <span className="block text-xs text-slate">to {formatDate(b.end_date)}</span> : null}</Td>
                  <Td className="text-right tabular-nums">{peso(b.total_amount)}</Td>
                  <Td className="text-right tabular-nums">{b.balance ? peso(b.balance.balance_due) : "—"}</Td>
                  <Td>{b.balance ? <PaymentStateBadge state={b.balance.payment_state} /> : null}</Td>
                  <Td><BookingStatusBadge status={b.status} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} count={count} params={filters} />
      </Card>
    </>
  );
}
