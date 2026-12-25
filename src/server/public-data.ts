import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { resortToday } from "@/lib/dates";
import type { Amenity, Announcement, BookingPeriod, FacilityAddon, Faq, GalleryAlbum, GalleryImage, Pool, PoolImage, PricePackage, Promotion, Testimonial } from "@/types";

export const POOL_COLUMNS =
  "id, slug, name, kind, short_description, description, capacity_min, capacity_max, depth_label, base_price, main_image_url, is_active, is_published, is_archived, sort_order, deposit_percent, child_price, free_child_age, included_guests, extra_guest_price, extra_hour_price, max_extra_hours, slot_interval_minutes, check_in_time, check_out_time, max_nights, highlights";

/** Published, active pools (RLS returns only these to the public). */
export const getPublishedPools = cache(async (): Promise<Pool[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("pools")
    .select(POOL_COLUMNS)
    .eq("is_active", true)
    .eq("is_published", true)
    .eq("is_archived", false)
    .order("sort_order")
    .order("name");
  return (data ?? []).map(normalizePool);
});

export const getPoolBySlug = cache(async (slug: string) => {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("pools")
    .select(`${POOL_COLUMNS}, pool_images(id, pool_id, image_url, caption, sort_order), pool_amenities(amenity_id)`)
    .eq("slug", slug)
    .eq("is_published", true)
    .eq("is_active", true)
    .eq("is_archived", false)
    .maybeSingle();
  if (!data) return null;
  const row = data as unknown as Pool & { pool_images: PoolImage[]; pool_amenities: { amenity_id: string }[] };
  return {
    pool: normalizePool(row),
    images: [...(row.pool_images ?? [])].sort((a, b) => a.sort_order - b.sort_order),
    amenityIds: (row.pool_amenities ?? []).map((a) => a.amenity_id),
  };
});

export const getAmenities = cache(async (): Promise<Amenity[]> => {
  if (!isSupabaseConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("amenities")
    .select("id, name, description, icon, image_url, is_available, is_active, sort_order")
    .eq("is_active", true)
    .order("sort_order");
  return (data ?? []) as Amenity[];
});

export const getGallery = cache(async (): Promise<{ albums: GalleryAlbum[]; images: GalleryImage[] }> => {
  if (!isSupabaseConfigured()) return { albums: [], images: [] };
  const supabase = await createClient();
  const [albums, images] = await Promise.all([
    supabase.from("gallery_albums").select("id, name, slug, sort_order, is_active").eq("is_active", true).order("sort_order"),
    supabase
      .from("gallery_images")
      .select("id, album_id, image_url, caption, video_url, is_concept, is_featured, is_active, sort_order")
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  return { albums: (albums.data ?? []) as GalleryAlbum[], images: (images.data ?? []) as GalleryImage[] };
});

const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

export function normalizePool(row: Pool): Pool {
  return {
    ...row,
    base_price: Number(row.base_price),
    child_price: num(row.child_price),
    deposit_percent: num(row.deposit_percent),
    extra_guest_price: Number(row.extra_guest_price),
    extra_hour_price: Number(row.extra_hour_price),
  };
}

export interface BookingCatalog {
  facilities: Pool[];
  packages: PricePackage[];
  addons: FacilityAddon[];
  sessions: BookingPeriod[];
}

/** Everything the booking flow and facility pages need, for active and published facilities. */
export const getCatalog = cache(async (): Promise<BookingCatalog> => {
  if (!isSupabaseConfigured()) return { facilities: [], packages: [], addons: [], sessions: [] };
  const supabase = await createClient();
  const [facilities, packages, addons, sessions] = await Promise.all([
    getPublishedPools(),
    supabase.from("price_packages").select("id, pool_id, name, description, duration_minutes, price, is_active, sort_order").eq("is_active", true).order("sort_order"),
    supabase.from("facility_addons").select("id, pool_id, name, description, price, is_active, sort_order").eq("is_active", true).order("sort_order"),
    supabase
      .from("booking_periods")
      .select("id, pool_id, name, kind, start_time, end_time, capacity, is_active, sort_order")
      .eq("is_active", true)
      .not("pool_id", "is", null)
      .order("sort_order"),
  ]);
  return {
    facilities,
    packages: ((packages.data ?? []) as PricePackage[]).map((p) => ({ ...p, price: Number(p.price) })),
    addons: ((addons.data ?? []) as FacilityAddon[]).map((a) => ({ ...a, price: Number(a.price) })),
    sessions: (sessions.data ?? []) as BookingPeriod[],
  };
});

/** Announcements, open promotions, reviews and questions shown on the website. */
export const getSiteContent = cache(async () => {
  if (!isSupabaseConfigured()) return { announcements: [] as Announcement[], promotions: [] as Promotion[], testimonials: [] as Testimonial[], faqs: [] as Faq[] };
  const supabase = await createClient();
  const today = resortToday();
  const [announcements, promotions, testimonials, faqs] = await Promise.all([
    supabase.from("announcements").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("promotions").select("*").eq("is_active", true).is("code", null).order("created_at"),
    supabase.from("testimonials").select("*").eq("is_active", true).order("sort_order"),
    supabase.from("faqs").select("*").eq("is_active", true).order("sort_order"),
  ]);
  const current = (from: string | null, to: string | null) => (!from || from <= today) && (!to || to >= today);
  const reviews = (testimonials.data ?? []) as Testimonial[];
  const real = reviews.filter((r) => !r.is_placeholder);
  return {
    announcements: ((announcements.data ?? []) as Announcement[]).filter((a) => current(a.starts_on, a.ends_on)),
    promotions: ((promotions.data ?? []) as Promotion[]).filter((p) => !p.end_date || p.end_date >= today).map((p) => ({ ...p, value: Number(p.value) })),
    // Placeholders disappear as soon as one real review is published.
    testimonials: real.length ? real : reviews,
    faqs: (faqs.data ?? []) as Faq[],
  };
});
