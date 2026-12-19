import "server-only";
import { createClient } from "@/lib/supabase/server";
import { addDays, resortToday } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/env";
import type { AvailabilityCell } from "@/types";

/** Counts, per pool, how many of the next `days` days still have an open period. */
export async function upcomingOpenDays(days = 7): Promise<Record<string, { open: number; days: number }>> {
  if (!isSupabaseConfigured()) return {};
  const supabase = await createClient();
  const today = resortToday();
  const { data } = await supabase.rpc("get_public_availability", { p_from: today, p_to: addDays(today, days - 1), p_pool_id: null });
  const result: Record<string, { open: number; days: number }> = {};
  const openDates = new Map<string, Set<string>>();
  for (const c of (data ?? []) as AvailabilityCell[]) {
    if (!openDates.has(c.pool_id)) openDates.set(c.pool_id, new Set());
    if (c.status === "available") openDates.get(c.pool_id)!.add(c.booking_date);
  }
  for (const [pool, set] of openDates) result[pool] = { open: set.size, days };
  return result;
}
