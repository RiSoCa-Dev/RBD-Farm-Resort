import type { FacilityKind, Pool, PricePackage, Selection } from "@/types";
import { addDays } from "./dates.ts";

/** The public pool is booked by the person (walk-in) or as a whole (exclusive). */
export type Way = "walk_in" | "exclusive";

/** What the booking screens edit. Converted to a Selection once it is complete. */
export interface Draft {
  date: string;
  way: Way;
  nights: number;
  periodId: string;
  packageId: string;
  startTime: string;
  extraHours: number;
  adults: number;
  children: number;
  toddlers: number;
  addonIds: string[];
  cottages: number;
  promoCode: string;
}

export const EMPTY_DRAFT: Draft = {
  date: "",
  way: "walk_in",
  nights: 1,
  periodId: "",
  packageId: "",
  startTime: "",
  extraHours: 0,
  adults: 2,
  children: 0,
  toddlers: 0,
  addonIds: [],
  cottages: 0,
  promoCode: "",
};

/** True when the booking reserves the whole facility through a package. */
export const usesPackage = (kind: FacilityKind, way: Way) => kind === "private_pool" || kind === "event_area" || (kind === "public_pool" && way === "exclusive");
/** True for a walk-in visit, the only booking with entrance and cottage fees. */
export const isWalkIn = (kind: FacilityKind, way: Way) => kind === "public_pool" && way === "walk_in";

/** Minutes the guest will use the facility, or null while no package is chosen. */
export function draftMinutes(draft: Draft, packages: PricePackage[]): number | null {
  const pack = packages.find((p) => p.id === draft.packageId);
  if (!pack) return null;
  // A whole-day package already covers every hour.
  return pack.duration_minutes === 1440 ? 1440 : pack.duration_minutes + draft.extraHours * 60;
}

export function scheduleComplete(facility: Pool, draft: Draft): boolean {
  if (!draft.date) return false;
  if (isWalkIn(facility.kind, draft.way)) return Boolean(draft.periodId);
  if (facility.kind === "room") return draft.nights >= 1;
  return Boolean(draft.packageId && draft.startTime);
}

/** The payload for quotes and bookings, or null while something is missing. Never contains prices. */
export function toSelection(facility: Pool, draft: Draft): Selection | null {
  if (!scheduleComplete(facility, draft) || draft.adults < 1) return null;
  const s: Selection = { date: draft.date, adults: draft.adults };
  if (draft.children) s.children = draft.children;
  if (draft.toddlers) s.toddlers = draft.toddlers;
  if (isWalkIn(facility.kind, draft.way)) {
    s.period_id = draft.periodId;
    if (draft.cottages) s.cottages = draft.cottages;
  }
  if (facility.kind === "room") s.end_date = addDays(draft.date, draft.nights);
  if (usesPackage(facility.kind, draft.way)) {
    s.package_id = draft.packageId;
    s.start_time = draft.startTime;
    if (draft.extraHours) s.extra_hours = draft.extraHours;
  }
  if (draft.addonIds.length) s.addon_ids = draft.addonIds;
  if (draft.promoCode) s.promo_code = draft.promoCode;
  return s;
}

/** Rebuilds the editable draft from a stored selection (used when staff edit a booking). */
export function fromSelection(s: Partial<Selection>): Draft {
  const nights = s.date && s.end_date ? Math.max(1, Math.round((Date.parse(s.end_date) - Date.parse(s.date)) / 86_400_000)) : 1;
  return {
    date: s.date ?? "",
    way: s.package_id ? "exclusive" : "walk_in",
    nights,
    periodId: s.period_id ?? "",
    packageId: s.package_id ?? "",
    startTime: (s.start_time ?? "").slice(0, 5),
    extraHours: Number(s.extra_hours ?? 0),
    adults: Number(s.adults ?? 1),
    children: Number(s.children ?? 0),
    toddlers: Number(s.toddlers ?? 0),
    addonIds: s.addon_ids ?? [],
    cottages: Number(s.cottages ?? 0),
    promoCode: s.promo_code ?? "",
  };
}
