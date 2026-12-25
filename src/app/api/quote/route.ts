import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors, selectionSchema } from "@/lib/validation";
import { parseDbError } from "@/lib/errors";

const body = z.object({ facilityId: z.uuid(), selection: selectionSchema, staff: z.boolean().optional(), editing: z.uuid().nullish() });

/** Live quote. The database applies rates, special dates, promotions and the deposit. */
export async function POST(request: NextRequest) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please complete your selection.", fields: fieldErrors(parsed.error) }, { status: 422 });
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("quote_reservation", {
    p_pool_id: parsed.data.facilityId,
    p_selection: parsed.data.selection,
    p_staff: parsed.data.staff ?? false,
    p_exclude: parsed.data.editing ?? null,
  });
  if (error) {
    const e = parseDbError(error);
    return NextResponse.json({ error: e.message, code: e.code }, { status: 422 });
  }
  const quote = data as { unavailable_reason?: string };
  if (quote.unavailable_reason) quote.unavailable_reason = parseDbError(quote.unavailable_reason).message;
  return NextResponse.json(quote, { headers: { "Cache-Control": "no-store" } });
}
