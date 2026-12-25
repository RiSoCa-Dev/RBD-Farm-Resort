"use client";
import { useCallback, useState } from "react";
import { PartyFields, ScheduleFields } from "@/components/booking/reservation-fields";
import { SelectField, TextField } from "@/components/ui/fields";
import { useQuote } from "@/hooks/use-quote";
import { toSelection, type Draft, type Way } from "@/lib/draft";
import { isBookable } from "@/lib/facilities";
import { peso } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { BookingCatalog } from "@/server/public-data";
import type { Pool } from "@/types";

/** Facility, schedule, guests and extras with a live price. Posts `facilityId` and `selection`. */
export function ReservationEditor({ catalog, today, facilityId, initial, editing, onFacilityChange }: { catalog: BookingCatalog; today: string; facilityId?: string; initial: Draft; editing?: string; onFacilityChange?: (f: Pool | undefined) => void }) {
  const facilities = catalog.facilities.filter((f) => isBookable(f) && f.is_active);
  const [id, setId] = useState(facilities.some((f) => f.id === facilityId) ? facilityId! : (facilities[0]?.id ?? ""));
  const [choices, setDraft] = useState<Draft>(initial);
  const facility = facilities.find((f) => f.id === id);
  const packages = catalog.packages.filter((p) => p.is_active || p.id === initial.packageId);
  const own = packages.filter((p) => p.pool_id === id);
  // With a single package there is nothing to choose, so it is already picked.
  const draft = !choices.packageId && own.length === 1 ? { ...choices, packageId: own[0].id } : choices;
  const addons = catalog.addons.filter((a) => a.is_active || initial.addonIds.includes(a.id));
  const selection = facility ? toSelection(facility, draft) : null;
  const { quote, error, loading } = useQuote(facility?.id, selection, true, editing);
  const onChange = useCallback((patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch })), []);
  if (!facility) return <p className="text-sm text-slate">No facility is open for booking.</p>;
  const fields = { facility, packages, addons, draft, staff: true, editing, onChange };
  return (
    <div className="space-y-5">
      <input type="hidden" name="facilityId" value={id} />
      <input type="hidden" name="selection" value={selection ? JSON.stringify(selection) : ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          name="_facility"
          label="Facility"
          value={id}
          onChange={(e) => {
            setId(e.target.value);
            setDraft((d) => ({ ...d, periodId: "", packageId: "", startTime: "", extraHours: 0, addonIds: [], cottages: 0 }));
            onFacilityChange?.(facilities.find((f) => f.id === e.target.value));
          }}
        >
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>{f.name}</option>
          ))}
        </SelectField>
        <TextField name="_date" label={facility.kind === "room" ? "Check-in date" : "Date"} type="date" min={today} value={draft.date} onChange={(e) => fields.onChange({ date: e.target.value, periodId: "", startTime: "" })} />
      </div>
      {facility.kind === "public_pool" ? (
        <SelectField name="_way" label="Booking type" value={draft.way} onChange={(e) => onChange({ way: e.target.value as Way, periodId: "", packageId: "", startTime: "", cottages: 0 })}>
          <option value="walk_in">Walk-in guests (entrance per person)</option>
          <option value="exclusive">Whole pool (exclusive reservation)</option>
        </SelectField>
      ) : null}
      {draft.date ? <ScheduleFields {...fields} /> : null}
      <PartyFields {...fields} />
      <TextField name="_promo" label="Promo code (optional)" value={draft.promoCode} autoCapitalize="characters" autoComplete="off" onChange={(e) => fields.onChange({ promoCode: e.target.value.trim().toUpperCase() })} />
      <div className={cn("rounded-2xl border border-line bg-white p-4 text-sm transition-opacity", loading && "opacity-60")} aria-live="polite">
        {error ? <p className="mb-2 font-medium text-danger">{error}</p> : null}
        {quote ? (
          <dl className="space-y-1.5">
            {quote.items.map((it, i) => (
              <div key={i} className="flex justify-between gap-3">
                <dt className="text-slate">{it.description}{it.quantity > 1 ? ` × ${it.quantity}` : ""}</dt>
                <dd className="tabular-nums text-forest">{peso(it.amount)}</dd>
              </div>
            ))}
            {quote.discount > 0 ? <div className="flex justify-between gap-3"><dt className="text-slate">Discount</dt><dd className="tabular-nums text-forest">-{peso(quote.discount)}</dd></div> : null}
            <div className="flex justify-between gap-3 border-t border-line pt-2 text-base font-semibold text-forest"><dt>Total</dt><dd className="tabular-nums">{peso(quote.total)}</dd></div>
          </dl>
        ) : error ? null : (
          <p className="text-slate">Choose a schedule to see the price.</p>
        )}
      </div>
    </div>
  );
}
