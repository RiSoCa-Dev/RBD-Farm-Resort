import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { isIsoDate } from "@/lib/dates";

const query = z.object({ pool: z.uuid(), period: z.uuid(), date: z.string().refine(isIsoDate) });

/** Price quote from the database pricing rules (weekday/weekend/holiday/seasonal). */
export async function GET(request: NextRequest) {
  const parsed = query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quote_price", {
    p_pool_id: parsed.data.pool,
    p_date: parsed.data.date,
    p_period_id: parsed.data.period,
  });
  if (error || data === null) return NextResponse.json({ error: "Price unavailable." }, { status: 404 });
  return NextResponse.json({ price: Number(data) }, { headers: { "Cache-Control": "no-store" } });
}
