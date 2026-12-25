import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Tags, Wrench } from "lucide-react";
import { CancelMaintenanceButton, MaintenanceDialog } from "@/components/admin/maintenance-dialog";
import { PageHeader } from "@/components/admin/page-header";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui/card";
import { requireStaff } from "@/lib/auth";
import { resortToday } from "@/lib/dates";
import { KIND_LABEL, isBookable, priceLine } from "@/lib/facilities";
import { formatDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { getStaffCatalog } from "@/server/admin-data";

export const metadata: Metadata = { title: "Facilities" };

export default async function FacilitiesPage() {
  const user = await requireStaff("/admin/pools");
  const canEdit = user.permissions.has("pools.manage");
  const canBlock = user.permissions.has("maintenance.manage");
  if (!canEdit && !canBlock) redirect("/admin/forbidden");
  const supabase = await createClient();
  const [{ facilities, packages }, { data: blocks }] = await Promise.all([
    getStaffCatalog(),
    supabase
      .from("maintenance_schedules")
      .select("id, kind, starts_at, ends_at, reason, pools(name)")
      .eq("status", "scheduled")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(50),
  ]);
  const blocked = (blocks ?? []) as unknown as { id: string; kind: string; starts_at: string; ends_at: string; reason: string; pools: { name: string } | null }[];
  return (
    <>
      <PageHeader
        title="Facilities"
        description="Prices, schedules, limits and photos for the six areas of the resort."
        actions={canEdit ? <Button asChild variant="outline"><Link href="/admin/pools/rates"><Tags /> Special prices, promos and dates</Link></Button> : null}
      />
      <ul className="mb-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {facilities.map((f) => {
          const price = priceLine(f, packages);
          return (
            <li key={f.id}>
              <Card className="h-full overflow-hidden">
                <div className="relative aspect-[2/1]"><ResortImage src={f.main_image_url} alt="" fill sizes="(min-width: 1280px) 33vw, 50vw" className="object-cover" /></div>
                <div className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-sans text-lg font-semibold text-forest">{f.name}</h2>
                    <span className="flex gap-1.5">
                      {!f.is_active ? <Badge tone="red">Closed</Badge> : <Badge tone="green">Open</Badge>}
                      {!f.is_published ? <Badge tone="amber">Hidden</Badge> : null}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-slate">{price ? `${price.amount} ${price.unit}. Up to ${f.capacity_max} guests.` : isBookable(f) ? "No price set, so guests can't book it online." : `${KIND_LABEL[f.kind]}, information only.`}</p>
                  {canEdit ? <Button asChild size="sm" className="mt-4"><Link href={`/admin/pools/${f.id}`}>Edit</Link></Button> : null}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {canBlock ? (
        <Card>
          <CardHeader title="Blocked dates and maintenance" description="Guests can't book these times." action={<MaintenanceDialog pools={facilities.map((p) => ({ id: p.id, name: p.name }))} defaultDate={resortToday()} />} />
          {blocked.length === 0 ? (
            <EmptyState icon={<Wrench />} title="Nothing is blocked" />
          ) : (
            <ul className="divide-y divide-line">
              {blocked.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                  <div>
                    <p className="font-medium text-forest">{m.pools?.name} <Badge>{m.kind === "blocked" ? "Blocked" : "Maintenance"}</Badge></p>
                    <p className="text-sm text-slate">{formatDateTime(m.starts_at)} to {formatDateTime(m.ends_at)}. {m.reason}</p>
                  </div>
                  <CancelMaintenanceButton id={m.id} />
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : null}
    </>
  );
}
