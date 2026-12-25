"use client";
import { useEffect, useState } from "react";
import { Minus, Moon, Plus, Sun, Sunrise, Sunset } from "lucide-react";
import { draftMinutes, isWalkIn, usesPackage, type Draft } from "@/lib/draft";
import { addDays } from "@/lib/dates";
import { guestRange } from "@/lib/facilities";
import { formatClock, formatDate, formatDuration, formatTime, peso } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { DayOptions, FacilityAddon, Pool, PricePackage } from "@/types";

export interface FieldsProps {
  facility: Pool;
  packages: PricePackage[];
  addons: FacilityAddon[];
  draft: Draft;
  onChange: (patch: Partial<Draft>) => void;
  staff?: boolean;
  /** The booking being edited, so its own slot counts as free. */
  editing?: string;
}

export function Stepper({ label, hint, value, min = 0, max, onChange }: { label: string; hint?: string; value: number; min?: number; max: number; onChange: (v: number) => void }) {
  const set = (v: number) => {
    haptic();
    onChange(Math.max(min, Math.min(max, v)));
  };
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="font-medium text-forest">{label}</p>
        {hint ? <p className="text-sm text-slate">{hint}</p> : null}
      </div>
      <div className="flex items-center gap-1" role="group" aria-label={label}>
        <button type="button" onClick={() => set(value - 1)} disabled={value <= min} aria-label={`Fewer: ${label}`} className="grid size-11 place-items-center rounded-full border border-line bg-white text-forest transition hover:border-palm disabled:opacity-30">
          <Minus className="size-4" />
        </button>
        <output className="w-10 text-center text-lg font-semibold tabular-nums text-forest" aria-live="polite">{value}</output>
        <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label={`More: ${label}`} className="grid size-11 place-items-center rounded-full border border-line bg-white text-forest transition hover:border-palm disabled:opacity-30">
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}

const optionClass = (picked: boolean, disabled = false) =>
  cn(
    "w-full rounded-2xl border-2 bg-white p-4 text-left transition-colors",
    picked ? "border-forest bg-palm/5" : "border-line hover:border-palm/50",
    disabled && "cursor-not-allowed opacity-50 hover:border-line",
  );

function useDay(facilityId: string, date: string, minutes: number | null, staff: boolean, editing?: string) {
  const key = date ? `${facilityId}|${date}|${minutes ?? ""}|${staff ? 1 : ""}|${editing ?? ""}` : null;
  const [result, setResult] = useState<{ key: string; data: DayOptions | null; error: string | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    const [facility, day, mins, isStaff, bookingId] = key.split("|");
    const params = new URLSearchParams({ facility, date: day });
    if (mins) params.set("minutes", mins);
    if (isStaff) params.set("staff", "1");
    if (bookingId) params.set("editing", bookingId);
    fetch(`/api/day?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const json = (await res.json()) as DayOptions & { error?: string };
        setResult(res.ok ? { key, data: json, error: null } : { key, data: null, error: json.error ?? "We couldn't load the times." });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setResult({ key, data: null, error: "We couldn't load the times. Check your connection." });
      });
    return () => controller.abort();
  }, [key]);
  const current = result?.key === key ? result : null;
  return { day: current?.data ?? null, error: current?.error ?? null, loading: Boolean(key) && !current };
}

const slotTime = (at: string) => new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Manila" }).format(new Date(at));

const SESSION_ICON = [Sunrise, Sun, Sunset];

/** Step 3: session, package with start time, or number of nights. */
export function ScheduleFields({ facility, packages, draft, onChange, staff = false, editing }: FieldsProps) {
  const own = packages.filter((p) => p.pool_id === facility.id);
  const minutes = usesPackage(facility.kind, draft.way) ? draftMinutes(draft, own) : null;
  const { day, error, loading } = useDay(facility.id, facility.kind === "room" ? "" : draft.date, minutes, staff, editing);
  const wholeDay = minutes === 1440;
  const only = wholeDay && day?.slots?.length === 1 && day.slots[0].status === "available" ? slotTime(day.slots[0].start_at) : null;
  // A whole-day reservation has one possible time, so there is nothing to choose.
  useEffect(() => {
    if (only && draft.startTime !== only) onChange({ startTime: only });
  }, [only, draft.startTime, onChange]);
  const skeleton = (
    <div className="grid gap-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton h-18" />
      ))}
    </div>
  );

  if (facility.kind === "room") {
    return (
      <div className="rounded-[var(--radius-card)] border border-line bg-white px-5 py-3 shadow-soft">
        <Stepper label="Nights" hint={`Up to ${facility.max_nights}`} value={draft.nights} min={1} max={facility.max_nights} onChange={(nights) => onChange({ nights })} />
        <dl className="grid grid-cols-2 gap-4 border-t border-line py-4 text-sm">
          <div>
            <dt className="flex items-center gap-1.5 text-slate"><Sun className="size-4" />Check-in</dt>
            <dd className="mt-1 font-semibold text-forest">{formatDate(draft.date)}</dd>
            <dd className="text-slate">from {formatTime(facility.check_in_time)}</dd>
          </div>
          <div>
            <dt className="flex items-center gap-1.5 text-slate"><Moon className="size-4" />Check-out</dt>
            <dd className="mt-1 font-semibold text-forest">{formatDate(addDays(draft.date, draft.nights))}</dd>
            <dd className="text-slate">by {formatTime(facility.check_out_time)}</dd>
          </div>
        </dl>
      </div>
    );
  }

  if (isWalkIn(facility.kind, draft.way)) {
    return (
      <fieldset aria-busy={loading}>
        <legend className="sr-only">Swimming session</legend>
        {error ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">{error}</p> : null}
        {loading ? skeleton : null}
        {day && !day.sessions?.length ? <p className="rounded-2xl bg-mist p-5 text-slate">There are no sessions on this date. Please choose another day.</p> : null}
        {day?.sessions?.length && day.sessions.every((s) => s.status === "reserved") ? <p className="mb-3 rounded-2xl bg-mist p-5 text-slate">A group has reserved the whole pool on this date, so there is no walk-in entrance. Please choose another day.</p> : null}
        <div className="grid gap-3">
          {day?.sessions?.map((s, i) => {
            const open = s.status === "available" || s.status === "limited";
            const Icon = SESSION_ICON[Math.min(i, 2)];
            const picked = draft.periodId === s.period_id;
            return (
              <label key={s.period_id} className={cn("flex cursor-pointer items-center gap-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-aqua-700", optionClass(picked, !open))}>
                <input type="radio" name="session" className="sr-only" checked={picked} disabled={!open} onChange={() => { haptic(); onChange({ periodId: s.period_id }); }} />
                <Icon className={cn("size-6 shrink-0", picked ? "text-forest" : "text-bronze")} aria-hidden="true" />
                <span className="flex-1">
                  <span className="block font-semibold text-forest">{s.name}</span>
                  <span className="block text-sm text-slate">{formatClock(s.start_at)} to {formatClock(s.end_at)}</span>
                </span>
                <span className={cn("text-right text-sm font-medium", s.status === "limited" ? "text-warning" : open ? "text-success" : "text-slate")}>
                  {open ? (s.status === "limited" ? `${s.remaining} places left` : "Available") : s.status === "past" ? "Ended" : s.status === "full" ? "Full" : s.status === "reserved" ? "Reserved" : "Closed"}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }

  const slots = day?.slots ?? [];
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-3 font-medium text-forest">Package</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {own.map((p) => {
            const picked = draft.packageId === p.id;
            return (
              <label key={p.id} className={cn("cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-aqua-700", optionClass(picked))}>
                <input type="radio" name="package" className="sr-only" checked={picked} onChange={() => { haptic(); onChange({ packageId: p.id, startTime: "" }); }} />
                <span className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-forest">{p.name}</span>
                  <span className="font-semibold text-palm">{peso(p.price, { whole: true })}</span>
                </span>
                <span className="mt-1 block text-sm text-slate">{formatDuration(p.duration_minutes)}, {guestRange(facility, p).replace("Up to", "up to")}. {p.description}</span>
              </label>
            );
          })}
          {own.length === 0 ? <p className="text-slate">No packages are open right now. Please contact us.</p> : null}
        </div>
      </fieldset>
      {draft.packageId && !wholeDay && facility.max_extra_hours > 0 ? (
        <div className="rounded-2xl border border-line bg-white px-5 py-1">
          <Stepper label="Extra hours" hint={`${peso(facility.extra_hour_price, { whole: true })} per hour`} value={draft.extraHours} max={facility.max_extra_hours} onChange={(extraHours) => onChange({ extraHours, startTime: "" })} />
        </div>
      ) : null}
      {draft.packageId ? (
        <fieldset aria-busy={loading}>
          <legend className="mb-3 font-medium text-forest">{wholeDay ? "Your time" : "Start time"}</legend>
          {error ? <p role="alert" className="rounded-xl bg-danger-50 px-4 py-3 text-sm text-danger">{error}</p> : null}
          {loading ? <div className="grid grid-cols-3 gap-2 sm:grid-cols-4" aria-hidden="true">{Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton h-12" />)}</div> : null}
          {day && !slots.length ? <p className="rounded-2xl bg-mist p-5 text-slate">{day.note || "Nothing fits this length on this date. Try a shorter package or another day."}</p> : null}
          {wholeDay && slots.length && !only ? <p className="mb-3 rounded-2xl bg-mist p-5 text-slate">{slots[0].status === "booked" ? (facility.kind === "public_pool" ? "Guests have already booked this date, so the whole pool can't be reserved." : "This date is already reserved.") : "This date can't be reserved."} Please choose another day.</p> : null}
          <div className={cn("grid gap-2", !wholeDay && "grid-cols-3 sm:grid-cols-4")}>
            {slots.map((s) => {
              const time = slotTime(s.start_at);
              const open = s.status === "available";
              const picked = draft.startTime === time;
              return (
                <button
                  key={s.start_at}
                  type="button"
                  disabled={!open}
                  aria-pressed={picked}
                  aria-label={`${formatClock(s.start_at)} to ${formatClock(s.end_at)}${open ? "" : ", not available"}`}
                  onClick={() => { haptic(); onChange({ startTime: time }); }}
                  className={cn("h-12 rounded-xl border-2 bg-white text-sm font-semibold tabular-nums transition-colors", picked ? "border-forest bg-forest text-ivory" : "border-line text-forest hover:border-palm/50", !open && "border-transparent bg-mist text-slate/50 line-through hover:border-transparent")}
                >
                  {wholeDay ? `${formatClock(s.start_at)} to ${formatClock(s.end_at)}` : formatClock(s.start_at)}
                </button>
              );
            })}
          </div>
          {draft.startTime && slots.length && !wholeDay ? (
            <p className="mt-3 text-sm text-slate">
              {(() => {
                const s = slots.find((x) => slotTime(x.start_at) === draft.startTime);
                return s ? `Yours from ${formatClock(s.start_at)} to ${formatClock(s.end_at)}.` : null;
              })()}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </div>
  );
}

/** Party size and optional extras. */
export function PartyFields({ facility, packages, addons, draft, onChange }: FieldsProps) {
  const own = addons.filter((a) => a.pool_id === facility.id);
  const total = draft.adults + draft.children + draft.toddlers;
  const pack = usesPackage(facility.kind, draft.way) ? packages.find((p) => p.id === draft.packageId) : undefined;
  const limit = pack?.max_guests ?? facility.capacity_max;
  const left = Math.max(0, limit - total);
  const pool = isWalkIn(facility.kind, draft.way);
  const freeAge = facility.free_child_age;
  const simple = facility.kind === "event_area";
  return (
    <div className="space-y-4">
      <div className="divide-y divide-line rounded-2xl border border-line bg-white px-5 py-1">
        {simple ? (
          <div className="flex items-center justify-between gap-4 py-3">
            <label htmlFor="attendees" className="font-medium text-forest">
              Expected guests
              <span className="block text-sm font-normal text-slate">Up to {limit}</span>
            </label>
            <input
              id="attendees"
              type="number"
              inputMode="numeric"
              min={1}
              max={limit}
              value={draft.adults || ""}
              onChange={(e) => onChange({ adults: Math.min(limit, Math.max(0, Math.trunc(Number(e.target.value) || 0))) })}
              className="h-12 w-24 rounded-xl border border-line bg-white text-center text-lg font-semibold tabular-nums text-forest"
            />
          </div>
        ) : (
          <>
            <Stepper label="Adults" hint={pool ? `${peso(facility.base_price, { whole: true })} each` : undefined} value={draft.adults} min={1} max={draft.adults + left} onChange={(adults) => onChange({ adults })} />
            <Stepper label="Children" hint={pool ? `${peso(facility.child_price ?? facility.base_price, { whole: true })} each${freeAge ? `, ages ${freeAge + 1} and up` : ""}` : freeAge ? `Ages ${freeAge + 1} and up` : undefined} value={draft.children} max={draft.children + left} onChange={(children) => onChange({ children })} />
            {freeAge ? <Stepper label={`Ages ${freeAge} and below`} hint={pool ? "Free, with a paying adult" : undefined} value={draft.toddlers} max={draft.toddlers + left} onChange={(toddlers) => onChange({ toddlers })} /> : null}
          </>
        )}
      </div>
      {pool && facility.cottage_count > 0 ? (
        <div className="rounded-2xl border border-line bg-white px-5 py-1">
          <Stepper label="Cottages (optional)" hint={`${peso(facility.cottage_price, { whole: true })} each`} value={draft.cottages} max={facility.cottage_count} onChange={(cottages) => onChange({ cottages })} />
        </div>
      ) : null}
      {pack ? <p className="text-sm text-slate">{peso(pack.price, { whole: true })} for the whole group, {guestRange(facility, pack).replace("Up to", "up to")}.{facility.kind === "public_pool" ? " No entrance or cottage fees." : ""}</p> : null}
      {facility.kind === "room" && facility.included_guests && facility.extra_guest_price > 0 ? (
        <p className="text-sm text-slate">
          The rate is good for {facility.included_guests} guests. Each additional guest is {peso(facility.extra_guest_price, { whole: true })} per night, up to {facility.capacity_max} guests in total.
        </p>
      ) : null}
      {own.length ? (
        <fieldset>
          <legend className="mb-2 font-medium text-forest">Extras</legend>
          <div className="grid gap-2">
            {own.map((a) => {
              const on = draft.addonIds.includes(a.id);
              return (
                <label key={a.id} className={cn("flex cursor-pointer items-center gap-3", optionClass(on))}>
                  <input type="checkbox" className="size-5 accent-forest" checked={on} onChange={() => onChange({ addonIds: on ? draft.addonIds.filter((x) => x !== a.id) : [...draft.addonIds, a.id] })} />
                  <span className="flex-1">
                    <span className="block font-medium text-forest">{a.name}</span>
                    {a.description ? <span className="block text-sm text-slate">{a.description}</span> : null}
                  </span>
                  <span className="font-semibold text-palm">{peso(a.price, { whole: true })}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
      ) : null}
    </div>
  );
}
