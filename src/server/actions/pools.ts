"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { facilitySchema, fieldErrors } from "@/lib/validation";
import { UploadError } from "@/lib/uploads";
import { isIsoDate } from "@/lib/dates";
import { hasFile, removePublicImage, uploadPublicImage } from "@/server/storage";
import { bool, str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const uuid = z.uuid();

function refresh(poolId?: string) {
  revalidatePath("/admin/pools");
  if (poolId) revalidatePath(`/admin/pools/${poolId}`);
  revalidatePath("/", "layout");
}

export async function saveFacility(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid facility." };
  const supabase = await createClient();
  const { data: before } = await supabase.from("pools").select("*").eq("id", id).maybeSingle();
  if (!before) return { ok: false, message: "That facility no longer exists." };
  // The form shows only the fields that matter for this kind of facility; the rest keep their value.
  const field = (name: string, column: string) => (form.has(name) ? str(form, name) : String(before[column] ?? ""));
  const parsed = facilitySchema.safeParse({
    name: str(form, "name"),
    shortDescription: str(form, "shortDescription"),
    description: str(form, "description"),
    highlights: str(form, "highlights"),
    capacityMin: field("capacityMin", "capacity_min"),
    capacityMax: field("capacityMax", "capacity_max"),
    depthLabel: field("depthLabel", "depth_label"),
    basePrice: field("basePrice", "base_price"),
    cottagePrice: field("cottagePrice", "cottage_price"),
    cottageCount: field("cottageCount", "cottage_count"),
    childPrice: field("childPrice", "child_price"),
    freeChildAge: field("freeChildAge", "free_child_age"),
    includedGuests: field("includedGuests", "included_guests"),
    extraGuestPrice: field("extraGuestPrice", "extra_guest_price"),
    extraHourPrice: field("extraHourPrice", "extra_hour_price"),
    maxExtraHours: field("maxExtraHours", "max_extra_hours"),
    slotInterval: field("slotInterval", "slot_interval_minutes"),
    checkIn: field("checkIn", "check_in_time").slice(0, 5),
    checkOut: field("checkOut", "check_out_time").slice(0, 5),
    maxNights: field("maxNights", "max_nights"),
    depositPercent: field("depositPercent", "deposit_percent"),
    sortOrder: field("sortOrder", "sort_order"),
    isActive: bool(form, "isActive"),
    isPublished: bool(form, "isPublished"),
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const p = parsed.data;

  let imageUrl: string | undefined;
  const file = form.get("image");
  if (hasFile(file)) {
    try {
      imageUrl = await uploadPublicImage(file, "pools");
    } catch (e) {
      const msg = e instanceof UploadError ? e.message : "Upload failed.";
      return { ok: false, message: msg, errors: { image: msg } };
    }
  }
  const { error } = await supabase
    .from("pools")
    .update({
      name: p.name,
      short_description: p.shortDescription,
      description: p.description,
      highlights: p.highlights,
      capacity_min: p.capacityMin,
      capacity_max: p.capacityMax,
      depth_label: p.depthLabel,
      base_price: p.basePrice,
      child_price: p.childPrice,
      cottage_price: p.cottagePrice,
      cottage_count: p.cottageCount,
      free_child_age: p.freeChildAge,
      included_guests: p.includedGuests,
      extra_guest_price: p.extraGuestPrice,
      extra_hour_price: p.extraHourPrice,
      max_extra_hours: p.maxExtraHours,
      slot_interval_minutes: p.slotInterval,
      check_in_time: p.checkIn,
      check_out_time: p.checkOut,
      max_nights: p.maxNights,
      deposit_percent: p.depositPercent,
      sort_order: p.sortOrder,
      is_active: p.isActive,
      is_published: p.isPublished,
      ...(imageUrl ? { main_image_url: imageUrl } : {}),
    })
    .eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  if (imageUrl) await removePublicImage(before.main_image_url as string | null);

  const amenityIds = form.getAll("amenities").filter((v): v is string => typeof v === "string" && uuid.safeParse(v).success);
  await supabase.from("pool_amenities").delete().eq("pool_id", id);
  if (amenityIds.length) {
    const { error: amenityError } = await supabase.from("pool_amenities").insert(amenityIds.map((a) => ({ pool_id: id, amenity_id: a })));
    if (amenityError) return { ok: false, message: parseDbError(amenityError).message };
  }
  refresh(id);
  return { ok: true, message: "Facility saved. New prices apply to new bookings only." };
}

const hhmm = /^([01]\d|2[0-3]):[0-5]\d$/;
export async function saveOperatingHours(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const poolId = str(form, "poolId");
  if (!uuid.safeParse(poolId).success) return { ok: false, message: "Invalid facility." };
  const rows = Array.from({ length: 7 }, (_, d) => ({
    pool_id: poolId,
    day_of_week: d,
    is_open: bool(form, `open_${d}`),
    open_time: str(form, `from_${d}`).slice(0, 5),
    close_time: str(form, `to_${d}`).slice(0, 5),
  }));
  if (rows.some((r) => !hhmm.test(r.open_time) || !hhmm.test(r.close_time))) return { ok: false, message: "Set an opening and closing time for every day, even closed ones." };
  const supabase = await createClient();
  const { error } = await supabase.from("operating_hours").upsert(rows);
  if (error) return { ok: false, message: parseDbError(error).message };
  refresh(poolId);
  return { ok: true, message: "Opening hours saved." };
}

export async function addPoolImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const poolId = str(form, "poolId");
  if (!uuid.safeParse(poolId).success) return { ok: false, message: "Invalid facility." };
  const file = form.get("image");
  if (!hasFile(file)) return { ok: false, message: "Choose an image.", errors: { image: "Choose an image." } };
  let url: string;
  try {
    url = await uploadPublicImage(file, "pools");
  } catch (e) {
    const msg = e instanceof UploadError ? e.message : "Upload failed.";
    return { ok: false, message: msg, errors: { image: msg } };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("pool_images").insert({ pool_id: poolId, image_url: url, caption: str(form, "caption").slice(0, 200) || null, sort_order: 100 });
  if (error) {
    await removePublicImage(url);
    return { ok: false, message: parseDbError(error).message };
  }
  refresh(poolId);
  return { ok: true, message: "Photo added." };
}

/** Makes a gallery photo the facility's main photo. The old main photo takes its place in the gallery. */
export async function setCoverImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid photo." };
  const supabase = await createClient();
  const { data } = await supabase.from("pool_images").select("pool_id, image_url, pools(main_image_url)").eq("id", id).maybeSingle();
  if (!data) return { ok: false, message: "That photo no longer exists." };
  const old = (data.pools as unknown as { main_image_url: string | null } | null)?.main_image_url;
  const { error } = await supabase.from("pools").update({ main_image_url: data.image_url }).eq("id", data.pool_id);
  if (error) return { ok: false, message: parseDbError(error).message };
  const swap = old ? supabase.from("pool_images").update({ image_url: old, caption: null }).eq("id", id) : supabase.from("pool_images").delete().eq("id", id);
  const { error: swapError } = await swap;
  if (swapError) return { ok: false, message: parseDbError(swapError).message };
  refresh(data.pool_id as string);
  return { ok: true, message: "Main photo changed." };
}

export async function removePoolImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid image." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("pool_images").delete().eq("id", id).select("pool_id, image_url").maybeSingle();
  if (error) return { ok: false, message: parseDbError(error).message };
  if (data) await removePublicImage(data.image_url as string);
  refresh(data?.pool_id as string | undefined);
  return { ok: true, message: "Photo removed." };
}

export async function saveHoliday(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const date = str(form, "date");
  const name = str(form, "name").trim();
  if (!isIsoDate(date)) return { ok: false, message: "Choose a date.", errors: { date: "Choose a date." } };
  if (name.length < 2 || name.length > 80) return { ok: false, message: "Enter the holiday name.", errors: { name: "Enter the holiday name." } };
  const supabase = await createClient();
  const { error } = await supabase.from("holidays").upsert({ holiday_date: date, name });
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/pools/rates");
  return { ok: true, message: "Holiday saved." };
}

export async function deleteHoliday(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const date = str(form, "date");
  if (!isIsoDate(date)) return { ok: false, message: "Invalid date." };
  const supabase = await createClient();
  const { error } = await supabase.from("holidays").delete().eq("holiday_date", date);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/pools/rates");
  return { ok: true, message: "Holiday removed." };
}
