"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { fieldErrors, pesoAmount } from "@/lib/validation";
import { UploadError } from "@/lib/uploads";
import { hasFile, uploadPublicImage } from "@/server/storage";
import { getSettingsMap, updateSettings } from "@/server/settings-admin";
import { bool, str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

const bookingSchema = z.object({
  mode: z.enum(["whole_day", "time_slot", "both"]),
  reservationFee: pesoAmount({ allowZero: true }),
  holdHours: int(1, 168),
  minNoticeHours: int(0, 168),
  maxAdvanceDays: int(1, 730),
  cancellationCutoffHours: int(0, 720),
  methods: z.array(z.enum(["gcash", "cash", "bank_transfer"])).min(1, "Choose at least one payment method."),
  notifyEmail: z.union([z.literal(""), z.email("Enter a valid email.")]),
});

export async function saveBookingSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("settings.manage"))) return DENIED;
  const parsed = bookingSchema.safeParse({
    mode: str(form, "mode"),
    reservationFee: str(form, "reservationFee"),
    holdHours: str(form, "holdHours"),
    minNoticeHours: str(form, "minNoticeHours"),
    maxAdvanceDays: str(form, "maxAdvanceDays"),
    cancellationCutoffHours: str(form, "cancellationCutoffHours"),
    methods: form.getAll("methods").map(String),
    notifyEmail: str(form, "notifyEmail").trim().toLowerCase(),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const b = parsed.data;
  const current = await getSettingsMap();
  const gcash = (current["booking.gcash"] ?? {}) as { account_name?: string; account_number?: string };
  if (b.methods.includes("gcash") && !(gcash.account_name && gcash.account_number)) {
    return { ok: false, message: "Add the GCash account name and number below before turning on GCash payments.", errors: { methods: "GCash account is not set up yet." } };
  }
  const result = await updateSettings({
    "booking.mode": b.mode,
    "booking.reservation_fee": Number(b.reservationFee),
    "booking.fee_refundable": bool(form, "feeRefundable"),
    "booking.hold_hours": b.holdHours,
    "booking.min_notice_hours": b.minNoticeHours,
    "booking.max_advance_days": b.maxAdvanceDays,
    "booking.payment_methods": b.methods,
    "booking.allow_full_payment": bool(form, "allowFullPayment"),
    "booking.allow_customer_cancellation": bool(form, "allowCustomerCancellation"),
    "booking.cancellation_cutoff_hours": b.cancellationCutoffHours,
    "booking.auto_confirm_on_payment": bool(form, "autoConfirm"),
    "system.notify_email": b.notifyEmail,
  });
  revalidatePath("/", "layout");
  if (!result.ok) return { ok: false, message: `Some settings could not be saved: ${result.failed.join(", ")}.` };
  return { ok: true, message: "Booking settings saved. They apply to new bookings." };
}

export async function saveGcashSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("settings.manage"))) return DENIED;
  const parsed = z
    .object({
      accountName: z.string().trim().max(120),
      accountNumber: z
        .string()
        .trim()
        .transform((v) => v.replace(/[\s-]/g, ""))
        .refine((v) => v === "" || /^(09|\+639)\d{9}$/.test(v), "Enter a GCash mobile number, e.g. 0917 123 4567."),
    })
    .safeParse({ accountName: str(form, "accountName"), accountNumber: str(form, "accountNumber") });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const current = await getSettingsMap();
  const prev = (current["booking.gcash"] ?? {}) as { qr_image_url?: string | null };
  let qr = bool(form, "removeQr") ? null : (prev.qr_image_url ?? null);
  const file = form.get("qr");
  if (hasFile(file)) {
    try {
      qr = await uploadPublicImage(file, "site");
    } catch (e) {
      const msg = e instanceof UploadError ? e.message : "Upload failed.";
      return { ok: false, message: msg, errors: { qr: msg } };
    }
  }
  const values: Record<string, unknown> = {
    "booking.gcash": { account_name: parsed.data.accountName, account_number: parsed.data.accountNumber, qr_image_url: qr },
  };
  // If GCash details are cleared, stop offering GCash so customers are never shown an empty account.
  if (!parsed.data.accountName || !parsed.data.accountNumber) {
    const methods = ((current["booking.payment_methods"] ?? []) as string[]).filter((m) => m !== "gcash");
    values["booking.payment_methods"] = methods.length ? methods : ["cash"];
  }
  const result = await updateSettings(values);
  revalidatePath("/", "layout");
  if (!result.ok) return { ok: false, message: "GCash details could not be saved." };
  return { ok: true, message: "GCash details saved." };
}

export async function toggleSetupItem(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("settings.manage"))) return DENIED;
  const key = str(form, "key");
  if (!/^[a-z_]{2,40}$/.test(key)) return { ok: false, message: "Invalid item." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_setup_item", { p_key: key, p_confirmed: bool(form, "confirmed") });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/settings");
  revalidatePath("/admin");
  return { ok: true, message: bool(form, "confirmed") ? "Marked as done." : "Marked as not done." };
}
