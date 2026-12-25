import { NextResponse, type NextRequest } from "next/server";
import { bookingRequestSchema, fieldErrors } from "@/lib/validation";
import { createClient } from "@/lib/supabase/server";
import { rateLimit } from "@/lib/rate-limit";
import { parseDbError } from "@/lib/errors";
import { bookingEmail, sendEmail, trackUrl } from "@/lib/email";
import { availableMethods, getPublicSettings } from "@/lib/settings";
import { formatCode } from "@/lib/access-code";
import { formatDate, formatDateTime, peso } from "@/lib/format";

/**
 * Public booking endpoint. Input is validated here, then every business rule
 * (availability, capacity, price, deposit, conflicts) is enforced in one
 * transaction by the create_reservation database function.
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
  const settings = await getPublicSettings();
  if (!availableMethods(settings).includes(b.paymentMethod)) {
    return NextResponse.json({ error: "That payment method isn't available right now.", fields: { paymentMethod: "Choose another payment method." } }, { status: 422 });
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_reservation", {
    p_pool_id: b.facilityId,
    p_selection: b.selection,
    p_contact: { full_name: b.fullName, mobile: b.mobile, email: b.email },
    p_details: { special_requests: b.specialRequests, event_type: b.eventType, setup_requirements: b.setupRequirements },
    p_payment_method: b.paymentMethod,
    p_idempotency_key: b.idempotencyKey,
    p_source: "online",
  });
  if (error) {
    const friendly = parseDbError(error);
    const status = friendly.code === "SLOT_TAKEN" || friendly.code === "CAPACITY_EXCEEDED" ? 409 : 422;
    return NextResponse.json({ error: friendly.message, code: friendly.code }, { status });
  }

  const r = data as {
    id: string;
    reference: string;
    access_token: string | null;
    access_code: string | null;
    total_amount: number;
    reservation_fee: number;
    hold_expires_at: string | null;
    duplicate: boolean;
  };
  if (!r.duplicate && r.access_token && r.access_code && b.email) {
    const { html, text } = bookingEmail({
      resortName: settings.name,
      heading: `Booking received: ${r.reference}`,
      intro:
        b.paymentMethod === "cash"
          ? `Hi ${b.fullName}, thanks for booking with us. Our team will check your request and confirm it${r.hold_expires_at ? ` before ${formatDateTime(r.hold_expires_at)}` : ""}.`
          : `Hi ${b.fullName}, thanks for booking with us. Your slot is on hold${r.hold_expires_at ? ` until ${formatDateTime(r.hold_expires_at)}` : ""}. Pay the deposit and upload your proof to continue.`,
      rows: [
        ["Reference", r.reference],
        ["Verification code", formatCode(r.access_code)],
        ["Date", formatDate(b.selection.date, "long")],
        ["Total", peso(r.total_amount)],
        ["Deposit", peso(r.reservation_fee)],
      ],
      trackUrl: trackUrl(r.reference, r.access_token),
    });
    // The outcome is recorded honestly in notification_deliveries; it never blocks the booking.
    await sendEmail({ to: b.email, subject: `Booking ${r.reference} received`, html, text, template: "booking.created", bookingId: r.id }).catch(() => undefined);
  }
  return NextResponse.json({ reference: r.reference, token: r.access_token, duplicate: r.duplicate });
}
