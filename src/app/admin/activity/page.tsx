import type { Metadata } from "next";
import { History, Search } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import { firstParam } from "@/lib/utils";
import { isIsoDate } from "@/lib/dates";

export const metadata: Metadata = { title: "Activity Logs" };

const ENTITIES = ["bookings", "payments", "refunds", "expenses", "pools", "pricing_rules", "booking_periods", "maintenance_schedules", "website_settings", "user_roles", "profiles", "customers", "employees", "amenities", "gallery_images", "setup_items"];

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("audit.view", "/admin/activity");
  const sp = await searchParams;
  const entity = firstParam(sp.entity);
  const actor = firstParam(sp.actor);
  const action = (firstParam(sp.action) ?? "").replace(/[^a-z_.]/g, "").slice(0, 40);
  const from = isIsoDate(firstParam(sp.from)) ? firstParam(sp.from) : undefined;
  const to = isIsoDate(firstParam(sp.to)) ? firstParam(sp.to) : undefined;
  const page = Math.max(1, Number(firstParam(sp.page) ?? 1) || 1);
  const pageSize = 50;
  const supabase = await createClient();

  let query = supabase.from("audit_logs").select("id, action, entity_type, entity_id, summary, details, created_at, actor:profiles!audit_logs_actor_id_fkey(full_name, email)", { count: "exact" });
  if (entity && ENTITIES.includes(entity)) query = query.eq("entity_type", entity);
  if (actor && /^[0-9a-f-]{36}$/.test(actor)) query = query.eq("actor_id", actor);
  if (action) query = query.ilike("action", `${action}%`);
  if (from) query = query.gte("created_at", `${from}T00:00:00+08:00`);
  if (to) query = query.lte("created_at", `${to}T23:59:59.999+08:00`);
  const [{ data, count }, { data: staff }] = await Promise.all([
    query.order("created_at", { ascending: false }).range((page - 1) * pageSize, page * pageSize - 1),
    supabase.from("user_roles").select("user_id, profiles!user_roles_user_id_fkey(full_name)"),
  ]);
  const rows = (data ?? []) as unknown as { id: number; action: string; entity_type: string; entity_id: string | null; summary: string; details: Record<string, unknown>; created_at: string; actor: { full_name: string; email: string } | null }[];
  const actors = new Map<string, string>();
  for (const s of (staff ?? []) as unknown as { user_id: string; profiles: { full_name: string } | null }[]) actors.set(s.user_id, s.profiles?.full_name || s.user_id.slice(0, 8));

  return (
    <>
      <PageHeader title="Activity Logs" description="A permanent record of important actions. Entries cannot be edited or deleted." />
      <Card>
        <form className="grid gap-3 border-b border-line p-4 md:grid-cols-6" role="search">
          <Select name="entity" defaultValue={entity ?? ""} aria-label="Record type">
            <option value="">All records</option>
            {ENTITIES.map((e) => <option key={e} value={e}>{e.replace(/_/g, " ")}</option>)}
          </Select>
          <Select name="actor" defaultValue={actor ?? ""} aria-label="Staff member">
            <option value="">Anyone</option>
            {[...actors.entries()].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Input name="action" defaultValue={action} placeholder="Action, e.g. booking." aria-label="Action" />
          <Input type="date" name="from" defaultValue={from} aria-label="From" />
          <Input type="date" name="to" defaultValue={to} aria-label="To" />
          <Button type="submit" variant="primary"><Search /> Filter</Button>
        </form>
        {rows.length === 0 ? (
          <EmptyState icon={<History />} title="No activity found" />
        ) : (
          <Table>
            <thead><tr><Th>When</Th><Th>Who</Th><Th>Action</Th><Th>Details</Th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(r.created_at)}</Td>
                  <Td className="text-xs">{r.actor?.full_name || r.actor?.email || <span className="text-slate">System / customer</span>}</Td>
                  <Td className="text-xs"><span className="font-mono">{r.action}</span><span className="block text-slate">{r.entity_type.replace(/_/g, " ")}</span></Td>
                  <Td className="max-w-md text-xs">
                    <p className="text-ink">{r.summary}</p>
                    {r.details && Object.keys(r.details).length ? (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-royal">Show changes</summary>
                        <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-mist p-2 text-[11px] leading-snug">{JSON.stringify(r.details, null, 2)}</pre>
                      </details>
                    ) : null}
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
        <Pagination page={page} pageSize={pageSize} count={count ?? 0} params={{ entity, actor, action: action || undefined, from, to }} />
      </Card>
    </>
  );
}
