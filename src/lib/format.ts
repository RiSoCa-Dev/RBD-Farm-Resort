import type { BookingStatus, PaymentMethod, PaymentKind, PaymentState, PaymentStatus } from "@/types";

export const RESORT_TZ = "Asia/Manila";

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const pesoWholeFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/** Formats a peso amount. Accepts numbers or numeric strings from PostgreSQL. */
export function peso(value: number | string | null | undefined, opts: { whole?: boolean } = {}): string {
  const n = typeof value === "string" ? Number(value) : (value ?? 0);
  if (!Number.isFinite(n)) return "₱0.00";
  if (opts.whole && Number.isInteger(n)) return pesoWholeFormatter.format(n);
  return pesoFormatter.format(n);
}

export function formatDate(value: string | Date | null | undefined, style: "short" | "long" | "medium" = "medium"): string {
  if (!value) return "—";
  // Plain dates (YYYY-MM-DD) are calendar dates: format them without a timezone shift.
  const date = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+08:00`) : new Date(value);
  const options: Intl.DateTimeFormatOptions =
    style === "long"
      ? { weekday: "long", month: "long", day: "numeric", year: "numeric" }
      : style === "short"
        ? { month: "short", day: "numeric" }
        : { month: "short", day: "numeric", year: "numeric" };
  return new Intl.DateTimeFormat("en-PH", { ...options, timeZone: RESORT_TZ }).format(date);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: RESORT_TZ,
  }).format(new Date(value));
}

export function formatTime(value: string): string {
  // "07:00:00" -> "7:00 AM"
  const [h, m] = value.split(":").map(Number);
  if (h === 0 && m === 0) return "12:00 MN";
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Clock time of a timestamp at the resort, e.g. "9:00 AM". */
export function formatClock(value: string): string {
  return new Intl.DateTimeFormat("en-PH", { hour: "numeric", minute: "2-digit", timeZone: RESORT_TZ }).format(new Date(value)).replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
}

/** 180 -> "3 hours", 90 -> "1.5 hours" */
/** 1440 minutes is the resort's way to say the whole opening day. */
export function formatDuration(minutes: number): string {
  if (minutes === 1440) return "Whole day";
  const h = minutes / 60;
  return `${Number.isInteger(h) ? h : h.toFixed(1)} ${h === 1 ? "hour" : "hours"}`;
}

export const BOOKING_STATUS: Record<BookingStatus, { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "amber" },
  awaiting_payment: { label: "Awaiting payment", tone: "amber" },
  payment_verification: { label: "Checking payment", tone: "sky" },
  confirmed: { label: "Confirmed", tone: "blue" },
  checked_in: { label: "Checked in", tone: "green" },
  completed: { label: "Completed", tone: "slate" },
  cancelled: { label: "Cancelled", tone: "red" },
  rejected: { label: "Rejected", tone: "red" },
  no_show: { label: "No-show", tone: "red" },
  expired: { label: "Expired", tone: "slate" },
};

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; tone: Tone }> = {
  pending: { label: "For verification", tone: "amber" },
  verified: { label: "Verified", tone: "green" },
  rejected: { label: "Rejected", tone: "red" },
};

export const PAYMENT_STATE: Record<PaymentState, { label: string; tone: Tone }> = {
  paid: { label: "Fully paid", tone: "green" },
  partial: { label: "Partially paid", tone: "blue" },
  under_review: { label: "Under review", tone: "amber" },
  unpaid: { label: "Unpaid", tone: "slate" },
  refunded: { label: "Refunded", tone: "slate" },
  rejected: { label: "Rejected", tone: "red" },
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  gcash: "GCash",
  maya: "Maya",
  cash: "Cash",
  bank_transfer: "Bank transfer",
  other: "Other",
};

export const PAYMENT_KIND: Record<PaymentKind, string> = {
  reservation_fee: "Deposit",
  partial: "Partial payment",
  full: "Full payment",
  balance: "Remaining balance",
};

export type Tone = "blue" | "sky" | "green" | "amber" | "red" | "slate" | "gold";

export const ACTIVE_BOOKING_STATUSES: BookingStatus[] = [
  "pending",
  "awaiting_payment",
  "payment_verification",
  "confirmed",
  "checked_in",
];
