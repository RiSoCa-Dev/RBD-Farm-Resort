"use client";
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { addDays, addMonths, endOfMonth, monthGrid, resortToday, startOfMonth } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import type { CalendarDay, DayStatus } from "@/types";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

const STYLES: Record<DayStatus | "none", string> = {
  available: "bg-white text-forest hover:border-palm",
  limited: "bg-champagne-100 text-forest hover:border-gold",
  full: "text-slate/55 line-through decoration-slate/40",
  closed: "text-slate/45",
  past: "text-slate/35",
  none: "text-slate/35",
};
const WORDS: Record<DayStatus | "none", string> = { available: "available", limited: "limited availability", full: "fully booked", closed: "closed", past: "not available", none: "loading" };

/**
 * One facility's booking calendar. Statuses come from the database and contain
 * no private booking details.
 */
export function AvailabilityCalendar({
  facilityId,
  exclusive = false,
  value,
  onChange,
  nights,
  lastDay,
}: {
  facilityId: string;
  /** For the public pool: days when the whole pool can still be reserved. */
  exclusive?: boolean;
  value?: string;
  onChange: (date: string) => void;
  /** For the room: also shade the nights after the check-in date. */
  nights?: number;
  /** Latest date that can be booked online. */
  lastDay?: string;
}) {
  const today = resortToday();
  const [month, setMonth] = useState(startOfMonth(value || today));
  const [attempt, setAttempt] = useState(0);
  const key = `${facilityId}|${month}|${exclusive ? "exclusive" : ""}|${attempt}`;
  const [result, setResult] = useState<{ key: string; days: CalendarDay[]; error: boolean } | null>(null);
  const loading = result?.key !== key;

  useEffect(() => {
    const controller = new AbortController();
    const [facility, from, way] = key.split("|");
    fetch(`/api/availability?${new URLSearchParams({ facility, from, to: endOfMonth(from), ...(way ? { way } : {}) })}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("failed");
        setResult({ key, days: ((await res.json()) as { days: CalendarDay[] }).days, error: false });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setResult({ key, days: [], error: true });
      });
    return () => controller.abort();
  }, [key]);

  const byDay = useMemo(() => new Map((loading ? [] : (result?.days ?? [])).map((d) => [d.day, d])), [loading, result]);
  const stayEnd = value && nights ? addDays(value, nights) : null;
  const monthName = new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`));

  return (
    <div className="rounded-[var(--radius-card)] border border-line bg-white p-3 shadow-soft sm:p-5">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" onClick={() => setMonth(addMonths(month, -1))} disabled={month <= startOfMonth(today)} className="grid size-11 place-items-center rounded-full text-forest hover:bg-ivory disabled:opacity-25" aria-label="Previous month">
          <ChevronLeft className="size-5" />
        </button>
        <p className="font-display text-xl text-forest" aria-live="polite">{monthName}</p>
        <button type="button" onClick={() => setMonth(addMonths(month, 1))} disabled={Boolean(lastDay && addMonths(month, 1) > lastDay)} className="grid size-11 place-items-center rounded-full text-forest hover:bg-ivory disabled:opacity-25" aria-label="Next month">
          <ChevronRight className="size-5" />
        </button>
      </div>
      {!loading && result?.error ? (
        <div role="alert" className="mb-3 flex items-center justify-between gap-3 rounded-xl bg-danger-50 px-3 py-2 text-sm text-danger">
          We couldn&apos;t load the calendar.
          <button type="button" className="min-h-9 font-semibold underline" onClick={() => setAttempt((a) => a + 1)}>Try again</button>
        </div>
      ) : null}
      <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-slate" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <div key={d} className="py-1.5">{d}</div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label={`Dates in ${monthName}`} aria-busy={loading}>
        {monthGrid(month).map(({ date, inMonth }) => {
          if (!inMonth) return <span key={date} />;
          const info = byDay.get(date);
          const status: DayStatus | "none" = info?.status ?? "none";
          const open = status === "available" || status === "limited";
          const picked = value === date;
          const inStay = Boolean(value && stayEnd && date > value && date < stayEnd);
          return (
            <button
              key={date}
              type="button"
              disabled={!open}
              aria-pressed={picked}
              aria-label={`${formatDate(date, "long")}, ${WORDS[status]}${info?.remaining && status === "limited" ? `, ${info.remaining} places left` : ""}`}
              onClick={() => {
                haptic();
                onChange(date);
              }}
              className={cn(
                "relative grid aspect-square min-h-10 place-items-center rounded-xl border border-transparent text-[15px] font-medium tabular-nums transition-colors duration-150 disabled:cursor-default",
                loading ? "animate-pulse bg-mist text-slate/40" : STYLES[status],
                date === today && "font-bold underline decoration-aqua decoration-2 underline-offset-4",
                inStay && "!bg-palm/12",
                picked && "!border-forest !bg-forest !text-ivory",
              )}
            >
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3 text-xs text-slate">
        <li className="flex items-center gap-1.5"><span className="size-3 rounded border border-line bg-white" />Available</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded border border-gold/40 bg-champagne-100" />Limited</li>
        <li className="flex items-center gap-1.5"><span className="font-medium text-slate/60 line-through">12</span>Fully booked</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-forest" />Your date</li>
      </ul>
    </div>
  );
}
