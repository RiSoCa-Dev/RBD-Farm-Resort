import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays, resortToday } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/env";
import type { CalendarDay, Pool } from "@/types";

export interface NextOpening {
  /** First day with space in the coming two weeks, or null. */
  next: string | null;
  today: boolean;
}

/** For each bookable facility, the next day a guest could still book. */
export async function nextOpenings(facilities: Pool[]): Promise<Record<string, NextOpening>> {
  if (!isSupabaseConfigured()) return {};
  const supabase = await createClient();
  const from = resortToday();
  const bookable = facilities.filter((f) => f.kind !== "fishpond" && f.kind !== "parking");
  const rows = await Promise.all(
    bookable.map(async (f) => {
      const { data } = await supabase.rpc("get_facility_calendar", { p_pool_id: f.id, p_from: from, p_to: addDays(from, 13) });
      const open = ((data ?? []) as CalendarDay[]).find((d) => d.status === "available" || d.status === "limited");
      return [f.id, { next: open?.day ?? null, today: open?.day === from }] as const;
    }),
  );
  return Object.fromEntries(rows);
}
