import { NextResponse, type NextRequest } from "next/server";
import { bookingRequestSchema, fieldErrors } from "@/lib/validation";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { parseDbError } from "@/lib/errors";
import { bookingEmail, sendEmail, trackUrl } from "@/lib/email";
import { getPublicSettings } from "@/lib/settings";
import { formatDate, peso } from "@/lib/format";

/**
 * Public booking endpoint. Input is validated here, then every business rule
 * (availability, maintenance, capacity, price, fee, conflicts) is enforced
 * atomically by the create_booking database function.
 */
export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const parsed = bookingRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error) }, { status: 422 });
  }
  if (!(await rateLimit("booking", 8, 3600))) {
    return NextResponse.json({ error: "Too many booking attempts. Please try again later." }, { status: 429 });
  }

  const b = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_booking", {
    p_pool_id: b.poolId,
    p_booking_date: b.date,
    p_period_id: b.periodId,
    p_guests: b.guests,
    p_full_name: b.fullName,
    p_mobile: b.mobile,
    p_email: b.email,
    p_special_requests: b.specialRequests,
    p_payment_method: b.paymentMethod,
    p_idempotency_key: b.idempotencyKey,
    p_source: "online",
    p_internal_notes: "",
  });
  if (error) {
    const friendly = parseDbError(error);
    const status = friendly.code === "SLOT_TAKEN" ? 409 : 422;
    return NextResponse.json({ error: friendly.message, code: friendly.code }, { status });
  }

  const result = data as { id: string; reference: string; access_token: string | null; total_amount: number; reservation_fee: number; duplicate: boolean };
  if (!result.duplicate && result.access_token) {
    const settings = await getPublicSettings();
    const url = trackUrl(result.reference, result.access_token);
    const { html, text } = bookingEmail({
      resortName: settings.name,
      heading: `Reservation received: ${result.reference}`,
      intro: `Hi ${b.fullName}, thanks for booking with us! Your reservation is on hold. Please pay the reservation fee within ${settings.holdHours} hours to keep your date.`,
      rows: [
        ["Reference", result.reference],
        ["Date", formatDate(b.date, "long")],
        ["Guests", String(b.guests)],
        ["Total", peso(result.total_amount)],
        ["Reservation fee", peso(result.reservation_fee)],
      ],
      trackUrl: url,
    });
    // Email outcome is recorded honestly in notification_deliveries; it never blocks the booking.
    await sendEmail({ to: b.email, subject: `Reservation ${result.reference} received`, html, text, template: "booking.created", bookingId: result.id }).catch(
      () => undefined,
    );
  }

  return NextResponse.json({ reference: result.reference, token: result.access_token, duplicate: result.duplicate });
}
