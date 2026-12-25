import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { readGuestProof, type GuestProof } from "@/lib/guest-access";
import { rateLimit } from "@/lib/rate-limit";
import { REFERENCE, fieldErrors, paymentSubmissionSchema } from "@/lib/validation";
import { MAX_PROOF_BYTES, PROOF_TYPES, UploadError, validateUpload } from "@/lib/uploads";
import { parseDbError } from "@/lib/errors";

/**
 * Customer payment submission with proof of payment.
 * 1. Proves access to the booking (private token or verified reference + code).
 * 2. Validates the file by content (magic bytes), type allow-list and size.
 * 3. Stores it in the PRIVATE payment-proofs bucket.
 * 4. Records a *pending* payment; only staff can verify it.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  const { reference: rawRef } = await params;
  const reference = rawRef.toUpperCase();
  if (!REFERENCE.test(reference)) return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  const origin = request.headers.get("origin");
  if (origin && new URL(origin).host !== request.headers.get("host")) {
    return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  }
  if (!(await rateLimit("payment-proof", 6, 3600))) {
    return NextResponse.json({ error: "Too many uploads. Please try again later." }, { status: 429 });
  }
  if (!isAdminClientConfigured()) return NextResponse.json({ error: "Uploads are not available yet." }, { status: 503 });

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload." }, { status: 400 });
  }
  const token = typeof form.get("token") === "string" ? String(form.get("token")) : "";
  const proof: GuestProof | null = token ? { reference, token } : await readGuestProof(reference);
  if (!proof) return NextResponse.json({ error: "Please open your booking again to upload a payment." }, { status: 401 });

  // Verify access and get the booking id through the same guarded function guests use.
  const supabase = await createClient();
  const { data: booking, error: accessError } = await supabase.rpc("get_guest_booking", {
    p_reference: reference,
    p_email: proof.email ?? null,
    p_token: proof.token ?? null,
    p_code: proof.code ?? null,
  });
  if (accessError || !booking) return NextResponse.json({ error: "Booking not found." }, { status: 404 });

  const parsed = paymentSubmissionSchema.safeParse({
    amount: form.get("amount"),
    kind: form.get("kind"),
    method: form.get("method") ?? "gcash",
    externalReference: form.get("externalReference"),
  });
  if (!parsed.success) return NextResponse.json({ error: "Please check the highlighted fields.", fields: fieldErrors(parsed.error) }, { status: 422 });

  let file;
  try {
    const raw = form.get("proof");
    file = await validateUpload(raw instanceof Blob ? raw : null, PROOF_TYPES, MAX_PROOF_BYTES);
  } catch (e) {
    const message = e instanceof UploadError ? e.message : "Invalid file.";
    return NextResponse.json({ error: message, fields: { proof: message } }, { status: 422 });
  }

  const bookingId = (booking as { id: string }).id;
  const path = `bookings/${bookingId}/${randomUUID()}.${file.extension}`;
  const admin = createAdminClient();
  const upload = await admin.storage.from("payment-proofs").upload(path, file.bytes, { contentType: file.mime, upsert: false });
  if (upload.error) return NextResponse.json({ error: "We couldn't store your file. Please try again." }, { status: 500 });

  const { data, error } = await admin.rpc("submit_customer_payment", {
    p_booking_id: bookingId,
    p_amount: parsed.data.amount,
    p_method: parsed.data.method,
    p_kind: parsed.data.kind,
    p_external_reference: parsed.data.externalReference,
    p_proof_path: path,
    p_mime: file.mime,
    p_size: file.size,
    p_sha256: file.sha256,
  });
  if (error) {
    await admin.storage.from("payment-proofs").remove([path]);
    return NextResponse.json({ error: parseDbError(error).message }, { status: 422 });
  }
  return NextResponse.json({ reference: (data as { reference: string }).reference });
}
