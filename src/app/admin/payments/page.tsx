import type { Metadata } from "next";
import Link from "next/link";
import { Download, FileImage, Search, Wallet } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { Card, EmptyState, Stat } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { PaymentStatusBadge } from "@/components/shared/status-badge";
import { PAYMENT_KIND, PAYMENT_METHOD, formatDateTime, peso } from "@/lib/format";
import { cn, firstParam } from "@/lib/utils";
import { isIsoDate } from "@/lib/dates";
import type { PaymentKind, PaymentMethod, PaymentStatus } from "@/types";

export const metadata: Metadata = { title: "Payments" };

const TABS = [
  ["pending", "Needs verification"],
  ["verified", "Verified"],
  ["rejected", "Rejected"],
  ["all", "All"],
] as const;

interface Row {
  id: string;
  reference: string;
  amount: number;
  method: PaymentMethod;
  kind: PaymentKind;
  status: PaymentStatus;
  external_reference: string | null;
  paid_at: string;
  created_at: string;
  submitted_by_customer: boolean;
  bookings: { id: string; reference: string; customers: { full_name: string } | null } | null;
  payment_proofs: { id: string }[];
  receipts: { receipt_number: string } | { receipt_number: string }[] | null;
}

export default async function PaymentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("payments.view", "/admin/payments");
  const sp = await searchParams;
  const tab = (TABS.find(([k]) => k === firstParam(sp.tab))?.[0] ?? "pending") as (typeof TABS)[number][0];
  const method = firstParam(sp.method);
  const from = isIsoDate(firstParam(sp.from)) ? firstParam(sp.from) : undefined;
  const to = isIsoDate(firstParam(sp.to)) ? firstParam(sp.to) : undefined;
  const q = sanitizeSearch(firstParam(sp.q));
  const page = Math.max(1, Number(firstParam(sp.page) ?? 1) || 1);
  const pageSize = 25;

  const supabase = await createClient();
  let query = supabase
    .from("payments")
    .select(
      "id, reference, amount, method, kind, status, external_reference, paid_at, created_at, submitted_by_customer, bookings!inner(id, reference, customers(full_name)), payment_proofs(id), receipts(receipt_number)",
      { count: "exact" },
    );
  if (tab !== "all") query = query.eq("status", tab);
  if (method && method in PAYMENT_METHOD) query = query.eq("method", method);
  if (from) query = query.gte("paid_at", `${from}T00:00:00+08:00`);
  if (to) query = query.lte("paid_at", `${to}T23:59:59.999+08:00`);
  if (q) query = query.or(`reference.ilike.%${q}%,external_reference.ilike.%${q}%`);

  const [{ data, count }, pendingAgg] = await Promise.all([
    query.order(tab === "pending" ? "created_at" : "paid_at", { ascending: tab === "pending" }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase.from("payments").select("amount").eq("status", "pending"),
  ]);
  const rows = (data ?? []) as unknown as Row[];
  const pendingTotal = (pendingAgg.data ?? []).reduce((s, r) => s + Number(r.amount), 0);
  const pendingCount = pendingAgg.data?.length ?? 0;

  const params = { tab, method, from, to, q: q || undefined };
  const exportParams = new URLSearchParams(Object.entries({ status: tab === "all" ? undefined : tab, method, from, to }).filter(([, v]) => v) as [string, string][]);

  return (
    <>
      <PageHeader
        title="Payments"
        description="Verify customer payments, review history and print receipts. A screenshot is never treated as proof by itself."
        actions={
          <Button asChild variant="outline">
            <a href={`/api/admin/export/payments?${exportParams.toString()}`}><Download /> Export CSV</a>
          </Button>
        }
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Stat label="Awaiting verification" value={String(pendingCount)} icon={<Wallet />} accent={pendingCount > 0} />
        <Stat label="Amount under review" value={peso(pendingTotal)} />
      </div>
      <Card>
        <div className="flex flex-wrap gap-1 border-b border-line px-4 pt-3" role="tablist" aria-label="Payment status">
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              href={`?tab=${key}`}
              role="tab"
              aria-selected={tab === key}
              className={cn(
                "-mb-px rounded-t-lg border-b-2 px-3 py-2 text-sm font-semibold",
                tab === key ? "border-palm text-palm" : "border-transparent text-slate hover:text-forest",
              )}
            >
              {label}
              {key === "pending" && pendingCount ? <span className="ml-1.5 rounded-full bg-champagne px-1.5 text-xs text-forest">{pendingCount}</span> : null}
            </Link>
          ))}
        </div>
        <form className="grid gap-3 border-b border-line p-4 md:grid-cols-5" role="search">
          <input type="hidden" name="tab" value={tab} />
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate" aria-hidden="true" />
            <Input name="q" defaultValue={q} placeholder="Payment ref or GCash/bank reference" className="pl-9" aria-label="Search" />
          </div>
          <Select name="method" defaultValue={method ?? ""} aria-label="Method">
            <option value="">All methods</option>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </Select>
          <Input type="date" name="from" defaultValue={from} aria-label="Paid from" />
          <div className="flex gap-2">
            <Input type="date" name="to" defaultValue={to} aria-label="Paid to" />
            <Button type="submit" size="icon" aria-label="Apply filters"><Search /></Button>
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyState icon={<Wallet />} title={tab === "pending" ? "Nothing waiting for verification" : "No payments found"} description="Try another tab or filter." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Payment</Th>
                <Th>Booking</Th>
                <Th>Type</Th>
                <Th>Method</Th>
                <Th className="text-right">Amount</Th>
                <Th>Paid</Th>
                <Th>Status</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => {
                const receipt = Array.isArray(p.receipts) ? p.receipts[0]?.receipt_number : p.receipts?.receipt_number;
                return (
                  <Tr key={p.id}>
                    <Td>
                      <Link href={`/admin/payments/${p.id}`} className="font-mono text-xs font-semibold text-palm hover:underline">{p.reference}</Link>
                      {p.external_reference ? <p className="text-xs text-slate">Ref {p.external_reference}</p> : null}
                    </Td>
                    <Td>
                      {p.bookings ? (
                        <Link href={`/admin/bookings/${p.bookings.id}`} className="font-mono text-xs hover:underline">{p.bookings.reference}</Link>
                      ) : null}
                      <p className="text-xs text-slate">{p.bookings?.customers?.full_name}</p>
                    </Td>
                    <Td className="text-xs">{PAYMENT_KIND[p.kind]}{p.submitted_by_customer ? <span className="block text-slate">Online submission</span> : null}</Td>
                    <Td className="text-xs">
                      {PAYMENT_METHOD[p.method]}
                      {p.payment_proofs.length ? <FileImage className="ml-1 inline size-3.5 text-palm" aria-label="Has proof" /> : null}
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">{peso(p.amount)}</Td>
                    <Td className="text-xs text-slate">{formatDateTime(p.paid_at)}</Td>
                    <Td>
                      <PaymentStatusBadge status={p.status} />
                      {receipt ? <p className="mt-1 font-mono text-[11px] text-slate">{receipt}</p> : null}
                    </Td>
                    <Td className="text-right">
                      <Button asChild size="sm" variant={p.status === "pending" ? "primary" : "ghost"}>
                        <Link href={`/admin/payments/${p.id}`}>{p.status === "pending" ? "Review" : "View"}</Link>
                      </Button>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} count={count ?? 0} params={params} />
      </Card>
    </>
  );
}
