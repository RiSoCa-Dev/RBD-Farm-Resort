import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

export interface PayAccount {
  account_name: string;
  account_number: string;
  qr_image_url: string | null;
}

export interface PublicSettings {
  name: string;
  tagline: string;
  logoUrl: string | null;
  address: string;
  mapUrl: string;
  phone: string;
  email: string;
  social: { facebook: string; instagram: string; tiktok: string };
  operatingHours: string;
  footerText: string;
  heroHeading: string;
  heroDescription: string;
  bookingInfo: string;
  terms: string;
  cancellationPolicy: string;
  depositPercent: number;
  feeRefundable: boolean;
  holdHours: number;
  cashHoldHours: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  paymentMethods: string[];
  allowFullPayment: boolean;
  gcash: PayAccount;
  maya: PayAccount;
  bank: PayAccount & { bank_name: string };
  paymentNote: string;
  provisionalRates: boolean;
  mapCoordinates: { lat: number | null; lng: number | null };
  allowCustomerCancellation: boolean;
  cancellationCutoffHours: number;
  timezone: string;
  currency: string;
}

export const DEFAULT_SETTINGS: PublicSettings = {
  name: "RBD Farm and Resort",
  tagline: "Relax. Breathe. Discover.",
  logoUrl: null,
  address: "",
  mapUrl: "",
  phone: "",
  email: "",
  social: { facebook: "", instagram: "", tiktok: "" },
  operatingHours: "",
  footerText: "",
  heroHeading: "Your escape into nature.",
  heroDescription: "Swim. Relax. Celebrate. Create memories.",
  bookingInfo: "",
  terms: "",
  cancellationPolicy: "",
  depositPercent: 30,
  feeRefundable: false,
  holdHours: 24,
  cashHoldHours: 24,
  minNoticeHours: 2,
  maxAdvanceDays: 180,
  paymentMethods: ["gcash", "cash"],
  allowFullPayment: true,
  gcash: { account_name: "", account_number: "", qr_image_url: null },
  maya: { account_name: "", account_number: "", qr_image_url: null },
  bank: { bank_name: "", account_name: "", account_number: "", qr_image_url: null },
  paymentNote: "",
  provisionalRates: true,
  mapCoordinates: { lat: null, lng: null },
  allowCustomerCancellation: true,
  cancellationCutoffHours: 48,
  timezone: "Asia/Manila",
  currency: "PHP",
};

const MAP: Record<string, keyof PublicSettings> = {
  "resort.name": "name",
  "resort.tagline": "tagline",
  "resort.logo_url": "logoUrl",
  "resort.address": "address",
  "resort.map_url": "mapUrl",
  "resort.phone": "phone",
  "resort.email": "email",
  "resort.social": "social",
  "resort.operating_hours": "operatingHours",
  "resort.footer_text": "footerText",
  "hero.heading": "heroHeading",
  "hero.description": "heroDescription",
  "booking.info": "bookingInfo",
  "booking.terms": "terms",
  "booking.cancellation_policy": "cancellationPolicy",
  "booking.deposit_percent": "depositPercent",
  "booking.fee_refundable": "feeRefundable",
  "booking.hold_hours": "holdHours",
  "booking.cash_hold_hours": "cashHoldHours",
  "booking.min_notice_hours": "minNoticeHours",
  "booking.max_advance_days": "maxAdvanceDays",
  "booking.payment_methods": "paymentMethods",
  "booking.allow_full_payment": "allowFullPayment",
  "booking.gcash": "gcash",
  "booking.maya": "maya",
  "booking.bank": "bank",
  "booking.payment_note": "paymentNote",
  "pricing.provisional": "provisionalRates",
  "resort.map_coordinates": "mapCoordinates",
  "booking.allow_customer_cancellation": "allowCustomerCancellation",
  "booking.cancellation_cutoff_hours": "cancellationCutoffHours",
  "system.timezone": "timezone",
  "system.currency": "currency",
};

/** Public website settings, read through RLS (only is_public keys are visible). */
export const getPublicSettings = cache(async (): Promise<PublicSettings> => {
  await connection(); // always render per request: content and permissions come from the database
  if (!isSupabaseConfigured()) return DEFAULT_SETTINGS;
  const supabase = await createClient();
  const { data } = await supabase.from("website_settings").select("key, value").eq("is_public", true);
  const settings: PublicSettings = { ...DEFAULT_SETTINGS };
  const target = settings as unknown as Record<string, unknown>;
  for (const row of (data ?? []) as { key: string; value: unknown }[]) {
    const field = MAP[row.key];
    if (!field) continue;
    const fallback = DEFAULT_SETTINGS[field];
    if (row.value === null || row.value === undefined) {
      target[field] = typeof fallback === "string" ? "" : fallback;
    } else if (typeof fallback === "number") {
      const n = Number(row.value);
      target[field] = Number.isFinite(n) ? n : fallback;
    } else {
      target[field] = row.value;
    }
  }
  return settings;
});

const accountReady = (a: PayAccount | undefined) => Boolean(a?.account_name && a?.account_number);

export type OnlineMethod = "gcash" | "maya" | "bank_transfer";

/** The receiving account shown for an online method, or null when it isn't set up. */
export function payAccount(s: PublicSettings, method: OnlineMethod): (PayAccount & { bank_name?: string }) | null {
  const account = method === "gcash" ? s.gcash : method === "maya" ? s.maya : s.bank;
  return accountReady(account) ? account : null;
}

/** Payment methods a guest can really use: enabled in Settings and, for transfers, with an account to send to. */
export function availableMethods(s: PublicSettings): ("gcash" | "maya" | "bank_transfer" | "cash")[] {
  return (["gcash", "maya", "bank_transfer", "cash"] as const).filter((m) => s.paymentMethods.includes(m) && (m === "cash" || payAccount(s, m)));
}
