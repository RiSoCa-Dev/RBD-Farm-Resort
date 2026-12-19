import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getPublicSettings } from "@/lib/settings";
import type { Amenity, BookingPeriod, GalleryAlbum, GalleryImage, Pool, PoolImage } from "@/types";

const POOL_COLUMNS =
  "id, slug, name, short_description, description, capacity_min, capacity_max, depth_label, base_price, main_image_url, is_active, is_published, is_archived, sort_order";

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
      .select("id, album_id, image_url, caption, is_featured, is_active, sort_order")
      .eq("is_active", true)
      .order("sort_order"),
  ]);
  return { albums: (albums.data ?? []) as GalleryAlbum[], images: (images.data ?? []) as GalleryImage[] };
});

/** Booking periods offered online for the configured booking mode. */
export const getBookablePeriods = cache(async (): Promise<BookingPeriod[]> => {
  if (!isSupabaseConfigured()) return [];
  const [supabase, settings] = await Promise.all([createClient(), getPublicSettings()]);
  const { data } = await supabase
    .from("booking_periods")
    .select("id, name, kind, start_time, end_time, is_active, sort_order")
    .eq("is_active", true)
    .order("sort_order");
  const periods = (data ?? []) as BookingPeriod[];
  if (settings.bookingMode === "both") return periods;
  return periods.filter((p) => (settings.bookingMode === "whole_day" ? p.kind === "whole_day" : p.kind === "slot"));
});

function normalizePool(row: Pool): Pool {
  return { ...row, base_price: Number(row.base_price) };
}
