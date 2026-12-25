import "server-only";
import type { ExplorerFacility } from "@/components/resort3d/resort-explorer";
import { resortToday, addDays } from "@/lib/dates";
import { BOOK_LABEL, facilityHref, isBookable, priceLine } from "@/lib/facilities";
import { formatDate } from "@/lib/format";
import { FACILITIES } from "@/lib/resort-layout";
import { nextOpenings, type NextOpening } from "@/server/availability";
import { getCatalog } from "@/server/public-data";

export function openingLabel(o: NextOpening | undefined): string | null {
  if (!o) return null;
  if (o.today) return "Open today";
  if (!o.next) return null;
  return o.next === addDays(resortToday(), 1) ? "Open tomorrow" : `Next open ${formatDate(o.next, "short")}`;
}

/** Facility details for the 3D view and map, straight from the live catalogue. */
export async function explorerData(): Promise<ExplorerFacility[]> {
  const { facilities, packages } = await getCatalog();
  const openings = await nextOpenings(facilities);
  const live = facilities.map((f) => ({
    slug: f.slug,
    name: f.name,
    blurb: f.short_description,
    highlights: f.highlights,
    price: priceLine(f, packages),
    image: f.main_image_url,
    href: facilityHref(f),
    bookHref: isBookable(f) ? `/book?facility=${f.slug}` : null,
    bookLabel: BOOK_LABEL[f.kind],
    availability: openingLabel(openings[f.id]),
  }));
  // An area switched off by the owner still exists on the grounds, so it stays on the map without booking.
  for (const l of FACILITIES)
    if (!live.some((f) => f.slug === l.slug))
      live.push({ slug: l.slug, name: l.label, blurb: "Not open for booking right now.", highlights: [], price: null, image: `/images/facilities/${l.slug}.webp`, href: null, bookHref: null, bookLabel: "", availability: null });
  return live;
}
