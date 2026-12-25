import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isIsoDate } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/env";

const query = z.object({ facility: z.uuid(), from: z.string().refine(isIsoDate), to: z.string().refine(isIsoDate), way: z.literal("exclusive").optional() });

/** Public calendar for one facility: a status per day. No customer data is ever returned. */
export async function GET(request: NextRequest) {
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid date range." }, { status: 400 });
  if (!isSupabaseConfigured()) return NextResponse.json({ days: [] });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_facility_calendar", { p_pool_id: parsed.data.facility, p_from: parsed.data.from, p_to: parsed.data.to, ...(parsed.data.way ? { p_exclusive: true } : {}) });
  if (error) return NextResponse.json({ error: "Could not load availability." }, { status: 400 });
  return NextResponse.json({ days: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
