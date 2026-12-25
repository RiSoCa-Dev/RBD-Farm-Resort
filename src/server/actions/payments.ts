"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { fieldErrors, refundSchema, staffPaymentSchema } from "@/lib/validation";
import { bookingEmail, sendEmail, trackUrl } from "@/lib/email";
import { getPublicSettings } from "@/lib/settings";
import { peso } from "@/lib/format";
import { bookingStatus, notifyGuest } from "@/server/booking-notify";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };

export async function recordPayment(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("payments.record"))) return DENIED;
  const parsed = staffPaymentSchema.safeParse({
    bookingId: str(form, "bookingId"),
    amount: str(form, "amount"),
    kind: str(form, "kind"),
    method: str(form, "method"),
    externalReference: str(form, "externalReference"),
    notes: str(form, "notes"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const p = parsed.data;
  const supabase = await createClient();
  const before = await bookingStatus(supabase, p.bookingId);
  const { data, error } = await supabase.rpc("record_payment", {
    p_booking_id: p.bookingId,
    p_amount: p.amount,
    p_method: p.method,
    p_kind: p.kind,
    p_external_reference: p.externalReference || null,
    p_notes: p.notes,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  const result = data as { status: string; receipt_number: string | null };
  // A verified deposit confirms the booking, so the guest gets their voucher email.
  if (before !== "confirmed" && (await bookingStatus(supabase, p.bookingId)) === "confirmed") await notifyGuest(supabase, p.bookingId, "confirmed");
  revalidatePath(`/admin/bookings/${p.bookingId}`);
  revalidatePath("/admin/payments");
  return {
    ok: true,
    message: result.status === "verified" ? `Payment recorded. Receipt ${result.receipt_number}.` : "Payment recorded and sent for verification.",
  };
}

export async function reviewPayment(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("payments.verify"))) return DENIED;
  const paymentId = str(form, "paymentId");
  if (!z.uuid().safeParse(paymentId).success) return { ok: false, message: "Invalid payment." };
  const approve = str(form, "decision") === "approve";
  const note = str(form, "note").trim().slice(0, 1000);
  const supabase = await createClient();
  const { data: target } = await supabase.from("payments").select("booking_id, bookings(status)").eq("id", paymentId).maybeSingle();
  const { data, error } = await supabase.rpc("review_payment", { p_payment_id: paymentId, p_approve: approve, p_note: note || null });
  if (error) return { ok: false, message: parseDbError(error).message };

  // Tell the customer (outcome is logged truthfully; skipped if email isn't configured).
  const { data: info } = await supabase
    .from("payments")
    .select("amount, bookings(id, reference, customers(full_name, email))")
    .eq("id", paymentId)
    .maybeSingle();
  const row = info as unknown as { amount: number; bookings: { id: string; reference: string; customers: { full_name: string; email: string | null } } } | null;
  if (row?.bookings?.customers?.email) {
    const settings = await getPublicSettings();
    const { html, text } = bookingEmail({
      resortName: settings.name,
      heading: approve ? "Payment verified" : "Payment could not be verified",
      intro: approve
        ? `Hi ${row.bookings.customers.full_name}, we've verified your payment of ${peso(row.amount)} for booking ${row.bookings.reference}.`
        : `Hi ${row.bookings.customers.full_name}, we couldn't verify your payment of ${peso(row.amount)} for booking ${row.bookings.reference}. Reason: ${note}. Please submit a new proof of payment.`,
      rows: [["Reference", row.bookings.reference], ["Amount", peso(row.amount)]],
      trackUrl: trackUrl(row.bookings.reference),
    });
    await sendEmail({
      to: row.bookings.customers.email,
      subject: `${approve ? "Payment verified" : "Payment issue"}: ${row.bookings.reference}`,
      html,
      text,
      template: approve ? "payment.verified" : "payment.rejected",
      bookingId: row.bookings.id,
    }).catch(() => undefined);
  }

  const r = data as { receipt_number: string | null; booking_status: string };
  const was = target as unknown as { booking_id: string; bookings: { status: string } | null } | null;
  if (was && was.bookings?.status !== "confirmed" && r.booking_status === "confirmed") await notifyGuest(supabase, was.booking_id, "confirmed");

  revalidatePath("/admin/payments");
  revalidatePath(`/admin/payments/${paymentId}`);
  return { ok: true, message: approve ? `Payment verified. Receipt ${r.receipt_number}. Booking is now ${r.booking_status.replace("_", " ")}.` : "Payment rejected." };
}

export async function createRefund(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("refunds.manage"))) return DENIED;
  const parsed = refundSchema.safeParse({
    bookingId: str(form, "bookingId"),
    paymentId: str(form, "paymentId"),
    amount: str(form, "amount"),
    method: str(form, "method"),
    externalReference: str(form, "externalReference"),
    reason: str(form, "reason"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const r = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_refund", {
    p_booking_id: r.bookingId,
    p_amount: r.amount,
    p_method: r.method,
    p_reason: r.reason,
    p_payment_id: r.paymentId || null,
    p_external_reference: r.externalReference || null,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath(`/admin/bookings/${r.bookingId}`);
  revalidatePath("/admin/payments");
  return { ok: true, message: "Refund recorded." };
}
