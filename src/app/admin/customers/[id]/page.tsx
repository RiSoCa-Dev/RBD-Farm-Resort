import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarPlus, Mail, Phone } from "lucide-react";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { CustomerEditDialog } from "@/components/admin/customer-edit";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, EmptyState, Stat } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { BookingStatusBadge, PaymentStateBadge } from "@/components/shared/status-badge";
import { formatDate, peso } from "@/lib/format";
import type { BookingStatus, PaymentState } from "@/types";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePermission("customers.view", `/admin/customers/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: customer } = await supabase.from("customers").select("id, full_name, mobile, email, notes, created_at, user_id").eq("id", id).maybeSingle();
  if (!customer) notFound();
  const { data: bookingData } = await supabase
    .from("bookings")
    .select("id, reference, booking_date, status, guests, total_amount, pools(name), booking_periods(name)")
    .eq("customer_id", id)
    .order("booking_date", { ascending: false });
  const bookings = (bookingData ?? []) as unknown as {
    id: string;
    reference: string;
    booking_date: string;
    status: BookingStatus;
    guests: number;
    total_amount: number;
    pools: { name: string } | null;
    booking_periods: { name: string } | null;
  }[];
  const { data: balances } = bookings.length
    ? await supabase.from("booking_balances").select("booking_id, net_paid, balance_due, payment_state").in("booking_id", bookings.map((b) => b.id))
    : { data: [] as { booking_id: string; net_paid: number; balance_due: number; payment_state: string }[] };
  const bal = new Map((balances ?? []).map((b) => [b.booking_id as string, b]));
  const lifetime = (balances ?? []).reduce((s, b) => s + Number(b.net_paid), 0);
  const outstanding = bookings
    .filter((b) => ["confirmed", "checked_in", "completed"].includes(b.status))
    .reduce((s, b) => s + Number(bal.get(b.id)?.balance_due ?? 0), 0);
  const completed = bookings.filter((b) => b.status === "completed").length;
  const cancelled = bookings.filter((b) => ["cancelled", "rejected", "no_show"].includes(b.status)).length;

  return (
    <>
      <Link href="/admin/customers" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-royal hover:underline">
        <ArrowLeft className="size-4" /> Customers
      </Link>
      <PageHeader
        title={customer.full_name}
        description={`Customer since ${formatDate(customer.created_at, "long")}${customer.user_id ? " · has an online account" : ""}`}
        actions={
          <>
            {user.permissions.has("customers.manage") ? <CustomerEditDialog customer={customer} /> : null}
            {user.permissions.has("bookings.manage") ? (
              <Button asChild size="sm" variant="book">
                <Link href={`/admin/bookings/new`}><CalendarPlus /> New booking</Link>
              </Button>
            ) : null}
          </>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Bookings" value={String(bookings.length)} hint={`${completed} completed · ${cancelled} cancelled/no-show`} />
        <Stat label="Lifetime paid" value={peso(lifetime)} accent />
        <Stat label="Outstanding balance" value={peso(outstanding)} />
        <Stat label="Repeat customer" value={bookings.length > 1 ? "Yes" : "No"} />
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <Card className="h-fit">
          <CardHeader title="Contact" />
          <CardBody className="grid gap-3 text-sm">
            <a href={`tel:${customer.mobile}`} className="flex items-center gap-2 text-ink hover:text-royal"><Phone className="size-4 text-royal" /> {customer.mobile}</a>
            <a href={`mailto:${customer.email}`} className="flex items-center gap-2 break-all text-ink hover:text-royal"><Mail className="size-4 text-royal" /> {customer.email}</a>
            <div className="border-t border-line pt-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate">Internal notes</p>
              <p className="mt-1 whitespace-pre-line text-ink">{customer.notes || <span className="text-slate">No notes yet.</span>}</p>
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Booking history" />
          {bookings.length === 0 ? (
            <EmptyState title="No bookings yet" />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Reference</Th>
                  <Th>Date</Th>
                  <Th>Pool</Th>
                  <Th>Status</Th>
                  <Th>Payment</Th>
                  <Th className="text-right">Total</Th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => {
                  const x = bal.get(b.id);
                  return (
                    <Tr key={b.id}>
                      <Td><Link href={`/admin/bookings/${b.id}`} className="font-mono text-xs font-semibold text-royal hover:underline">{b.reference}</Link></Td>
                      <Td className="text-xs">{formatDate(b.booking_date)}<span className="block text-slate">{b.booking_periods?.name}</span></Td>
                      <Td className="text-xs">{b.pools?.name} · {b.guests} guests</Td>
                      <Td><BookingStatusBadge status={b.status} /></Td>
                      <Td>{x ? <PaymentStateBadge state={x.payment_state as PaymentState} /> : null}</Td>
                      <Td className="text-right font-semibold tabular-nums">{peso(b.total_amount)}</Td>
                    </Tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </Card>
      </div>
    </>
  );
}
