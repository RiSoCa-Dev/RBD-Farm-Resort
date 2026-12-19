"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { fieldErrors, pesoAmount, poolSchema } from "@/lib/validation";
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

export async function savePool(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (id && !uuid.safeParse(id).success) return { ok: false, message: "Invalid pool." };
  const parsed = poolSchema.safeParse({
    name: str(form, "name"),
    slug: str(form, "slug"),
    shortDescription: str(form, "shortDescription"),
    description: str(form, "description"),
    capacityMin: str(form, "capacityMin"),
    capacityMax: str(form, "capacityMax"),
    depthLabel: str(form, "depthLabel"),
    basePrice: str(form, "basePrice"),
    sortOrder: str(form, "sortOrder") || "0",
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
  const row = {
    name: p.name,
    slug: p.slug,
    short_description: p.shortDescription,
    description: p.description,
    capacity_min: p.capacityMin,
    capacity_max: p.capacityMax,
    depth_label: p.depthLabel,
    base_price: p.basePrice,
    sort_order: p.sortOrder,
    is_active: p.isActive,
    is_published: p.isPublished,
    ...(imageUrl ? { main_image_url: imageUrl } : {}),
  };
  const supabase = await createClient();
  let poolId = id;
  if (id) {
    const { error } = await supabase.from("pools").update(row).eq("id", id);
    if (error) return { ok: false, message: error.code === "23505" ? "Another pool already uses this web address (slug)." : parseDbError(error).message };
  } else {
    const { data, error } = await supabase.from("pools").insert(row).select("id").single();
    if (error) return { ok: false, message: error.code === "23505" ? "Another pool already uses this web address (slug)." : parseDbError(error).message };
    poolId = data.id as string;
  }

  // Amenities offered at this pool.
  const amenityIds = form.getAll("amenities").filter((v): v is string => typeof v === "string" && uuid.safeParse(v).success);
  await supabase.from("pool_amenities").delete().eq("pool_id", poolId);
  if (amenityIds.length) {
    const { error } = await supabase.from("pool_amenities").insert(amenityIds.map((a) => ({ pool_id: poolId, amenity_id: a })));
    if (error) return { ok: false, message: parseDbError(error).message };
  }
  refresh(poolId);
  if (!id) redirect(`/admin/pools/${poolId}?created=1`);
  return { ok: true, message: "Pool saved." };
}

export async function setPoolArchived(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid pool." };
  const archived = bool(form, "archived");
  const supabase = await createClient();
  const { error } = await supabase
    .from("pools")
    .update(archived ? { is_archived: true, is_published: false, is_active: false } : { is_archived: false })
    .eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  refresh(id);
  return { ok: true, message: archived ? "Pool archived. Existing bookings are kept." : "Pool restored. Publish it when ready." };
}

export async function addPoolImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const poolId = str(form, "poolId");
  if (!uuid.safeParse(poolId).success) return { ok: false, message: "Invalid pool." };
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

const ruleSchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80),
  poolId: z.union([uuid, z.literal("")]),
  periodId: z.union([uuid, z.literal("")]),
  days: z.array(z.coerce.number().int().min(0).max(6)),
  startDate: z.string().refine((v) => v === "" || isIsoDate(v), "Invalid date."),
  endDate: z.string().refine((v) => v === "" || isIsoDate(v), "Invalid date."),
  holidaysOnly: z.boolean(),
  price: pesoAmount({ allowZero: true }),
  priority: z.coerce.number().int().min(0).max(1000),
});

export async function savePricingRule(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  const parsed = ruleSchema.safeParse({
    name: str(form, "name"),
    poolId: str(form, "poolId"),
    periodId: str(form, "periodId"),
    days: form.getAll("days").map(String),
    startDate: str(form, "startDate"),
    endDate: str(form, "endDate"),
    holidaysOnly: bool(form, "holidaysOnly"),
    price: str(form, "price"),
    priority: str(form, "priority") || "10",
  });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const r = parsed.data;
  if (r.startDate && r.endDate && r.endDate < r.startDate) return { ok: false, message: "End date must be after the start date.", errors: { endDate: "Must be after the start date." } };
  const row = {
    name: r.name,
    pool_id: r.poolId || null,
    period_id: r.periodId || null,
    days_of_week: r.days.length ? r.days : null,
    start_date: r.startDate || null,
    end_date: r.endDate || null,
    holidays_only: r.holidaysOnly,
    price: r.price,
    priority: r.priority,
    is_active: true,
  };
  const supabase = await createClient();
  const { error } = id && uuid.safeParse(id).success ? await supabase.from("pricing_rules").update(row).eq("id", id) : await supabase.from("pricing_rules").insert(row);
  if (error) return { ok: false, message: parseDbError(error).message };
  refresh(r.poolId || undefined);
  revalidatePath("/admin/pools/rates");
  return { ok: true, message: "Pricing rule saved." };
}

export async function deletePricingRule(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid rule." };
  const supabase = await createClient();
  const { error } = await supabase.from("pricing_rules").delete().eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  refresh();
  revalidatePath("/admin/pools/rates");
  return { ok: true, message: "Pricing rule removed. Existing bookings keep their original price." };
}

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM.");
export async function savePeriod(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  const parsed = z
    .object({ name: z.string().trim().min(2).max(60), kind: z.enum(["whole_day", "slot"]), start: time, end: time, sortOrder: z.coerce.number().int().min(0).max(99) })
    .safeParse({ name: str(form, "name"), kind: str(form, "kind"), start: str(form, "start").slice(0, 5), end: str(form, "end").slice(0, 5), sortOrder: str(form, "sortOrder") || "0" });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const p = parsed.data;
  const row = { name: p.name, kind: p.kind, start_time: p.start, end_time: p.end, sort_order: p.sortOrder, is_active: bool(form, "isActive") };
  const supabase = await createClient();
  const { error } = id && uuid.safeParse(id).success ? await supabase.from("booking_periods").update(row).eq("id", id) : await supabase.from("booking_periods").insert(row);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/pools/rates");
  refresh();
  return { ok: true, message: "Booking period saved. Existing bookings keep their original times." };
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

export async function saveFacility(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("pools.manage"))) return DENIED;
  const id = str(form, "id");
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Enter a name.").max(80),
      kind: z.string().trim().min(2).max(40),
      description: z.string().trim().max(1000),
      capacity: z.union([z.literal(""), z.coerce.number().int().min(1).max(500)]),
      quantity: z.coerce.number().int().min(0).max(500),
      isFree: z.boolean(),
      price: z.union([z.literal(""), pesoAmount({ allowZero: true })]),
    })
    .safeParse({
      name: str(form, "name"),
      kind: str(form, "kind") || "cottage",
      description: str(form, "description"),
      capacity: str(form, "capacity"),
      quantity: str(form, "quantity") || "1",
      isFree: bool(form, "isFree"),
      price: str(form, "price"),
    });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const f = parsed.data;
  const row = {
    name: f.name,
    kind: f.kind,
    description: f.description,
    capacity: f.capacity === "" ? null : f.capacity,
    quantity: f.quantity,
    is_free: f.isFree,
    price: f.isFree || f.price === "" ? null : f.price,
    is_active: bool(form, "isActive"),
  };
  const supabase = await createClient();
  const { error } = id && uuid.safeParse(id).success ? await supabase.from("facilities").update(row).eq("id", id) : await supabase.from("facilities").insert(row);
  if (error) return { ok: false, message: parseDbError(error).message };
  revalidatePath("/admin/pools");
  refresh();
  return { ok: true, message: "Facility saved." };
}
