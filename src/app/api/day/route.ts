import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isIsoDate } from "@/lib/dates";
import { parseDbError } from "@/lib/errors";

const query = z.object({
  facility: z.uuid(),
  date: z.string().refine(isIsoDate),
  minutes: z.coerce.number().int().min(30).max(1440).optional(),
  staff: z.literal("1").optional(),
  editing: z.uuid().optional(),
});

/** Sessions (public pool) or start times (private pool, events) for one day. */
export async function GET(request: NextRequest) {
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const q = parsed.data;
  const supabase = await createClient();
  // Staff mode is checked again inside the database function.
  const { data, error } = await supabase.rpc("get_day_options", { p_pool_id: q.facility, p_date: q.date, p_minutes: q.minutes ?? null, p_staff: q.staff === "1", p_exclude: q.editing ?? null });
  if (error) return NextResponse.json({ error: parseDbError(error).message }, { status: 400 });
  return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
}
