"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { PAYMENT_METHOD } from "@/lib/format";
import { fieldErrors } from "@/lib/validation";
import { UploadError } from "@/lib/uploads";
import { hasFile, uploadPublicImage } from "@/server/storage";
import { getSettingsMap, updateSettings } from "@/server/settings-admin";
import { bool, str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const int = (min: number, max: number) => z.coerce.number().int().min(min).max(max);

type AccountMethod = "gcash" | "maya" | "bank_transfer";
const ACCOUNT_KEY: Record<AccountMethod, string> = { gcash: "booking.gcash", maya: "booking.maya", bank_transfer: "booking.bank" };

const bookingSchema = z.object({
  depositPercent: z.coerce.number().min(0).max(100),
  cashHoldHours: int(1, 168),
  paymentNote: z.string().trim().max(600),
  holdHours: int(1, 168),
  minNoticeHours: int(0, 168),
  maxAdvanceDays: int(1, 730),
  cancellationCutoffHours: int(0, 720),
  methods: z.array(z.enum(["gcash", "maya", "cash", "bank_transfer"])).min(1, "Choose at least one payment method."),
  notifyEmail: z.union([z.literal(""), z.email("Enter a valid email.")]),
});

export async function saveBookingSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("settings.manage"))) return DENIED;
  const parsed = bookingSchema.safeParse({
    depositPercent: str(form, "depositPercent"),
    cashHoldHours: str(form, "cashHoldHours"),
    paymentNote: str(form, "paymentNote"),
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
  const missing = b.methods.filter((m): m is AccountMethod => m !== "cash").find((m) => {
    const account = (current[ACCOUNT_KEY[m]] ?? {}) as { account_name?: string; account_number?: string };
    return !(account.account_name && account.account_number);
  });
  if (missing) {
    const label = PAYMENT_METHOD[missing];
    return { ok: false, message: `Save the ${label} account below before turning ${label} on.`, errors: { methods: `The ${label} account isn't set up yet.` } };
  }
  const result = await updateSettings({
    "booking.deposit_percent": b.depositPercent,
    "booking.cash_hold_hours": b.cashHoldHours,
    "booking.payment_note": b.paymentNote,
    "pricing.provisional": bool(form, "provisionalRates"),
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

const phone = z.string().refine((v) => v === "" || /^(09|\+639)\d{9}$/.test(v), "Enter a mobile number, such as 0917 123 4567.");
const bankNumber = z.string().refine((v) => v === "" || /^\d{6,20}$/.test(v), "Enter the account number, digits only.");

export async function savePayAccount(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("settings.manage"))) return DENIED;
  const method = str(form, "method");
  if (!Object.hasOwn(ACCOUNT_KEY, method)) return { ok: false, message: "Unknown payment method." };
  const key = ACCOUNT_KEY[method as AccountMethod];
  const bank = method === "bank_transfer";
  const parsed = z
    .object({ bankName: z.string().trim().max(80), accountName: z.string().trim().max(120), accountNumber: z.string().transform((v) => v.replace(/[\s-]/g, "")).pipe(bank ? bankNumber : phone) })
    .safeParse({ bankName: str(form, "bankName"), accountName: str(form, "accountName"), accountNumber: str(form, "accountNumber") });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const a = parsed.data;
  if (Boolean(a.accountName) !== Boolean(a.accountNumber)) return { ok: false, message: "Enter both the account name and number, or clear both.", errors: a.accountName ? { accountNumber: "Required." } : { accountName: "Required." } };
  const current = await getSettingsMap();
  let qr = bool(form, "removeQr") ? null : ((current[key] as { qr_image_url?: string | null } | null)?.qr_image_url ?? null);
  const file = form.get("qr");
  if (hasFile(file)) {
    try {
      qr = await uploadPublicImage(file, "site");
    } catch (e) {
      const msg = e instanceof UploadError ? e.message : "Upload failed.";
      return { ok: false, message: msg, errors: { qr: msg } };
    }
  }
  const values: Record<string, unknown> = { [key]: { ...(bank ? { bank_name: a.bankName } : {}), account_name: a.accountName, account_number: a.accountNumber, qr_image_url: qr } };
  // Saving an account offers the method; clearing it stops offering it, so guests never see an empty account.
  const others = ((current["booking.payment_methods"] ?? []) as string[]).filter((m) => m !== method);
  const methods = a.accountNumber ? [...others, method] : others;
  values["booking.payment_methods"] = methods.length ? methods : ["cash"];
  const result = await updateSettings(values);
  revalidatePath("/", "layout");
  if (!result.ok) return { ok: false, message: "The account could not be saved." };
  const label = PAYMENT_METHOD[method as AccountMethod];
  return { ok: true, message: a.accountNumber ? `${label} is on. Guests can now pay to this account.` : `${label} is off.` };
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
