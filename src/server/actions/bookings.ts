"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { fieldErrors, pesoAmount, staffBookingSchema } from "@/lib/validation";
import { isIsoDate } from "@/lib/dates";
import { str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };

export async function createStaffBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("bookings.manage"))) return DENIED;
  const parsed = staffBookingSchema.safeParse({
    poolId: str(form, "poolId"),
    periodId: str(form, "periodId"),
    date: str(form, "date"),
    guests: str(form, "guests"),
    fullName: str(form, "fullName"),
    mobile: str(form, "mobile"),
    email: str(form, "email"),
    specialRequests: str(form, "specialRequests"),
    internalNotes: str(form, "internalNotes"),
    source: str(form, "source"),
    paymentMethod: str(form, "paymentMethod"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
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
    p_idempotency_key: str(form, "idempotencyKey") || null,
    p_source: b.source,
    p_internal_notes: b.internalNotes,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/bookings");
  redirect(`/admin/bookings/${(data as { id: string }).id}?created=1`);
}

const updateSchema = z.object({
  bookingId: z.uuid(),
  poolId: z.uuid(),
  periodId: z.uuid(),
  date: z.string().refine(isIsoDate, "Choose a valid date."),
  guests: z.coerce.number().int().min(1).max(500),
  specialRequests: z.string().trim().max(1000),
  internalNotes: z.string().trim().max(4000),
  discount: pesoAmount({ allowZero: true }),
  reason: z.string().trim().max(500),
});

export async function updateBooking(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("bookings.manage"))) return DENIED;
  const parsed = updateSchema.safeParse({
    bookingId: str(form, "bookingId"),
    poolId: str(form, "poolId"),
    periodId: str(form, "periodId"),
    date: str(form, "date"),
    guests: str(form, "guests"),
    specialRequests: str(form, "specialRequests"),
    internalNotes: str(form, "internalNotes"),
    discount: str(form, "discount") || "0",
    reason: str(form, "reason"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const v = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.rpc("update_booking", {
    p_booking_id: v.bookingId,
    p_pool_id: v.poolId,
    p_booking_date: v.date,
    p_period_id: v.periodId,
    p_guests: v.guests,
    p_special_requests: v.specialRequests,
    p_internal_notes: v.internalNotes,
    p_discount: v.discount,
    p_reason: v.reason || null,
  });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath(`/admin/bookings/${v.bookingId}`);
  return { ok: true, message: "Booking updated." };
}

const STATUS_PERMISSION: Record<string, "bookings.approve" | "bookings.manage"> = {
  confirmed: "bookings.approve",
  rejected: "bookings.approve",
  cancelled: "bookings.approve",
  awaiting_payment: "bookings.approve",
  checked_in: "bookings.manage",
  completed: "bookings.manage",
  no_show: "bookings.manage",
};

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
  return { ok: true, message: "Status updated." };
}

const maintenanceSchema = z
  .object({
    poolId: z.uuid("Choose a pool."),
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
        message: `${e.message} To continue, describe how these guests will be handled (authorized managers only).`,
        errors: { resolution: "Required because this overlaps existing bookings." },
        data: { conflict: true },
      };
    }
    return { ok: false, message: e.message };
  }
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/pools");
  return { ok: true, message: v.kind === "maintenance" ? "Maintenance scheduled." : "Pool blocked." };
}

export async function cancelMaintenance(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("maintenance.manage"))) return DENIED;
  const id = str(form, "id");
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_maintenance", { p_id: id, p_reason: str(form, "reason") || null });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/calendar");
  revalidatePath("/admin/pools");
  return { ok: true, message: "Maintenance removed. The pool is bookable again." };
}
