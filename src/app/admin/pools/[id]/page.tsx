import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink, Star, Trash2 } from "lucide-react";
import { z } from "zod";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { InlineAction } from "@/components/admin/inline-action";
import { PageHeader } from "@/components/admin/page-header";
import { FacilityForm, HoursForm, PoolImageUpload, type HoursRow } from "@/components/admin/pool-forms";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth";
import { ACTIVE, NAME, ORDER, ruleFields } from "@/lib/catalog-fields";
import { facilityHref, guestRange, isBookable } from "@/lib/facilities";
import { formatDate, formatDuration, formatTime, peso } from "@/lib/format";
import { RULE_TARGET, ruleValue, when, type PricingRule } from "@/lib/pricing";
import { getPublicSettings } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { removePoolImage, setCoverImage } from "@/server/actions/pools";
import { getStaffCatalog } from "@/server/admin-data";
import type { Amenity, PoolImage } from "@/types";

export const metadata: Metadata = { title: "Edit facility" };

interface SpecialDate {
  id: string;
  special_date: string;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
  capacity: number | null;
  note: string;
}

export default async function EditFacilityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requirePermission("pools.manage", `/admin/pools/${id}`);
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const [catalog, settings, { data: amenities }, { data: selected }, { data: images }, { data: ruleData }, { data: hours }, { data: special }] = await Promise.all([
    getStaffCatalog(),
    getPublicSettings(),
    supabase.from("amenities").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("pool_amenities").select("amenity_id").eq("pool_id", id),
    supabase.from("pool_images").select("*").eq("pool_id", id).order("sort_order").order("created_at"),
    supabase.from("pricing_rules").select("*").eq("pool_id", id).order("priority", { ascending: false }),
    supabase.from("operating_hours").select("day_of_week, is_open, open_time, close_time").eq("pool_id", id),
    supabase.from("special_dates").select("*").eq("pool_id", id).order("special_date"),
  ]);
  const f = catalog.facilities.find((x) => x.id === id);
  if (!f) notFound();
  const packages = catalog.packages.filter((p) => p.pool_id === id);
  const sessions = catalog.sessions.filter((p) => p.pool_id === id);
  const addons = catalog.addons.filter((p) => p.pool_id === id);
  const rules = (ruleData ?? []) as PricingRule[];
  const timed = f.kind === "private_pool" || f.kind === "event_area";
  const href = facilityHref(f);
  const fixed = { pool_id: id };

  return (
    <>
      <Link href="/admin/pools" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-palm hover:underline"><ArrowLeft className="size-4" /> Facilities</Link>
      <PageHeader title={f.name} description={f.is_published ? "Shown on the website." : "Hidden from the website."} actions={f.is_published && href ? <Button asChild variant="outline"><a href={href} target="_blank" rel="noopener noreferrer"><ExternalLink /> View on site</a></Button> : null} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr]">
        <div className="grid min-w-0 grid-cols-1 content-start gap-6">
          <Card>
            <CardHeader title="Details" />
            <CardBody><FacilityForm pool={f} amenities={(amenities ?? []) as Amenity[]} selectedAmenities={(selected ?? []).map((s) => s.amenity_id as string)} depositPercent={settings.depositPercent} /></CardBody>
          </Card>
          <Card>
            <CardHeader title="Photos" description="Shown on the facility page, after the main photo." />
            <CardBody className="grid gap-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {((images ?? []) as PoolImage[]).map((img) => (
                  <figure key={img.id} className="relative overflow-hidden rounded-xl border border-line">
                    <div className="relative aspect-[4/3]"><ResortImage src={img.image_url} alt={img.caption || f.name} fill sizes="240px" className="object-cover" /></div>
                    {img.caption ? <figcaption className="truncate px-2 py-1 text-xs text-slate">{img.caption}</figcaption> : null}
                    <div className="absolute right-1 top-1 flex gap-1">
                      <InlineAction action={setCoverImage} fields={{ id: img.id }} variant="outline" size="icon" ariaLabel="Use as main photo"><Star /></InlineAction>
                      <InlineAction action={removePoolImage} fields={{ id: img.id }} variant="danger" size="icon" ariaLabel="Remove photo" confirm={{ title: "Remove this photo?", description: "It is deleted from this facility.", confirmLabel: "Remove" }}><Trash2 /></InlineAction>
                    </div>
                  </figure>
                ))}
              </div>
              <PoolImageUpload poolId={id} />
            </CardBody>
          </Card>
        </div>
        {isBookable(f) ? (
          <div className="grid min-w-0 grid-cols-1 content-start gap-6">
            {timed || f.kind === "public_pool" ? (
              <CatalogEditor
                title={f.kind === "event_area" ? "Packages" : "Exclusive reservation"}
                description={f.kind === "public_pool" ? "Price for the whole pool. Entrance and cottage fees are never added." : "Length and price of each booking."}
                empty="Add a package so guests can book."
                table="price_packages"
                noun="a package"
                fixed={fixed}
                fields={[NAME, { name: "price", label: "Price (₱)", type: "money" }, { name: "hours", label: "Hours", type: "number", initial: "24", hint: "24 means the whole opening day." }, { name: "min_guests", label: "Good for, from (guests)", type: "number", hint: "Optional." }, { name: "max_guests", label: "Most guests", type: "number", hint: `Blank uses ${f.capacity_max}.` }, ORDER, { name: "description", label: "Description", type: "textarea" }, ACTIVE]}
                rows={packages.map((p) => ({ id: p.id, title: p.name, detail: `${formatDuration(p.duration_minutes)}, ${guestRange(f, p).replace("Up to", "up to")}. ${p.description}`, value: peso(p.price, { whole: true }), active: p.is_active, values: { ...p, hours: p.duration_minutes / 60 } }))}
              />
            ) : null}
            {f.kind === "public_pool" ? (
              <CatalogEditor
                title="Walk-in sessions"
                description="Walk-in guests pay the entrance for one of these. Closed when the whole pool is reserved."
                empty="Add a session so guests can book."
                table="booking_periods"
                noun="a session"
                fixed={fixed}
                fields={[{ ...NAME, wide: true }, { name: "start_time", label: "Starts", type: "time" }, { name: "end_time", label: "Ends", type: "time" }, { name: "capacity", label: "Guest limit (optional)", type: "number", hint: `Blank uses ${f.capacity_max}.` }, ORDER, ACTIVE]}
                rows={sessions.map((s) => ({ id: s.id, title: s.name, detail: `${formatTime(s.start_time)} to ${formatTime(s.end_time)}, up to ${s.capacity ?? f.capacity_max} guests`, active: s.is_active, values: { ...s } }))}
              />
            ) : null}
            <CatalogEditor
              title="Optional extras"
              empty="No extras. Add one if you rent out tables, sound systems and so on."
              table="facility_addons"
              noun="an extra"
              fixed={fixed}
              fields={[NAME, { name: "price", label: "Price (₱)", type: "money" }, { name: "description", label: "Description", type: "textarea" }, ORDER, ACTIVE]}
              rows={addons.map((a) => ({ id: a.id, title: a.name, detail: a.description, value: peso(a.price, { whole: true }), active: a.is_active, values: { ...a } }))}
            />
            <CatalogEditor
              title="Special prices"
              description="Weekend, holiday or seasonal changes."
              empty="The normal price applies every day."
              table="pricing_rules"
              noun="a special price"
              fixed={fixed}
              fields={ruleFields(null, packages, sessions)}
              rows={rules.map((r) => ({ id: r.id, title: r.name, detail: `${RULE_TARGET[r.target]}, ${when(r)}`, value: ruleValue(r), active: r.is_active, values: { ...r, amount: r.mode === "percent" ? Number(r.percent) : Number(r.price).toFixed(2) } }))}
            />
            {f.kind !== "room" ? (
              <Card>
                <CardHeader title="Opening hours" />
                <CardBody><HoursForm poolId={id} hours={(hours ?? []) as HoursRow[]} /></CardBody>
              </Card>
            ) : null}
            <CatalogEditor
              title="Special dates"
              description="Close for a day, or use different hours or limits."
              empty="No special dates for this facility."
              table="special_dates"
              noun="a special date"
              fixed={fixed}
              fields={SPECIAL_DATE_FIELDS}
              rows={((special ?? []) as SpecialDate[]).map((d) => ({ id: d.id, title: formatDate(d.special_date, "long"), detail: specialDetail(d), active: true, badges: d.is_closed ? ["Closed"] : undefined, values: { ...d } }))}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}

const SPECIAL_DATE_FIELDS = [
  { name: "special_date", label: "Date", type: "date" as const },
  { name: "is_closed", label: "Closed all day", type: "check" as const },
  { name: "open_time", label: "Opens (optional)", type: "time" as const },
  { name: "close_time", label: "Closes (optional)", type: "time" as const },
  { name: "capacity", label: "Guest limit (optional)", type: "number" as const },
  { name: "note", label: "Note shown to guests" },
];

const specialDetail = (d: SpecialDate) =>
  [d.open_time && d.close_time ? `${formatTime(d.open_time)} to ${formatTime(d.close_time)}` : "", d.capacity ? `up to ${d.capacity} guests` : "", d.note].filter(Boolean).join(", ") || "Normal hours";
