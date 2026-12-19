"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { addMonths, endOfMonth, monthGrid, resortToday, startOfMonth } from "@/lib/dates";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { AvailabilityCell } from "@/types";

type DayState = "available" | "limited" | "full" | "closed" | "past" | "none";

interface PoolLite {
  id: string;
  name: string;
}
interface PeriodLite {
  id: string;
  name: string;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function summarize(cells: AvailabilityCell[]): DayState {
  if (!cells.length) return "none";
  if (cells.every((c) => c.status === "past")) return "past";
  const open = cells.filter((c) => c.status === "available").length;
  if (open === cells.length) return "available";
  if (open > 0) return "limited";
  if (cells.every((c) => c.status === "maintenance" || c.status === "past")) return "closed";
  return "full";
}

const DAY_STYLES: Record<DayState, string> = {
  available: "bg-white hover:border-royal hover:shadow-soft text-navy",
  limited: "bg-sun-100 hover:border-gold text-navy",
  full: "bg-mist text-slate/70",
  closed: "bg-mist text-slate/70 [background-image:repeating-linear-gradient(45deg,transparent,transparent_6px,rgb(226_232_240)_6px,rgb(226_232_240)_8px)]",
  past: "bg-transparent text-slate/40",
  none: "bg-transparent text-slate/40",
};

const DOT: Record<DayState, string> = {
  available: "bg-emerald-500",
  limited: "bg-gold",
  full: "bg-danger/70",
  closed: "bg-slate",
  past: "bg-transparent",
  none: "bg-transparent",
};

/**
 * Public booking calendar. Availability comes from the database through
 * /api/availability and contains no private reservation details.
 */
export function AvailabilityCalendar({
  pools,
  periods,
  poolId,
  selectedDate,
  onSelectDate,
  compact = false,
}: {
  pools: PoolLite[];
  periods: PeriodLite[];
  poolId?: string;
  selectedDate?: string;
  onSelectDate?: (date: string, cells: AvailabilityCell[]) => void;
  compact?: boolean;
}) {
  const today = resortToday();
  const [month, setMonth] = useState(startOfMonth(selectedDate ?? today));
  const requestKey = `${month}|${poolId ?? ""}`;
  const [result, setResult] = useState<{ key: string; cells: AvailabilityCell[]; error: string | null } | null>(null);
  const loading = result?.key !== requestKey;
  const cells = useMemo(() => (result && !loading ? result.cells : []), [result, loading]);
  const error = !loading ? (result?.error ?? null) : null;
  const [picked, setPicked] = useState<string | null>(selectedDate ?? null);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ from: month, to: endOfMonth(month) });
    if (poolId) params.set("pool", poolId);
    const key = `${month}|${poolId ?? ""}`;
    fetch(`/api/availability?${params}`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("Could not load availability.");
        const json = (await res.json()) as { cells: AvailabilityCell[] };
        setResult({ key, cells: json.cells, error: null });
      })
      .catch((e: unknown) => {
        if ((e as Error).name !== "AbortError") setResult({ key, cells: [], error: "We couldn't load availability. Please try again." });
      });
    return () => controller.abort();
  }, [month, poolId]);

  const byDate = useMemo(() => {
    const map = new Map<string, AvailabilityCell[]>();
    for (const c of cells) {
      const list = map.get(c.booking_date) ?? [];
      list.push(c);
      map.set(c.booking_date, list);
    }
    return map;
  }, [cells]);

  // When opened with a preselected date, report that date's periods once data arrives.
  const notified = useRef(false);
  useEffect(() => {
    if (notified.current || loading || !selectedDate || !onSelectDate) return;
    if (selectedDate.slice(0, 7) !== month.slice(0, 7)) return;
    notified.current = true;
    onSelectDate(selectedDate, byDate.get(selectedDate) ?? []);
  }, [loading, selectedDate, onSelectDate, byDate, month]);

  const grid = monthGrid(month);
  const canGoBack = month > startOfMonth(today);
  const pickedCells = picked ? (byDate.get(picked) ?? []) : [];
  const poolName = (id: string) => pools.find((p) => p.id === id)?.name ?? "Pool";
  const periodName = (id: string) => periods.find((p) => p.id === id)?.name ?? "";

  function choose(date: string) {
    const list = byDate.get(date) ?? [];
    setPicked(date);
    onSelectDate?.(date, list);
  }

  return (
    <div className={cn("grid gap-6", !compact && !onSelectDate && "lg:grid-cols-[1fr_320px]")}>
      <div className="rounded-[var(--radius-card)] border border-line bg-white p-4 shadow-soft sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMonth(addMonths(month, -1))}
            disabled={!canGoBack}
            className="grid size-10 place-items-center rounded-full text-navy hover:bg-pale disabled:opacity-30"
            aria-label="Previous month"
          >
            <ChevronLeft className="size-5" />
          </button>
          <h3 className="flex items-center gap-2 font-sans text-lg font-semibold text-navy" aria-live="polite">
            {new Intl.DateTimeFormat("en-PH", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}T00:00:00Z`))}
            {loading ? <Loader2 className="size-4 animate-spin text-royal" aria-label="Loading" /> : null}
          </h3>
          <button
            type="button"
            onClick={() => setMonth(addMonths(month, 1))}
            className="grid size-10 place-items-center rounded-full text-navy hover:bg-pale"
            aria-label="Next month"
          >
            <ChevronRight className="size-5" />
          </button>
        </div>
        {error ? <p className="mb-3 rounded-xl bg-danger-50 px-3 py-2 text-sm text-danger">{error}</p> : null}
        <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase tracking-wide text-slate" aria-hidden="true">
          {WEEKDAYS.map((d) => (
            <div key={d} className="py-2">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1" role="grid" aria-label="Availability calendar">
          {grid.map(({ date, inMonth }) => {
            const state = inMonth ? summarize(byDate.get(date) ?? []) : "none";
            const selectable = inMonth && (state === "available" || state === "limited");
            const isPicked = picked === date;
            const label = `${formatDate(date, "long")}: ${
              { available: "available", limited: "limited availability", full: "fully booked", closed: "closed", past: "unavailable", none: "" }[state]
            }`;
            return (
              <button
                key={date}
                type="button"
                role="gridcell"
                disabled={!inMonth || loading || state === "past" || state === "none"}
                onClick={() => choose(date)}
                aria-label={label}
                aria-selected={isPicked}
                className={cn(
                  "relative flex aspect-square flex-col items-center justify-center rounded-xl border border-transparent text-sm font-semibold transition-all disabled:cursor-default",
                  inMonth ? DAY_STYLES[state] : "invisible",
                  isPicked && "!border-gold !bg-sun text-navy shadow-soft",
                  selectable && "cursor-pointer",
                  date === today && !isPicked && "ring-2 ring-sky/50",
                )}
              >
                {Number(date.slice(8))}
                {inMonth && !loading ? <span className={cn("mt-1 size-1.5 rounded-full", isPicked ? "bg-navy" : DOT[state])} aria-hidden="true" /> : null}
              </button>
            );
          })}
        </div>
        <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate" aria-label="Legend">
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-emerald-500" />Available</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-gold" />Some pools available</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-danger/70" />Fully booked</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-slate" />Closed / maintenance</li>
          <li className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-sun" />Selected</li>
        </ul>
      </div>

      {!onSelectDate ? (
        <aside className="rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-soft" aria-live="polite">
          {picked ? (
            <>
              <p className="eyebrow">Selected date</p>
              <h3 className="mt-2 text-xl font-semibold text-navy">{formatDate(picked, "long")}</h3>
              <ul className="mt-4 space-y-2">
                {pickedCells.length === 0 ? <li className="text-sm text-slate">No pools are open for booking on this date.</li> : null}
                {pickedCells.map((c) => (
                  <li key={`${c.pool_id}-${c.period_id}`} className="flex items-center justify-between gap-3 rounded-xl bg-pale px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-navy">{poolName(c.pool_id)}</p>
                      <p className="truncate text-xs text-slate">{periodName(c.period_id)}</p>
                    </div>
                    {c.status === "available" ? (
                      <Link
                        href={`/book?pool=${c.pool_id}&date=${picked}&period=${c.period_id}`}
                        className="shrink-0 rounded-full bg-sun px-3 py-1.5 text-xs font-bold text-navy hover:bg-gold"
                      >
                        Book
                      </Link>
                    ) : (
                      <span className="shrink-0 text-xs font-semibold text-slate">
                        {c.status === "maintenance" ? "Closed" : c.status === "booked" ? "Booked" : "Unavailable"}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="flex h-full flex-col justify-center text-center">
              <p className="font-semibold text-navy">Pick a date</p>
              <p className="mt-1 text-sm text-slate">Tap any open date to see which pools you can book.</p>
            </div>
          )}
        </aside>
      ) : null}
    </div>
  );
}
