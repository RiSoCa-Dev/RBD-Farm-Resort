import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth";
import { isIsoDate } from "@/lib/dates";

const query = z.object({ pool: z.uuid(), period: z.uuid(), date: z.string().refine(isIsoDate) });

/** Staff availability check for one slot (includes unpublished pools and slot periods). */
export async function GET(request: NextRequest) {
  const user = await getSessionUser();
  if (!user?.isStaff || !user.permissions.has("bookings.manage")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const { pool, period, date } = parsed.data;
  const supabase = await createClient();

  const [{ data: bounds }, { data: price }] = await Promise.all([
    supabase.from("booking_periods").select("start_time, end_time").eq("id", period).maybeSingle(),
    supabase.rpc("quote_price", { p_pool_id: pool, p_date: date, p_period_id: period }),
  ]);
  if (!bounds) return NextResponse.json({ error: "Unknown period." }, { status: 404 });
  const start = new Date(`${date}T${bounds.start_time}+08:00`);
  let end = new Date(`${date}T${bounds.end_time}+08:00`);
  if (end <= start) end = new Date(end.getTime() + 86400000);

  const [{ count: booked }, { count: maint }] = await Promise.all([
    supabase
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("pool_id", pool)
      .in("status", ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in", "completed"])
      .lt("start_at", end.toISOString())
      .gt("end_at", start.toISOString()),
    supabase
      .from("maintenance_schedules")
      .select("id", { count: "exact", head: true })
      .eq("pool_id", pool)
      .eq("status", "scheduled")
      .lt("starts_at", end.toISOString())
      .gt("ends_at", start.toISOString()),
  ]);
  const status = end <= new Date() ? "past" : (maint ?? 0) > 0 ? "maintenance" : (booked ?? 0) > 0 ? "booked" : "available";
  return NextResponse.json({ status, price: price === null ? null : Number(price) });
}
