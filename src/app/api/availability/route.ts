import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isIsoDate } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/env";

const query = z.object({
  from: z.string().refine(isIsoDate),
  to: z.string().refine(isIsoDate),
  pool: z.uuid().optional(),
});

/**
 * Public availability: per pool, date and period, one of
 * available | booked | maintenance | past. No customer data is ever returned.
 */
export async function GET(request: NextRequest) {
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid date range." }, { status: 400 });
  if (!isSupabaseConfigured()) return NextResponse.json({ cells: [] });

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_public_availability", {
    p_from: parsed.data.from,
    p_to: parsed.data.to,
    p_pool_id: parsed.data.pool ?? null,
  });
  if (error) return NextResponse.json({ error: "Could not load availability." }, { status: 400 });
  return NextResponse.json({ cells: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
