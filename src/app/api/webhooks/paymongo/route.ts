import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { notifyGuest } from "@/server/booking-notify";
import { paymongo } from "@/server/payments/paymongo";

/**
 * PayMongo calls this after a payment. The signature is checked on the raw
 * body, and the database applies each event id once, so repeats are harmless.
 */
export async function POST(request: NextRequest) {
  if (!paymongo.configured() || !isAdminClientConfigured()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const raw = await request.text();
  if (raw.length > 200_000 || !paymongo.verify(raw, request.headers)) return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  let payment;
  try {
    payment = paymongo.parse(raw);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  if (!payment) return NextResponse.json({ result: "ignored" });

  const admin = createAdminClient();
  const { data, error } = await admin.rpc("record_gateway_payment", {
    p_provider: paymongo.id,
    p_event_id: payment.eventId,
    p_event_type: payment.eventType,
    // Only what is needed to trace the payment. Card holders' details are not stored.
    p_payload: { payment: payment.externalReference, amount: payment.amount, reference: payment.reference },
    p_reference: payment.reference,
    p_amount: payment.amount,
    p_method: payment.method,
    p_external_reference: payment.externalReference,
  });
  // An error makes the gateway try again later.
  if (error) return NextResponse.json({ error: "Could not record the payment" }, { status: 500 });
  const result = data as { result: string; booking_id?: string; confirmed?: boolean };
  if (result.confirmed && result.booking_id) await notifyGuest(admin, result.booking_id, "confirmed");
  return NextResponse.json({ result: result.result });
}
