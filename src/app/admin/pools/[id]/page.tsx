import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Trash2 } from "lucide-react";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAllPeriods } from "@/server/admin-data";
import { deletePricingRule, removePoolImage } from "@/server/actions/pools";
import { PageHeader } from "@/components/admin/page-header";
import { PoolForm, PoolImageUpload, PricingRuleDialog, type RuleValue } from "@/components/admin/pool-forms";
import { InlineAction } from "@/components/admin/inline-action";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { peso } from "@/lib/format";
import { describeRule } from "@/lib/pricing";
import type { Amenity, Pool, PoolImage } from "@/types";

export const metadata: Metadata = { title: "Edit pool" };

export default async function EditPoolPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { created } = await searchParams;
  await requirePermission("pools.manage", `/admin/pools/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: pool }, { data: amenityData }, { data: selected }, { data: images }, { data: rules }, periods] = await Promise.all([
    supabase.from("pools").select("*").eq("id", id).maybeSingle(),
    supabase.from("amenities").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("pool_amenities").select("amenity_id").eq("pool_id", id),
    supabase.from("pool_images").select("*").eq("pool_id", id).order("sort_order").order("created_at"),
    supabase.from("pricing_rules").select("*").eq("pool_id", id).order("priority", { ascending: false }),
    getAllPeriods(),
  ]);
  if (!pool) notFound();
  const p = pool as Pool;
  const periodName = new Map(periods.map((x) => [x.id, x.name]));

  return (
    <>
      <Link href="/admin/pools" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-royal hover:underline"><ArrowLeft className="size-4" /> Pools</Link>
      <PageHeader
        title={p.name}
        description={created ? "Pool created as a draft. Add photos and pricing, then publish it." : p.is_published ? "Published on the website." : "Draft — not visible on the website yet."}
        actions={p.is_published ? <Button asChild variant="outline"><a href={`/pools/${p.slug}`} target="_blank" rel="noopener noreferrer"><ExternalLink /> View on site</a></Button> : null}
      />
      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card>
          <CardHeader title="Pool details" />
          <CardBody>
            <PoolForm pool={p} amenities={(amenityData ?? []) as Amenity[]} selectedAmenities={(selected ?? []).map((s) => s.amenity_id as string)} />
          </CardBody>
        </Card>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader title="Photo gallery" description="Shown on the pool's page." />
            <CardBody className="grid gap-4">
              {(images ?? []).length ? (
                <div className="grid grid-cols-2 gap-3">
                  {((images ?? []) as PoolImage[]).map((img) => (
                    <figure key={img.id} className="group relative overflow-hidden rounded-xl border border-line">
                      <div className="relative aspect-[4/3]"><ResortImage src={img.image_url} alt={img.caption || p.name} fill sizes="200px" className="object-cover" /></div>
                      {img.caption ? <figcaption className="truncate px-2 py-1 text-xs text-slate">{img.caption}</figcaption> : null}
                      <div className="absolute right-1 top-1">
                        <InlineAction
                          action={removePoolImage}
                          fields={{ id: img.id }}
                          variant="danger"
                          size="icon"
                          ariaLabel="Remove photo"
                          confirm={{ title: "Remove this photo?", description: "It will be deleted from the pool's gallery.", confirmLabel: "Remove" }}
                        >
                          <Trash2 />
                        </InlineAction>
                      </div>
                    </figure>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate">No extra photos yet.</p>
              )}
              <PoolImageUpload poolId={p.id} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Pricing rules" description={`Base price ${peso(p.base_price)}. Rules override it on matching dates.`} action={<PricingRuleDialog pools={[]} periods={periods} fixedPoolId={p.id} />} />
            {(rules ?? []).length === 0 ? (
              <EmptyState title="No special pricing" description="The base price applies to every date." />
            ) : (
              <Table className="min-w-0">
                <thead><tr><Th>Rule</Th><Th className="text-right">Price</Th><Th /></tr></thead>
                <tbody>
                  {((rules ?? []) as (RuleValue & { is_active: boolean })[]).map((r) => (
                    <Tr key={r.id}>
                      <Td>
                        <p className="font-medium">{r.name}</p>
                        <p className="text-xs text-slate">{describeRule(r, periodName)}</p>
                      </Td>
                      <Td className="text-right font-semibold tabular-nums">{peso(r.price)}</Td>
                      <Td className="whitespace-nowrap text-right">
                        <PricingRuleDialog pools={[]} periods={periods} fixedPoolId={p.id} rule={r} />
                        <InlineAction action={deletePricingRule} fields={{ id: r.id }} ariaLabel="Delete rule" confirm={{ title: "Delete this rule?", description: "Existing bookings keep the price they were quoted.", confirmLabel: "Delete" }}>
                          <Trash2 />
                        </InlineAction>
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
