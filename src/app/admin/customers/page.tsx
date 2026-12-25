import type { Metadata } from "next";
import Link from "next/link";
import { Download, Repeat, Search, Users } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { sanitizeSearch } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDate, peso } from "@/lib/format";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Customers" };

interface CustomerRow {
  id: string;
  full_name: string;
  mobile: string;
  email: string;
  created_at: string;
  user_id: string | null;
}

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("customers.view", "/admin/customers");
  const sp = await searchParams;
  const q = sanitizeSearch(firstParam(sp.q));
  const sort = firstParam(sp.sort) === "name" ? "name" : "recent";
  const page = Math.max(1, Number(firstParam(sp.page) ?? 1) || 1);
  const pageSize = 25;
  const supabase = await createClient();

  let query = supabase.from("customers").select("id, full_name, mobile, email, created_at, user_id", { count: "exact" });
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,mobile.ilike.%${q.replace(/\s/g, "")}%`);
  query = sort === "name" ? query.order("full_name") : query.order("created_at", { ascending: false });
  const { data, count } = await query.range((page - 1) * pageSize, page * pageSize - 1);
  const rows = (data ?? []) as CustomerRow[];

  // Booking counts and lifetime value for the customers on this page.
  const stats = new Map<string, { bookings: number; completed: number; paid: number; last: string | null }>();
  if (rows.length) {
    const { data: bookings } = await supabase
      .from("bookings")
      .select("id, customer_id, status, booking_date")
      .in("customer_id", rows.map((r) => r.id));
    const ids = (bookings ?? []).map((b) => b.id as string);
    const { data: balances } = ids.length
      ? await supabase.from("booking_balances").select("booking_id, net_paid").in("booking_id", ids)
      : { data: [] as { booking_id: string; net_paid: number }[] };
    const paidMap = new Map((balances ?? []).map((b) => [b.booking_id as string, Number(b.net_paid)]));
    for (const b of bookings ?? []) {
      const s = stats.get(b.customer_id as string) ?? { bookings: 0, completed: 0, paid: 0, last: null };
      s.bookings += 1;
      if (b.status === "completed") s.completed += 1;
      s.paid += paidMap.get(b.id as string) ?? 0;
      if (!s.last || (b.booking_date as string) > s.last) s.last = b.booking_date as string;
      stats.set(b.customer_id as string, s);
    }
  }

  return (
    <>
      <PageHeader
        title="Customers"
        description="Everyone who has booked online or was booked by staff."
        actions={
          <Button asChild variant="outline">
            <a href={`/api/admin/export/customers${q ? `?q=${encodeURIComponent(q)}` : ""}`}><Download /> Export CSV</a>
          </Button>
        }
      />
      <Card>
        <form className="grid gap-3 border-b border-line p-4 sm:grid-cols-[1fr_200px_auto]" role="search">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-slate" aria-hidden="true" />
            <Input name="q" defaultValue={q} placeholder="Name, mobile or email" className="pl-9" aria-label="Search customers" />
          </div>
          <Select name="sort" defaultValue={sort} aria-label="Sort">
            <option value="recent">Newest first</option>
            <option value="name">Name A–Z</option>
          </Select>
          <Button type="submit" variant="primary"><Search /> Search</Button>
        </form>
        {rows.length === 0 ? (
          <EmptyState icon={<Users />} title="No customers found" description={q ? "Try a different search." : "Customers appear here after their first booking."} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Contact</Th>
                <Th className="text-right">Bookings</Th>
                <Th className="text-right">Total paid</Th>
                <Th>Last visit</Th>
                <Th>Since</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const s = stats.get(c.id);
                return (
                  <Tr key={c.id}>
                    <Td>
                      <Link href={`/admin/customers/${c.id}`} className="font-semibold text-forest hover:text-palm hover:underline">{c.full_name}</Link>
                      <div className="mt-1 flex gap-1">
                        {s && s.bookings > 1 ? <Badge tone="gold"><Repeat className="size-3" /> Repeat</Badge> : null}
                        {c.user_id ? <Badge tone="sky">Account</Badge> : null}
                      </div>
                    </Td>
                    <Td className="text-xs">{c.mobile}<span className="block text-slate">{c.email}</span></Td>
                    <Td className="text-right tabular-nums">{s?.bookings ?? 0}</Td>
                    <Td className="text-right font-semibold tabular-nums">{peso(s?.paid ?? 0)}</Td>
                    <Td className="text-xs">{s?.last ? formatDate(s.last) : "—"}</Td>
                    <Td className="text-xs text-slate">{formatDate(c.created_at)}</Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} count={count ?? 0} params={{ q: q || undefined, sort }} />
      </Card>
    </>
  );
}
