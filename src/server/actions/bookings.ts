"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { formatCode } from "@/lib/access-code";
import { trackUrl, type BookingEmailKind } from "@/lib/email";
import { fieldErrors, pesoAmount, selectionSchema, staffBookingSchema } from "@/lib/validation";
import { notifyGuest } from "@/server/booking-notify";
import type { PermissionKey } from "@/types";
import { isIsoDate } from "@/lib/dates";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };

/** The schedule editor sends the choices as JSON. Prices are never part of it. */
function readSelection(form: FormData): unknown {
  try {
    return JSON.parse(str(form, "selection"));
  } catch {
    return null;
  }
}

export async function createStaffBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("bookings.manage"))) return DENIED;
  const selection = readSelection(form);
  if (!selection) return { ok: false, message: "Choose the date, schedule and number of guests first." };
  const parsed = staffBookingSchema.safeParse({
    facilityId: str(form, "facilityId"),
    selection,
    fullName: str(form, "fullName"),
    mobile: str(form, "mobile"),
    email: str(form, "email"),
    eventType: str(form, "eventType"),
    setupRequirements: str(form, "setupRequirements"),
    specialRequests: str(form, "specialRequests"),
    internalNotes: str(form, "internalNotes"),
    source: str(form, "source"),
    paymentMethod: str(form, "paymentMethod"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const b = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_reservation", {
    p_pool_id: b.facilityId,
    p_selection: b.selection,
    p_contact: { full_name: b.fullName, mobile: b.mobile, email: b.email },
    p_details: { special_requests: b.specialRequests, event_type: b.eventType, setup_requirements: b.setupRequirements, internal_notes: b.internalNotes },
    p_payment_method: b.paymentMethod,
    p_idempotency_key: str(form, "idempotencyKey") || null,
    p_source: b.source,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/bookings");
  redirect(`/admin/bookings/${(data as { id: string }).id}`);
}

const updateSchema = z.object({
  bookingId: z.uuid(),
  change: z.object({ facilityId: z.uuid(), selection: selectionSchema }).nullable(),
  eventType: z.string().trim().max(80),
  setupRequirements: z.string().trim().max(1000),
  specialRequests: z.string().trim().max(1000),
  internalNotes: z.string().trim().max(4000),
  discount: pesoAmount({ allowZero: true }).nullable(),
  reason: z.string().trim().max(500),
});

export async function updateBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("bookings.manage"))) return DENIED;
  const rescheduling = str(form, "reschedule") === "1";
  const selection = rescheduling ? readSelection(form) : null;
  if (rescheduling && !selection) return { ok: false, message: "Choose the date, schedule and number of guests first." };
  const parsed = updateSchema.safeParse({
    bookingId: str(form, "bookingId"),
    change: rescheduling ? { facilityId: str(form, "facilityId"), selection } : null,
    eventType: str(form, "eventType"),
    setupRequirements: str(form, "setupRequirements"),
    specialRequests: str(form, "specialRequests"),
    internalNotes: str(form, "internalNotes"),
    discount: str(form, "discount") || null,
    reason: str(form, "reason"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_reservation", {
    p_booking_id: v.bookingId,
    p_pool_id: v.change?.facilityId ?? null,
    p_selection: v.change?.selection ?? null,
    p_details: { special_requests: v.specialRequests, internal_notes: v.internalNotes, event_type: v.eventType, setup_requirements: v.setupRequirements },
    p_discount: v.discount,
    p_reason: v.reason || null,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath(`/admin/bookings/${v.bookingId}`);
  return { ok: true, message: "Booking updated." };
}

/** Makes a new voucher link and verification code, for guests who lost theirs. The old ones stop working. */
export async function reissueAccess(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("bookings.manage"))) return DENIED;
  const id = str(form, "bookingId");
  if (!z.uuid().safeParse(id).success) return { ok: false, message: "Invalid booking." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reissue_guest_access", { p_booking_id: id });
  if (error) return { ok: false, message: parseDbError(error).message };
  const r = data as { reference: string; access_token: string; access_code: string };
  return { ok: true, message: "New code created.", data: { code: formatCode(r.access_code), link: trackUrl(r.reference, r.access_token) } };
}

const STATUS_PERMISSION: Record<string, PermissionKey> = {
  confirmed: "bookings.approve",
  rejected: "bookings.approve",
  cancelled: "bookings.approve",
  awaiting_payment: "bookings.approve",
  checked_in: "checkin.manage",
  completed: "bookings.manage",
  no_show: "bookings.manage",
};

const MAILED = new Set(["confirmed", "rejected", "cancelled"]);

export async function changeBookingStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const to = str(form, "status");
  const permission = STATUS_PERMISSION[to];
  if (!permission || !(await actionUser(permission))) return DENIED;
  const bookingId = str(form, "bookingId");
  if (!z.uuid().safeParse(bookingId).success) return { ok: false, message: "Invalid booking." };
  const reason = str(form, "reason").trim().slice(0, 1000);
  const supabase = await createClient();
  const { error } = await supabase.rpc("change_booking_status", { p_booking_id: bookingId, p_to: to, p_reason: reason || null });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath(`/admin/bookings/${bookingId}`);
  revalidatePath("/admin/bookings");
  revalidatePath("/admin/check-in");
  const mail = MAILED.has(to) ? await notifyGuest(supabase, bookingId, to as BookingEmailKind, reason || undefined) : null;
  return { ok: true, message: mail === "sent" ? "Status updated and the guest was emailed." : "Status updated." };
}

const maintenanceSchema = z
  .object({
    poolId: z.uuid("Choose a facility."),
    kind: z.enum(["maintenance", "blocked"]),
    startDate: z.string().refine(isIsoDate, "Choose a start date."),
    endDate: z.string().refine(isIsoDate, "Choose an end date."),
    startTime: z.string().regex(/^\d{2}:\d{2}$/).default("00:00"),
    endTime: z.string().regex(/^\d{2}:\d{2}$/).default("23:59"),
    reason: z.string().trim().min(2, "Give a reason.").max(500),
    resolution: z.string().trim().max(1000).default(""),
  })
  .refine((v) => `${v.endDate}T${v.endTime}` > `${v.startDate}T${v.startTime}`, { message: "End must be after start.", path: ["endDate"] });

export async function scheduleMaintenance(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("maintenance.manage"))) return DENIED;
  const parsed = maintenanceSchema.safeParse({
    poolId: str(form, "poolId"),
    kind: str(form, "kind"),
    startDate: str(form, "startDate"),
    endDate: str(form, "endDate"),
    startTime: str(form, "startTime") || "00:00",
    endTime: str(form, "endTime") || "23:59",
    reason: str(form, "reason"),
    resolution: str(form, "resolution"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const v = parsed.data;
  // Times are entered in resort local time (UTC+8, no daylight saving).
  const startsAt = `${v.startDate}T${v.startTime}:00+08:00`;
  const endsAt = v.endTime === "23:59" ? `${v.endDate}T23:59:59.999+08:00` : `${v.endDate}T${v.endTime}:00+08:00`;
  const supabase = await createClient();
  const { error } = await supabase.rpc("schedule_maintenance", {
    p_pool_id: v.poolId,
    p_starts_at: startsAt,
    p_ends_at: endsAt,
    p_kind: v.kind,
    p_reason: v.reason,
    p_conflict_resolution: v.resolution || null,
  });
  if (error) {
    const e = parseDbError(error);
    if (e.code === "MAINTENANCE_CONFLICT") {
      return {
        ok: false,
        message: `${e.message} To continue, describe how these guests will be handled (owners and admins only).`,
        errors: { resolution: "Required because this overlaps existing bookings." },
        data: { conflict: true },
      };
    }
    return { ok: false, message: e.message };
  }
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/pools");
  return { ok: true, message: v.kind === "maintenance" ? "Maintenance scheduled." : "Dates blocked." };
}

export async function cancelMaintenance(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("maintenance.manage"))) return DENIED;
  const id = str(form, "id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_maintenance", { p_id: id, p_reason: str(form, "reason") || null });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/pools");
  return { ok: true, message: "Removed. Guests can book these times again." };
}
