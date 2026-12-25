"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { contactSchema, fieldErrors, guestLookupSchema } from "@/lib/validation";
import { rateLimit } from "@/lib/rate-limit";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readGuestProof, rememberGuestProof, type GuestProof } from "@/lib/guest-access";
import { parseDbError } from "@/lib/errors";
import { str, type ActionState } from "@/lib/utils";

export async function submitContact(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (str(form, "website")) return { ok: true, message: "Thanks! We'll get back to you soon." }; // honeypot
  const parsed = contactSchema.safeParse({
    fullName: str(form, "fullName"),
    email: str(form, "email"),
    phone: str(form, "phone"),
    message: str(form, "message"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  if (!(await rateLimit("contact", 5, 3600))) return { ok: false, message: "Too many messages. Please try again later." };
  if (!isAdminClientConfigured()) return { ok: false, message: "Messaging is not available yet. Please call or email us." };

  const admin = createAdminClient();
  const { error } = await admin.from("contact_messages").insert({
    full_name: parsed.data.fullName,
    email: parsed.data.email,
    phone: parsed.data.phone || null,
    message: parsed.data.message,
  });
  if (error) return { ok: false, message: "We couldn't send your message. Please try again." };
  await admin.rpc("notify_staff", {
    p_type: "contact.message",
    p_title: `New message from ${parsed.data.fullName}`,
    p_body: parsed.data.message.slice(0, 160),
    p_link: "/admin/content?tab=messages",
    p_booking_id: null,
    p_permission: "customers.view",
  });
  return { ok: true, message: "Thanks! Your message was sent. We'll get back to you soon." };
}

/** Verifies reference + verification code, remembers the proof in a signed cookie, then opens the booking. */
export async function lookupBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  const parsed = guestLookupSchema.safeParse({ reference: str(form, "reference"), code: str(form, "code") });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  if (!(await rateLimit("lookup", 10, 900))) return { ok: false, message: "Too many attempts. Please wait a few minutes." };

  const { reference, code } = parsed.data;
  // Bookings made before verification codes existed are opened with the email used.
  const proof = code.includes("@") ? { reference, email: code } : { reference, code: code.replace(/[\s-]/g, "").toUpperCase() };
  const supabase = await createClient();
  const { error } = await supabase.rpc("get_guest_booking", { p_reference: reference, p_email: proof.email ?? null, p_token: null, p_code: proof.code ?? null });
  if (error) return { ok: false, message: "We couldn't find a booking with that reference and code. Check both and try again." };
  await rememberGuestProof(proof);
  redirect(`/my-bookings/${reference}`);
}

export async function requestCancellation(_prev: ActionState, form: FormData): Promise<ActionState> {
  const reference = str(form, "reference").toUpperCase();
  const token = str(form, "token") || null;
  const reason = str(form, "reason").trim();
  if (reason.length < 3) return { ok: false, message: "Please tell us why you're cancelling.", errors: { reason: "Required." } };
  if (!(await rateLimit("cancel", 5, 900))) return { ok: false, message: "Too many attempts. Please wait a few minutes." };

  const proof: GuestProof | null = token ? { reference, token } : await readGuestProof(reference);
  if (!proof) return { ok: false, message: "Please look up your booking again to continue." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("guest_request_cancellation", {
    p_reference: reference,
    p_email: proof.email ?? null,
    p_token: proof.token ?? null,
    p_reason: reason,
    p_code: proof.code ?? null,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath(`/my-bookings/${reference}`);
  const result = (data as { result: string }).result;
  return {
    ok: true,
    message: result === "cancelled" ? "Your booking has been cancelled." : "Your cancellation request was sent. We'll contact you shortly.",
  };
}
