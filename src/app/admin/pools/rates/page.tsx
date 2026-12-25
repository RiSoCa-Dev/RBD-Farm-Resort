import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { CatalogEditor } from "@/components/admin/catalog-editor";
import { InlineAction } from "@/components/admin/inline-action";
import { PageHeader } from "@/components/admin/page-header";
import { HolidayForm } from "@/components/admin/pool-forms";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { requirePermission } from "@/lib/auth";
import { ACTIVE, DAYS, NAME, option, ruleFields } from "@/lib/catalog-fields";
import { resortToday } from "@/lib/dates";
import { isBookable } from "@/lib/facilities";
import { formatDate, formatTime, peso } from "@/lib/format";
import { RULE_TARGET, promoValue, ruleValue, when, type PricingRule } from "@/lib/pricing";
import { createClient } from "@/lib/supabase/server";
import { deleteHoliday } from "@/server/actions/pools";
import { getStaffCatalog } from "@/server/admin-data";
import type { Promotion } from "@/types";

export const metadata: Metadata = { title: "Special prices, promos and dates" };

interface SpecialDate {
  id: string;
  pool_id: string | null;
  special_date: string;
  is_closed: boolean;
  open_time: string | null;
  close_time: string | null;
  capacity: number | null;
  note: string;
}

export default async function RatesPage() {
  await requirePermission("pools.manage", "/admin/pools/rates");
  const supabase = await createClient();
  const [{ facilities }, { data: rules }, { data: promos }, { data: dates }, { data: holidays }] = await Promise.all([
    getStaffCatalog(),
    supabase.from("pricing_rules").select("*").order("priority", { ascending: false }),
    supabase.from("promotions").select("*").order("created_at", { ascending: false }),
    supabase.from("special_dates").select("*").gte("special_date", resortToday()).order("special_date"),
    supabase.from("holidays").select("holiday_date, name").order("holiday_date"),
  ]);
  const bookable = facilities.filter(isBookable);
  const nameOf = (id: string | null) => (id ? (facilities.find((f) => f.id === id)?.name ?? "Old facility") : "All facilities");
  const facilitySelect = { name: "pool_id", label: "Facility", type: "select" as const, options: [{ value: "", label: "All facilities" }, ...bookable.map(option)] };
  return (
    <>
      <Link href="/admin/pools" className="mb-3 inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-palm hover:underline"><ArrowLeft className="size-4" /> Facilities</Link>
      <PageHeader title="Special prices, promos and dates" description="Everything here applies to new bookings only." />
      <div className="grid gap-6 xl:grid-cols-2">
        <CatalogEditor
          title="Special prices"
          description="If two match the same day, the higher priority wins."
          empty="The normal price applies every day."
          table="pricing_rules"
          noun="a special price"
          fields={ruleFields(bookable, [], [])}
          rows={((rules ?? []) as PricingRule[]).filter((r) => !r.pool_id || facilities.some((f) => f.id === r.pool_id)).map((r) => ({ id: r.id, title: r.name, detail: `${nameOf(r.pool_id)}: ${RULE_TARGET[r.target].toLowerCase()}, ${when(r)}`, value: ruleValue(r), active: r.is_active, values: { ...r, amount: r.mode === "percent" ? Number(r.percent) : Number(r.price).toFixed(2) } }))}
        />
        <CatalogEditor
          title="Promotions"
          description="Without a code, the best one applies by itself and is shown on the home page."
          empty="No promotions yet."
          table="promotions"
          noun="a promotion"
          fields={[
            NAME,
            { name: "code", label: "Promo code (optional)", placeholder: "SUMMER26" },
            facilitySelect,
            { name: "kind", label: "Type", type: "select", options: [{ value: "percent", label: "Percent off" }, { value: "amount", label: "Pesos off" }] },
            { name: "value", label: "Discount", type: "money" },
            { name: "min_subtotal", label: "Minimum booking (₱)", type: "money", initial: "0" },
            { name: "start_date", label: "First visit date (optional)", type: "date" },
            { name: "end_date", label: "Last visit date (optional)", type: "date" },
            { name: "max_uses", label: "Limit on uses (optional)", type: "number" },
            DAYS,
            { name: "description", label: "Description", type: "textarea" },
            ACTIVE,
          ]}
          rows={((promos ?? []) as Promotion[]).map((p) => ({ id: p.id, title: p.name, detail: `${nameOf(p.pool_id)}, ${when(p)}${Number(p.min_subtotal) ? `, from ${peso(p.min_subtotal, { whole: true })}` : ""}`, value: promoValue(p), active: p.is_active, badges: p.code ? [p.code] : ["Automatic"], values: { ...p } }))}
        />
        <CatalogEditor
          title="Special dates"
          description="Close the resort for a day, or change hours and limits."
          empty="No special dates coming up."
          table="special_dates"
          noun="a special date"
          fields={[
            { name: "special_date", label: "Date", type: "date" },
            facilitySelect,
            { name: "open_time", label: "Opens (optional)", type: "time" },
            { name: "close_time", label: "Closes (optional)", type: "time" },
            { name: "capacity", label: "Guest limit (optional)", type: "number" },
            { name: "note", label: "Note shown to guests" },
            { name: "is_closed", label: "Closed all day", type: "check" },
          ]}
          rows={((dates ?? []) as SpecialDate[]).map((d) => ({
            id: d.id,
            title: formatDate(d.special_date, "long"),
            detail: [nameOf(d.pool_id), d.open_time && d.close_time ? `${formatTime(d.open_time)} to ${formatTime(d.close_time)}` : "", d.capacity ? `up to ${d.capacity} guests` : "", d.note].filter(Boolean).join(", "),
            active: true,
            badges: d.is_closed ? ["Closed"] : undefined,
            values: { ...d },
          }))}
        />
        <Card>
          <CardHeader title="Holidays" description="Used by special prices marked “only on holidays”." />
          <CardBody className="grid gap-4">
            <HolidayForm />
            <ul className="divide-y divide-line">
              {((holidays ?? []) as { holiday_date: string; name: string }[]).map((h) => (
                <li key={h.holiday_date} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                  <span><strong className="text-forest">{h.name}</strong> <span className="text-slate">{formatDate(h.holiday_date, "long")}</span></span>
                  <InlineAction action={deleteHoliday} fields={{ date: h.holiday_date }} size="icon" ariaLabel={`Remove ${h.name}`}><Trash2 /></InlineAction>
                </li>
              ))}
            </ul>
          </CardBody>
        </Card>
      </div>
    </>
  );
}
