import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Trash2 } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getAllPeriods, getAllPools } from "@/server/admin-data";
import { deleteHoliday, deletePricingRule } from "@/server/actions/pools";
import { PageHeader } from "@/components/admin/page-header";
import { HolidayForm, PeriodDialog, PricingRuleDialog, type RuleValue } from "@/components/admin/pool-forms";
import { InlineAction } from "@/components/admin/inline-action";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/card";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDate, formatTime, peso } from "@/lib/format";
import { describeRule } from "@/lib/pricing";
import { getPublicSettings } from "@/lib/settings";
import { resortToday } from "@/lib/dates";

export const metadata: Metadata = { title: "Periods, pricing & holidays" };

export default async function RatesPage() {
  await requirePermission("pools.manage", "/admin/pools/rates");
  const supabase = await createClient();
  const [periods, pools, settings, { data: ruleData }, { data: holidayData }] = await Promise.all([
    getAllPeriods(),
    getAllPools(),
    getPublicSettings(),
    supabase.from("pricing_rules").select("*").order("priority", { ascending: false }),
    supabase.from("holidays").select("holiday_date, name").gte("holiday_date", resortToday()).order("holiday_date"),
  ]);
  const rules = (ruleData ?? []) as RuleValue[];
  const periodName = new Map(periods.map((p) => [p.id, p.name]));
  const poolName = new Map(pools.map((p) => [p.id, p.name]));

  return (
    <>
      <Link href="/admin/pools" className="mb-3 inline-flex items-center gap-1 text-sm font-semibold text-royal hover:underline"><ArrowLeft className="size-4" /> Pools</Link>
      <PageHeader
        title="Periods, pricing & holidays"
        description={
          <>
            Booking mode is <strong>{settings.bookingMode.replace("_", " ")}</strong> (change it in <Link className="text-royal underline" href="/admin/settings">Settings</Link>). Price changes only affect new bookings.
          </>
        }
      />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Booking periods" description="The times customers can reserve." action={<PeriodDialog />} />
          <Table className="min-w-0">
            <thead><tr><Th>Period</Th><Th>Time</Th><Th>Status</Th><Th /></tr></thead>
            <tbody>
              {periods.map((p) => (
                <Tr key={p.id}>
                  <Td className="font-medium">{p.name}<span className="block text-xs text-slate">{p.kind === "whole_day" ? "Whole day" : "Time slot"}</span></Td>
                  <Td className="text-xs">{formatTime(p.start_time)} – {formatTime(p.end_time)}</Td>
                  <Td>{p.is_active ? <Badge tone="green">Active</Badge> : <Badge>Off</Badge>}</Td>
                  <Td className="text-right"><PeriodDialog period={p} /></Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="Holidays" description="Used by holiday pricing rules." />
          <CardBody className="grid gap-4">
            <HolidayForm />
            {(holidayData ?? []).length === 0 ? (
              <p className="text-sm text-slate">No upcoming holidays added.</p>
            ) : (
              <ul className="grid gap-2">
                {(holidayData ?? []).map((h) => (
                  <li key={h.holiday_date as string} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm">
                    <span><strong className="text-navy">{formatDate(h.holiday_date as string, "long")}</strong> · {h.name as string}</span>
                    <InlineAction action={deleteHoliday} fields={{ date: h.holiday_date as string }} ariaLabel="Remove holiday"><Trash2 /></InlineAction>
                  </li>
                ))}
              </ul>
            )}
          </CardBody>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader
            title="Pricing rules"
            description="Weekend, holiday, seasonal or period-specific prices. Highest priority wins; otherwise the pool's base price is used."
            action={<PricingRuleDialog pools={pools.map((p) => ({ id: p.id, name: p.name }))} periods={periods} />}
          />
          {rules.length === 0 ? (
            <EmptyState title="No pricing rules" description="Every booking uses the pool's base price." />
          ) : (
            <Table>
              <thead><tr><Th>Rule</Th><Th>Pool</Th><Th>Applies</Th><Th className="text-right">Price</Th><Th /></tr></thead>
              <tbody>
                {rules.map((r) => (
                  <Tr key={r.id}>
                    <Td className="font-medium">{r.name}</Td>
                    <Td className="text-xs">{r.pool_id ? poolName.get(r.pool_id) : "All pools"}</Td>
                    <Td className="text-xs text-slate">{describeRule(r, periodName)}</Td>
                    <Td className="text-right font-semibold tabular-nums">{peso(r.price)}</Td>
                    <Td className="whitespace-nowrap text-right">
                      <PricingRuleDialog pools={pools.map((p) => ({ id: p.id, name: p.name }))} periods={periods} rule={r} />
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
    </>
  );
}
