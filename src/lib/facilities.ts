import { formatTime, peso } from "./format";
import type { FacilityKind, Pool, PricePackage } from "@/types";

/** Kinds that take reservations. The fishpond and parking are information only. */
export const BOOKABLE: FacilityKind[] = ["public_pool", "private_pool", "room", "event_area"];
export const isBookable = (f: { kind: FacilityKind }) => BOOKABLE.includes(f.kind);

/** Public page for a facility, or null when it only appears on the map. */
export const facilityHref = (f: { kind: FacilityKind; slug: string }) => (isBookable(f) ? `/facilities/${f.slug}` : null);

export const BOOK_LABEL: Record<FacilityKind, string> = {
  public_pool: "Book a swim",
  private_pool: "Reserve the pool",
  room: "Book the room",
  event_area: "Book your event",
  fishpond: "",
  parking: "",
};

export const KIND_LABEL: Record<FacilityKind, string> = {
  public_pool: "Public pool",
  private_pool: "Private pool",
  room: "Room",
  event_area: "Event area",
  fishpond: "Fishpond",
  parking: "Parking",
};

/** The headline price: "₱150 per adult", "From ₱2,500 for 3 hours". */
export function priceLine(f: Pool, packages: PricePackage[] = []): { amount: string; unit: string } | null {
  const whole = { whole: true };
  if (f.kind === "public_pool") return { amount: peso(f.base_price, whole), unit: "per adult" };
  if (f.kind === "room") return { amount: peso(f.base_price, whole), unit: "per night" };
  const own = packages.filter((p) => p.pool_id === f.id).sort((a, b) => a.price - b.price);
  if (own.length) return { amount: peso(own[0].price, whole), unit: `for ${own[0].duration_minutes / 60} hours` };
  return null;
}

/** Full rate card for a facility, in plain rows. */
export function rateRows(f: Pool, packages: PricePackage[]): { label: string; value: string }[] {
  const whole = { whole: true };
  if (f.kind === "public_pool")
    return [
      { label: "Adult", value: peso(f.base_price, whole) },
      { label: "Child", value: peso(f.child_price ?? f.base_price, whole) },
      { label: `Children ${f.free_child_age} and below`, value: "Free" },
    ];
  if (f.kind === "room")
    return [
      { label: "One night", value: peso(f.base_price, whole) },
      { label: "Good for", value: `${f.included_guests ?? f.capacity_max} guests` },
      { label: "Each additional guest, per night", value: peso(f.extra_guest_price, whole) },
      { label: "Check-in from", value: formatTime(f.check_in_time) },
      { label: "Check-out by", value: formatTime(f.check_out_time) },
    ];
  const rows = packages.filter((p) => p.pool_id === f.id).map((p) => ({ label: `${p.name}, ${p.duration_minutes / 60} hours`, value: peso(p.price, whole) }));
  if (f.max_extra_hours > 0) rows.push({ label: "Each extra hour", value: peso(f.extra_hour_price, whole) });
  return rows;
}
