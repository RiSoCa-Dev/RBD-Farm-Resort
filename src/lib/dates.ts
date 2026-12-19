/** Calendar helpers that work in the resort's local time (Asia/Manila, UTC+8, no DST). */

export const RESORT_TIME_ZONE = "Asia/Manila";

/** Returns YYYY-MM-DD for "now" in the resort time zone. */
export function resortToday(now: Date = new Date()): string {
  return toIsoDate(now, RESORT_TIME_ZONE);
}

export function toIsoDate(date: Date, timeZone = RESORT_TIME_ZONE): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Adds days to a YYYY-MM-DD string (pure calendar arithmetic, timezone-safe). */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export function startOfMonth(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonth(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

export function addMonths(iso: string, months: number): string {
  const [y, m] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + months, 1));
  return dt.toISOString().slice(0, 10);
}

/** Day of week 0 (Sun) - 6 (Sat) for a YYYY-MM-DD date. */
export function dayOfWeek(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Builds a 6-week calendar grid (Sunday first) for the month containing `iso`. */
export function monthGrid(iso: string): { date: string; inMonth: boolean }[] {
  const first = startOfMonth(iso);
  const start = addDays(first, -dayOfWeek(first));
  const month = iso.slice(0, 7);
  return Array.from({ length: 42 }, (_, i) => {
    const date = addDays(start, i);
    return { date, inMonth: date.slice(0, 7) === month };
  });
}

export type RangePreset = "today" | "yesterday" | "week" | "month" | "last_month" | "year" | "custom";

/** Resolves a dashboard/report date preset into an inclusive [from, to] range. */
export function resolveRange(preset: string | undefined, from?: string, to?: string, today: string = resortToday()) {
  switch (preset) {
    case "today":
      return { preset: "today" as const, from: today, to: today };
    case "yesterday": {
      const y = addDays(today, -1);
      return { preset: "yesterday" as const, from: y, to: y };
    }
    case "week":
      return { preset: "week" as const, from: addDays(today, -dayOfWeek(today)), to: today };
    case "last_month": {
      const firstThis = startOfMonth(today);
      const lastPrev = addDays(firstThis, -1);
      return { preset: "last_month" as const, from: startOfMonth(lastPrev), to: lastPrev };
    }
    case "year":
      return { preset: "year" as const, from: `${today.slice(0, 4)}-01-01`, to: today };
    case "custom":
      if (isIsoDate(from) && isIsoDate(to) && from <= to) return { preset: "custom" as const, from, to };
      return { preset: "month" as const, from: startOfMonth(today), to: endOfMonth(today) };
    default:
      return { preset: "month" as const, from: startOfMonth(today), to: endOfMonth(today) };
  }
}
