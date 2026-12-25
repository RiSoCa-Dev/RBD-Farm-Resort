import type { Way } from "./draft";
import { formatDuration, formatTime, peso } from "./format";
import type { FacilityKind, Pool, PricePackage } from "@/types";

/** Kinds that take reservations. The fishpond and parking are information only. */
export const BOOKABLE: FacilityKind[] = ["public_pool", "private_pool", "room", "event_area"];
export const isBookable = (f: { kind: FacilityKind }) => BOOKABLE.includes(f.kind);

/** Public page for a facility, or null when it only appears on the map. */
export const facilityHref = (f: { kind: FacilityKind; slug: string }) => (isBookable(f) ? `/facilities/${f.slug}` : null);

export const BOOK_LABEL: Record<FacilityKind, string> = {
  public_pool: "Book the public pool",
  private_pool: "Reserve the pool",
  room: "Book the room",
  event_area: "Book your event",
  fishpond: "",
  parking: "",
};

/** Shown instead of booking while a facility has no price. */
export const ASK_LABEL = "Ask for the rate";

export const KIND_LABEL: Record<FacilityKind, string> = {
  public_pool: "Public pool",
  private_pool: "Private pool",
  room: "Room",
  event_area: "Event area",
  fishpond: "Fishpond",
  parking: "Parking",
};

const whole = { whole: true };

/** "10 to 15 guests", or "Up to 80 guests" when there is no lower number. */
export function guestRange(f: Pool, p?: PricePackage): string {
  const from = p?.min_guests ?? (p?.max_guests ? 1 : f.capacity_min);
  const to = p?.max_guests ?? f.capacity_max;
  return from > 1 && from < to ? `${from} to ${to} guests` : `Up to ${to} guests`;
}

/** False until the owner enters a price. Such a facility is shown, but guests are asked to get in touch. */
export const isPriced = (f: Pool, packages: PricePackage[]) => (f.kind === "room" || f.kind === "public_pool" ? f.base_price > 0 : packages.some((p) => p.pool_id === f.id && p.is_active));

/** What a guest can choose on the booking page. The public pool is offered twice: whole, or by the person. */
export interface BookingChoice {
  key: string;
  facility: Pool;
  way: Way;
  title: string;
  text: string;
  price: { amount: string; unit: string };
}

export function bookingChoices(facilities: Pool[], packages: PricePackage[]): BookingChoice[] {
  return facilities.filter(isBookable).flatMap((f) => {
    const out: BookingChoice[] = [];
    const cheapest = cheapestPackage(f, packages);
    if (cheapest)
      out.push({
        key: `${f.id}:exclusive`,
        facility: f,
        way: "exclusive",
        title: f.kind === "public_pool" ? `${f.name}, whole pool` : f.name,
        text: f.kind === "public_pool" ? "Reserved for your group alone. No entrance or cottage fees." : f.short_description,
        price: packagePrice(f, cheapest),
      });
    if (f.kind === "public_pool" && f.base_price > 0)
      out.push({ key: `${f.id}:walk_in`, facility: f, way: "walk_in", title: `${f.name}, walk-in`, text: walkInText(f), price: { amount: peso(f.base_price, whole), unit: "entrance per person" } });
    if (f.kind === "room" && f.base_price > 0) out.push({ key: `${f.id}:walk_in`, facility: f, way: "walk_in", title: f.name, text: f.short_description, price: { amount: peso(f.base_price, whole), unit: "per night" } });
    return out;
  });
}

const walkInText = (f: Pool) => `Open when the whole pool isn't reserved.${f.cottage_count > 0 ? ` Cottages are optional, ${peso(f.cottage_price, whole)} each.` : ""}`;
const cheapestPackage = (f: Pool, packages: PricePackage[]) => packages.filter((p) => p.pool_id === f.id && p.is_active).sort((a, b) => a.price - b.price)[0];
const packagePrice = (f: Pool, p: PricePackage) => ({ amount: peso(p.price, whole), unit: f.kind === "event_area" ? `for ${formatDuration(p.duration_minutes).toLowerCase()}` : `for ${guestRange(f, p).replace("Up to", "up to")}` });

/** The headline price: "₱100 walk-in entrance", "₱4,500 for 10 to 15 guests". Null while no price is set. */
export function priceLine(f: Pool, packages: PricePackage[] = []): { amount: string; unit: string } | null {
  if (f.kind === "room") return f.base_price > 0 ? { amount: peso(f.base_price, whole), unit: "per night" } : null;
  if (f.kind === "public_pool" && f.base_price > 0) return { amount: peso(f.base_price, whole), unit: "walk-in entrance" };
  const p = cheapestPackage(f, packages);
  return p ? packagePrice(f, p) : null;
}

/** Full rate card for a facility, in plain rows. */
export function rateRows(f: Pool, packages: PricePackage[]): { label: string; value: string }[] {
  if (!isPriced(f, packages)) return [];
  const own = packages.filter((p) => p.pool_id === f.id && p.is_active);
  const rows = own.map((p) => ({ label: `${p.name}, ${f.kind === "event_area" ? formatDuration(p.duration_minutes).toLowerCase() : guestRange(f, p).replace("Up to", "up to")}`, value: peso(p.price, whole) }));
  if (f.kind === "public_pool") {
    rows.push({ label: f.child_price === null ? "Walk-in entrance, per person" : "Walk-in entrance, adult", value: peso(f.base_price, whole) });
    if (f.child_price !== null) rows.push({ label: "Walk-in entrance, child", value: peso(f.child_price, whole) });
    if (f.free_child_age > 0) rows.push({ label: `Walk-in, ages ${f.free_child_age} and below`, value: "Free" });
    if (f.cottage_count > 0) rows.push({ label: "Cottage for walk-in guests (optional)", value: `${peso(f.cottage_price, whole)} each` });
    return rows;
  }
  if (f.kind === "room")
    return [
      { label: "One night", value: peso(f.base_price, whole) },
      { label: "Good for", value: `${f.included_guests ?? f.capacity_max} guests` },
      ...(f.extra_guest_price > 0 ? [{ label: "Each additional guest, per night", value: peso(f.extra_guest_price, whole) }] : []),
      { label: "Check-in from", value: formatTime(f.check_in_time) },
      { label: "Check-out by", value: formatTime(f.check_out_time) },
    ];
  if (f.max_extra_hours > 0) rows.push({ label: "Each extra hour", value: peso(f.extra_hour_price, whole) });
  return rows;
}
