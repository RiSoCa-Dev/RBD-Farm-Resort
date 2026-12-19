import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Archive, ArchiveRestore, Eye, EyeOff, Plus, Tags, Wrench } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAllPools } from "@/server/admin-data";
import { setPoolArchived } from "@/server/actions/pools";
import { resortToday } from "@/lib/dates";
import { PageHeader } from "@/components/admin/page-header";
import { FacilityDialog, type FacilityValue } from "@/components/admin/pool-forms";
import { MaintenanceDialog, CancelMaintenanceButton } from "@/components/admin/maintenance-dialog";
import { InlineAction } from "@/components/admin/inline-action";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDateTime, peso } from "@/lib/format";

export const metadata: Metadata = { title: "Pools & Facilities" };

export default async function PoolsPage() {
  const user = await requireStaff("/admin/pools");
  const canPools = user.permissions.has("pools.manage");
  const canMaint = user.permissions.has("maintenance.manage");
  if (!canPools && !canMaint) redirect("/admin/forbidden");
  const supabase = await createClient();
  const [pools, { data: facilityData }, { data: maintData }] = await Promise.all([
    getAllPools(),
    supabase.from("facilities").select("id, name, kind, description, capacity, quantity, is_free, price, is_active").order("sort_order").order("name"),
    supabase
      .from("maintenance_schedules")
      .select("id, kind, starts_at, ends_at, reason, pools(name)")
      .eq("status", "scheduled")
      .gte("ends_at", new Date().toISOString())
      .order("starts_at")
      .limit(50),
  ]);
  const facilities = (facilityData ?? []) as FacilityValue[];
  const maintenance = (maintData ?? []) as unknown as { id: string; kind: string; starts_at: string; ends_at: string; reason: string; pools: { name: string } | null }[];
  const activePools = pools.filter((p) => !p.is_archived);
  const archived = pools.filter((p) => p.is_archived);

  return (
    <>
      <PageHeader
        title="Pools & Facilities"
        description="Pool listings, prices, photos, booking periods and maintenance blocks."
        actions={
          canPools ? (
            <>
              <Button asChild variant="outline"><Link href="/admin/pools/rates"><Tags /> Periods, pricing & holidays</Link></Button>
              <Button asChild variant="book"><Link href="/admin/pools/new"><Plus /> Add pool</Link></Button>
            </>
          ) : null
        }
      />
      {activePools.some((p) => !p.is_published) ? (
        <div className="mb-6 rounded-2xl border border-sun/60 bg-sun-100/60 p-4 text-sm text-navy">
          <strong>Draft pools are hidden from the website.</strong> Confirm the price, capacity and photos of each pool, then tick <em>Published on website</em>.
        </div>
      ) : null}
      <div className="mb-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {activePools.map((p) => (
          <Card key={p.id} className="overflow-hidden">
            <div className="relative aspect-[16/9] bg-pale">
              <ResortImage src={p.main_image_url} alt={p.name} fill sizes="(min-width: 1280px) 33vw, 50vw" className="object-cover" />
              <div className="absolute left-3 top-3 flex gap-1.5">
                {p.is_published ? <Badge tone="green"><Eye className="size-3" /> Published</Badge> : <Badge tone="amber"><EyeOff className="size-3" /> Draft</Badge>}
                {!p.is_active ? <Badge tone="red">Not bookable</Badge> : null}
              </div>
            </div>
            <CardBody className="grid gap-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-sans text-lg font-semibold text-navy">{p.name}</h3>
                <p className="font-semibold text-royal">{peso(p.base_price, { whole: true })}</p>
              </div>
              <p className="text-sm text-slate">{p.capacity_min}–{p.capacity_max} guests{p.depth_label ? ` · ${p.depth_label}` : ""}</p>
              {canPools ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="primary"><Link href={`/admin/pools/${p.id}`}>Edit pool</Link></Button>
                  <InlineAction
                    action={setPoolArchived}
                    fields={{ id: p.id, archived: "true" }}
                    variant="ghost"
                    confirm={{ title: `Archive ${p.name}?`, description: "It will be hidden and no longer bookable. Existing bookings and reports are kept.", confirmLabel: "Archive pool" }}
                  >
                    <Archive /> Archive
                  </InlineAction>
                </div>
              ) : null}
            </CardBody>
          </Card>
        ))}
        {activePools.length === 0 ? <Card className="md:col-span-2 xl:col-span-3"><EmptyState title="No pools yet" description="Add your first pool to start taking bookings." /></Card> : null}
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        {canMaint ? (
          <Card>
            <CardHeader
              title="Maintenance & blocked dates"
              description="Blocked times can't be booked online."
              action={<MaintenanceDialog pools={activePools.map((p) => ({ id: p.id, name: p.name }))} defaultDate={resortToday()} />}
            />
            {maintenance.length === 0 ? (
              <EmptyState icon={<Wrench />} title="No upcoming maintenance" />
            ) : (
              <Table>
                <thead><tr><Th>Pool</Th><Th>When</Th><Th>Reason</Th><Th /></tr></thead>
                <tbody>
                  {maintenance.map((m) => (
                    <Tr key={m.id}>
                      <Td className="font-medium">{m.pools?.name}<span className="block text-xs text-slate">{m.kind === "blocked" ? "Blocked" : "Maintenance"}</span></Td>
                      <Td className="text-xs">{formatDateTime(m.starts_at)}<span className="block text-slate">to {formatDateTime(m.ends_at)}</span></Td>
                      <Td className="text-xs">{m.reason}</Td>
                      <Td className="text-right"><CancelMaintenanceButton id={m.id} /></Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        ) : null}
        {canPools ? (
          <Card>
            <CardHeader title="Facilities" description="Cottages, tables and other shared facilities." action={<FacilityDialog />} />
            {facilities.length === 0 ? (
              <EmptyState title="No facilities listed" />
            ) : (
              <Table>
                <thead><tr><Th>Facility</Th><Th>Qty</Th><Th>Price</Th><Th /></tr></thead>
                <tbody>
                  {facilities.map((f) => (
                    <Tr key={f.id} className={f.is_active ? undefined : "opacity-60"}>
                      <Td className="font-medium">{f.name}<span className="block text-xs text-slate">{f.kind}{f.capacity ? ` · up to ${f.capacity}` : ""}</span></Td>
                      <Td className="tabular-nums">{f.quantity}</Td>
                      <Td className="text-xs">{f.is_free ? <Badge tone="green">Free</Badge> : peso(f.price ?? 0)}</Td>
                      <Td className="text-right"><FacilityDialog facility={f} /></Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        ) : null}
      </div>

      {canPools && archived.length ? (
        <Card className="mt-6">
          <CardHeader title="Archived pools" />
          <CardBody className="grid gap-2">
            {archived.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-sm">
                <span className="text-slate">{p.name}</span>
                <InlineAction action={setPoolArchived} fields={{ id: p.id, archived: "false" }}><ArchiveRestore /> Restore</InlineAction>
              </div>
            ))}
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
