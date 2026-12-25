"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { parseDbError } from "@/lib/errors";
import { fieldErrors } from "@/lib/validation";
import { UploadError } from "@/lib/uploads";
import { hasFile, removePublicImage, uploadPublicImage } from "@/server/storage";
import { updateSettings } from "@/server/settings-admin";
import { AMENITY_ICON_NAMES } from "@/components/shared/amenity-icon";
import { bool, str, type ActionState } from "@/lib/utils";

const DENIED: ActionState = { ok: false, message: "You don't have permission to do that." };
const uuid = z.uuid();
const url = z.union([z.literal(""), z.url({ protocol: /^https$/, message: "Use a full https:// link." })]);

function refreshSite() {
  revalidatePath("/", "layout");
  revalidatePath("/admin/content");
}

async function tryUpload(file: FormDataEntryValue | null, folder: "site" | "gallery" | "amenities"): Promise<{ url?: string; error?: string }> {
  if (!hasFile(file)) return {};
  try {
    return { url: await uploadPublicImage(file, folder) };
  } catch (e) {
    return { error: e instanceof UploadError ? e.message : "Upload failed." };
  }
}

const coordinate = (max: number) => z.union([z.literal("").transform(() => null), z.coerce.number("Enter a number, such as 14.5995.").min(-max).max(max)]);

const contentSchema = z.object({
  name: z.string().trim().min(2, "Enter the resort name.").max(120),
  tagline: z.string().trim().max(200),
  address: z.string().trim().max(300),
  mapUrl: url,
  latitude: coordinate(90),
  longitude: coordinate(180),
  phone: z.string().trim().max(40),
  email: z.union([z.literal(""), z.email("Enter a valid email.")]),
  facebook: url,
  instagram: url,
  tiktok: url,
  operatingHours: z.string().trim().max(120),
  footerText: z.string().trim().max(400),
  heroHeading: z.string().trim().min(2).max(120),
  heroDescription: z.string().trim().max(400),
  bookingInfo: z.string().trim().max(1500),
  terms: z.string().trim().max(6000),
  cancellationPolicy: z.string().trim().max(6000),
});

export async function saveWebsiteContent(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const parsed = contentSchema.safeParse(Object.fromEntries(Object.keys(contentSchema.shape).map((k) => [k, str(form, k)])));
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const c = parsed.data;
  if ((c.latitude === null) !== (c.longitude === null)) return { ok: false, message: "Enter both map coordinates, or leave both blank.", errors: c.latitude === null ? { latitude: "Required." } : { longitude: "Required." } };
  const logo = await tryUpload(form.get("logo"), "site");
  if (logo.error) return { ok: false, message: logo.error, errors: { logo: logo.error } };

  const values: Record<string, unknown> = {
    "resort.name": c.name,
    "resort.tagline": c.tagline,
    "resort.address": c.address,
    "resort.map_url": c.mapUrl,
    "resort.map_coordinates": { lat: c.latitude, lng: c.longitude },
    "resort.phone": c.phone,
    "resort.email": c.email,
    "resort.social": { facebook: c.facebook, instagram: c.instagram, tiktok: c.tiktok },
    "resort.operating_hours": c.operatingHours,
    "resort.footer_text": c.footerText,
    "hero.heading": c.heroHeading,
    "hero.description": c.heroDescription,
    "booking.info": c.bookingInfo,
    "booking.terms": c.terms,
    "booking.cancellation_policy": c.cancellationPolicy,
  };
  if (logo.url) values["resort.logo_url"] = logo.url;
  if (bool(form, "removeLogo")) values["resort.logo_url"] = null;
  const result = await updateSettings(values);
  refreshSite();
  if (!result.ok) return { ok: false, message: `Some settings could not be saved: ${result.failed.join(", ")}.` };
  return { ok: true, message: "Website content saved." };
}

const VIDEO_HINT = "Use a YouTube, Vimeo or https:// video link.";
const videoUrl = z.union([z.literal("").transform(() => null), z.url({ protocol: /^https$/ }).max(500)]);

export async function uploadGalleryImages(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await actionUser("content.manage");
  if (!user) return DENIED;
  const albumId = str(form, "albumId");
  if (albumId && !uuid.safeParse(albumId).success) return { ok: false, message: "Invalid album." };
  const files = form.getAll("images").filter(hasFile).slice(0, 10);
  if (!files.length) return { ok: false, message: "Choose at least one image.", errors: { images: "Choose at least one image." } };
  const caption = str(form, "caption").trim().slice(0, 200);
  const video = videoUrl.safeParse(str(form, "videoUrl").trim());
  if (!video.success) return { ok: false, message: VIDEO_HINT, errors: { videoUrl: VIDEO_HINT } };
  const supabase = await createClient();
  let added = 0;
  const errors: string[] = [];
  for (const file of files) {
    const up = await tryUpload(file, "gallery");
    if (!up.url) {
      errors.push(`${file.name}: ${up.error}`);
      continue;
    }
    const { error } = await supabase.from("gallery_images").insert({ album_id: albumId || null, image_url: up.url, caption, video_url: added === 0 ? video.data : null, created_by: user.id, sort_order: 0 });
    if (error) {
      await removePublicImage(up.url);
      errors.push(`${file.name}: ${parseDbError(error).message}`);
    } else added++;
  }
  refreshSite();
  if (!added) return { ok: false, message: errors.join(" ") };
  return { ok: true, message: `${added} photo${added === 1 ? "" : "s"} added.${errors.length ? ` Skipped: ${errors.join(" ")}` : ""}` };
}

export async function updateGalleryImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const id = str(form, "id");
  const albumId = str(form, "albumId");
  if (!uuid.safeParse(id).success || (albumId && !uuid.safeParse(albumId).success)) return { ok: false, message: "Invalid request." };
  const video = videoUrl.safeParse(str(form, "videoUrl").trim());
  if (!video.success) return { ok: false, message: VIDEO_HINT, errors: { videoUrl: VIDEO_HINT } };
  const supabase = await createClient();
  const { error } = await supabase
    .from("gallery_images")
    .update({
      caption: str(form, "caption").trim().slice(0, 200),
      album_id: albumId || null,
      is_featured: bool(form, "isFeatured"),
      is_active: bool(form, "isActive"),
      is_concept: bool(form, "isConcept"),
      video_url: video.data,
    })
    .eq("id", id);
  if (error) return { ok: false, message: parseDbError(error).message };
  refreshSite();
  return { ok: true, message: "Photo updated." };
}

/** Moves a photo one place earlier or later. */
export async function moveGalleryImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const supabase = await createClient();
  const { data } = await supabase.from("gallery_images").select("id, sort_order").order("sort_order").order("created_at", { ascending: false });
  const rows = data ?? [];
  const from = rows.findIndex((r) => r.id === str(form, "id"));
  const to = from + (str(form, "direction") === "earlier" ? -1 : 1);
  if (from < 0 || to < 0 || to >= rows.length) return { ok: true };
  const order = rows.map((r) => r.id as string);
  [order[from], order[to]] = [order[to], order[from]];
  const old = new Map(rows.map((r) => [r.id as string, r.sort_order as number]));
  const results = await Promise.all(order.flatMap((id, i) => (old.get(id) === i ? [] : [supabase.from("gallery_images").update({ sort_order: i }).eq("id", id)])));
  const failed = results.find((r) => r.error);
  if (failed?.error) return { ok: false, message: parseDbError(failed.error).message };
  refreshSite();
  return { ok: true };
}

export async function deleteGalleryImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const id = str(form, "id");
  if (!uuid.safeParse(id).success) return { ok: false, message: "Invalid image." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("gallery_images").delete().eq("id", id).select("image_url").maybeSingle();
  if (error) return { ok: false, message: parseDbError(error).message };
  if (data) await removePublicImage(data.image_url as string);
  refreshSite();
  return { ok: true, message: "Photo deleted." };
}

export async function saveAlbum(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const name = str(form, "name").trim();
  if (name.length < 2 || name.length > 60) return { ok: false, message: "Enter an album name.", errors: { name: "Enter an album name." } };
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "album";
  const supabase = await createClient();
  const { error } = await supabase.from("gallery_albums").insert({ name, slug, sort_order: 100 });
  if (error) return { ok: false, message: error.code === "23505" ? "That album already exists." : parseDbError(error).message };
  refreshSite();
  return { ok: true, message: "Album created." };
}

const amenitySchema = z.object({
  name: z.string().trim().min(2, "Enter a name.").max(80),
  description: z.string().trim().max(1000),
  icon: z.string().refine((v) => AMENITY_ICON_NAMES.includes(v), "Choose an icon."),
  sortOrder: z.coerce.number().int().min(0).max(999),
});

export async function saveAmenity(_prev: ActionState, form: FormData): Promise<ActionState> {
  if (!(await actionUser("content.manage"))) return DENIED;
  const id = str(form, "id");
  if (id && !uuid.safeParse(id).success) return { ok: false, message: "Invalid amenity." };
  const parsed = amenitySchema.safeParse({ name: str(form, "name"), description: str(form, "description"), icon: str(form, "icon"), sortOrder: str(form, "sortOrder") || "0" });
  if (!parsed.success) return { ok: false, message: "Please check the highlighted fields.", errors: fieldErrors(parsed.error) };
  const img = await tryUpload(form.get("image"), "amenities");
  if (img.error) return { ok: false, message: img.error, errors: { image: img.error } };
  const a = parsed.data;
  const row = {
    name: a.name,
    description: a.description,
    icon: a.icon,
    sort_order: a.sortOrder,
    is_available: bool(form, "isAvailable"),
    is_active: bool(form, "isActive"),
    ...(img.url ? { image_url: img.url } : {}),
  };
  const supabase = await createClient();
  const { error } = id ? await supabase.from("amenities").update(row).eq("id", id) : await supabase.from("amenities").insert(row);
  if (error) return { ok: false, message: error.code === "23505" ? "An amenity with this name already exists." : parseDbError(error).message };
  refreshSite();
  return { ok: true, message: "Amenity saved." };
}
