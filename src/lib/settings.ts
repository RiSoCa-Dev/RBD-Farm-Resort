import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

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
  heroImageUrl: string;
  bookingInfo: string;
  terms: string;
  cancellationPolicy: string;
  bookingMode: "whole_day" | "time_slot" | "both";
  reservationFee: number;
  feeRefundable: boolean;
  holdHours: number;
  minNoticeHours: number;
  maxAdvanceDays: number;
  paymentMethods: string[];
  allowFullPayment: boolean;
  gcash: { account_name: string; account_number: string; qr_image_url: string | null };
  allowCustomerCancellation: boolean;
  cancellationCutoffHours: number;
  timezone: string;
  currency: string;
}

export const DEFAULT_SETTINGS: PublicSettings = {
  name: "RBD Farms Resort & Leisure",
  tagline: "Private pools, open skies, and time together.",
  logoUrl: null,
  address: "",
  mapUrl: "",
  phone: "",
  email: "",
  social: { facebook: "", instagram: "", tiktok: "" },
  operatingHours: "",
  footerText: "",
  heroHeading: "Your Perfect Getaway Awaits",
  heroDescription: "Reserve a private pool for your family day, birthday or barkada weekend.",
  heroImageUrl: "/images/hero.svg",
  bookingInfo: "",
  terms: "",
  cancellationPolicy: "",
  bookingMode: "whole_day",
  reservationFee: 1000,
  feeRefundable: false,
  holdHours: 24,
  minNoticeHours: 2,
  maxAdvanceDays: 180,
  paymentMethods: ["gcash", "cash"],
  allowFullPayment: true,
  gcash: { account_name: "", account_number: "", qr_image_url: null },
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
  "hero.image_url": "heroImageUrl",
  "booking.info": "bookingInfo",
  "booking.terms": "terms",
  "booking.cancellation_policy": "cancellationPolicy",
  "booking.mode": "bookingMode",
  "booking.reservation_fee": "reservationFee",
  "booking.fee_refundable": "feeRefundable",
  "booking.hold_hours": "holdHours",
  "booking.min_notice_hours": "minNoticeHours",
  "booking.max_advance_days": "maxAdvanceDays",
  "booking.payment_methods": "paymentMethods",
  "booking.allow_full_payment": "allowFullPayment",
  "booking.gcash": "gcash",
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

export function gcashReady(s: PublicSettings): boolean {
  return Boolean(s.gcash?.account_name && s.gcash?.account_number);
}
