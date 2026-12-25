import type { FacilityKind, Pool, PricePackage, Selection } from "@/types";
import { addDays } from "./dates.ts";

/** What the booking screens edit. Converted to a Selection once it is complete. */
export interface Draft {
  date: string;
  nights: number;
  periodId: string;
  packageId: string;
  startTime: string;
  extraHours: number;
  adults: number;
  children: number;
  toddlers: number;
  addonIds: string[];
  promoCode: string;
}

export const EMPTY_DRAFT: Draft = {
  date: "",
  nights: 1,
  periodId: "",
  packageId: "",
  startTime: "",
  extraHours: 0,
  adults: 2,
  children: 0,
  toddlers: 0,
  addonIds: [],
  promoCode: "",
};

export const needsStartTime = (kind: FacilityKind) => kind === "private_pool" || kind === "event_area";

/** Minutes the guest will use the facility, or null while no package is chosen. */
export function draftMinutes(draft: Draft, packages: PricePackage[]): number | null {
  const pack = packages.find((p) => p.id === draft.packageId);
  return pack ? pack.duration_minutes + draft.extraHours * 60 : null;
}

export function scheduleComplete(facility: Pool, draft: Draft): boolean {
  if (!draft.date) return false;
  if (facility.kind === "public_pool") return Boolean(draft.periodId);
  if (facility.kind === "room") return draft.nights >= 1;
  return Boolean(draft.packageId && draft.startTime);
}

/** The payload for quotes and bookings, or null while something is missing. Never contains prices. */
export function toSelection(facility: Pool, draft: Draft): Selection | null {
  if (!scheduleComplete(facility, draft) || draft.adults < 1) return null;
  const s: Selection = { date: draft.date, adults: draft.adults };
  if (draft.children) s.children = draft.children;
  if (draft.toddlers) s.toddlers = draft.toddlers;
  if (facility.kind === "public_pool") s.period_id = draft.periodId;
  if (facility.kind === "room") s.end_date = addDays(draft.date, draft.nights);
  if (needsStartTime(facility.kind)) {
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
    nights,
    periodId: s.period_id ?? "",
    packageId: s.package_id ?? "",
    startTime: (s.start_time ?? "").slice(0, 5),
    extraHours: Number(s.extra_hours ?? 0),
    adults: Number(s.adults ?? 1),
    children: Number(s.children ?? 0),
    toddlers: Number(s.toddlers ?? 0),
    addonIds: s.addon_ids ?? [],
    promoCode: s.promo_code ?? "",
  };
}
