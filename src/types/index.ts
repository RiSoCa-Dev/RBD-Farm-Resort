export type AppRole = "super_admin" | "manager" | "receptionist" | "cashier" | "staff";

export type PermissionKey =
  | "dashboard.view"
  | "bookings.view"
  | "bookings.manage"
  | "bookings.approve"
  | "calendar.view"
  | "pools.manage"
  | "maintenance.manage"
  | "customers.view"
  | "customers.manage"
  | "customers.export"
  | "payments.view"
  | "payments.record"
  | "payments.verify"
  | "refunds.manage"
  | "expenses.view"
  | "expenses.manage"
  | "expenses.void"
  | "reports.view"
  | "reports.financial"
  | "employees.view"
  | "employees.manage"
  | "content.manage"
  | "notifications.view"
  | "users.manage"
  | "audit.view"
  | "settings.manage";

export type BookingStatus =
  | "pending"
  | "awaiting_payment"
  | "payment_verification"
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "rejected"
  | "no_show";

export type PaymentStatus = "pending" | "verified" | "rejected";
export type PaymentMethod = "gcash" | "cash" | "bank_transfer" | "other";
export type PaymentKind = "reservation_fee" | "partial" | "full" | "balance";
export type PaymentState = "paid" | "partial" | "under_review" | "unpaid";

export interface Pool {
  id: string;
  slug: string;
  name: string;
  short_description: string;
  description: string;
  capacity_min: number;
  capacity_max: number;
  depth_label: string;
  base_price: number;
  main_image_url: string | null;
  is_active: boolean;
  is_published: boolean;
  is_archived: boolean;
  sort_order: number;
}

export interface PoolImage {
  id: string;
  pool_id: string;
  image_url: string;
  caption: string | null;
  sort_order: number;
}

export interface Amenity {
  id: string;
  name: string;
  description: string;
  icon: string;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface BookingPeriod {
  id: string;
  name: string;
  kind: "whole_day" | "slot";
  start_time: string;
  end_time: string;
  is_active: boolean;
  sort_order: number;
}

export interface GalleryAlbum {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
}

export interface GalleryImage {
  id: string;
  album_id: string | null;
  image_url: string;
  caption: string;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface AvailabilityCell {
  pool_id: string;
  booking_date: string;
  period_id: string;
  status: "available" | "booked" | "maintenance" | "past";
}

export interface GuestBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  booking_date: string;
  start_at: string;
  end_at: string;
  guests: number;
  pool: { name: string; slug: string; image: string | null };
  period: string;
  total_amount: number;
  reservation_fee: number;
  net_paid: number;
  pending_amount: number;
  balance_due: number;
  payment_state: PaymentState;
  hold_expires_at: string | null;
  preferred_payment_method: PaymentMethod | null;
  special_requests: string;
  customer_name: string;
  customer_email: string;
  customer_mobile: string;
  cancellation_requested_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  payments: {
    reference: string;
    amount: number;
    method: PaymentMethod;
    kind: PaymentKind;
    status: PaymentStatus;
    paid_at: string;
    review_note: string | null;
    receipt_number: string | null;
  }[];
  refunds: { amount: number; processed_at: string }[];
  history: { status: BookingStatus; at: string }[];
}
