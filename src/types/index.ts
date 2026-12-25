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
  | "settings.manage"
  | "checkin.manage";

export type BookingStatus =
  | "pending"
  | "awaiting_payment"
  | "payment_verification"
  | "confirmed"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "rejected"
  | "no_show"
  | "expired";

export type PaymentStatus = "pending" | "verified" | "rejected";
export type PaymentMethod = "gcash" | "maya" | "cash" | "bank_transfer" | "other";
export type PaymentKind = "reservation_fee" | "partial" | "full" | "balance";
export type PaymentState = "paid" | "partial" | "under_review" | "unpaid" | "refunded" | "rejected";

export type FacilityKind = "public_pool" | "private_pool" | "room" | "event_area" | "fishpond" | "parking";

/** A resort facility. The table is still called "pools" for compatibility with existing data. */
export interface Pool {
  id: string;
  slug: string;
  name: string;
  kind: FacilityKind;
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
  deposit_percent: number | null;
  child_price: number | null;
  free_child_age: number;
  included_guests: number | null;
  extra_guest_price: number;
  extra_hour_price: number;
  max_extra_hours: number;
  slot_interval_minutes: number;
  check_in_time: string;
  check_out_time: string;
  max_nights: number;
  highlights: string[];
  /** Cottages are rented by walk-in guests of the public pool only. */
  cottage_price: number;
  cottage_count: number;
}

export interface PricePackage {
  id: string;
  pool_id: string;
  name: string;
  description: string;
  /** 1440 means the whole opening day. */
  duration_minutes: number;
  price: number;
  min_guests: number | null;
  max_guests: number | null;
  is_active: boolean;
  sort_order: number;
}

export interface FacilityAddon {
  id: string;
  pool_id: string;
  name: string;
  description: string;
  price: number;
  is_active: boolean;
  sort_order: number;
}

export interface Promotion {
  id: string;
  name: string;
  description: string;
  code: string | null;
  pool_id: string | null;
  kind: "percent" | "amount";
  value: number;
  min_subtotal: number;
  start_date: string | null;
  end_date: string | null;
  days_of_week: number[] | null;
  max_uses: number | null;
  is_active: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  link: string | null;
  starts_on: string | null;
  ends_on: string | null;
  is_active: boolean;
  sort_order: number;
}

export interface Testimonial {
  id: string;
  author: string;
  quote: string;
  detail: string;
  is_placeholder: boolean;
  is_active: boolean;
  sort_order: number;
}

export interface Faq {
  id: string;
  question: string;
  answer: string;
  is_active: boolean;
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
  pool_id: string | null;
  kind: "whole_day" | "slot";
  start_time: string;
  end_time: string;
  capacity: number | null;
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
  video_url: string | null;
  is_concept: boolean;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
}

export type DayStatus = "available" | "limited" | "full" | "closed" | "past";

/** One day of a facility's public calendar. Never contains customer data. */
export interface CalendarDay {
  day: string;
  status: DayStatus;
  remaining: number | null;
}

export interface SessionOption {
  period_id: string;
  name: string;
  start_at: string;
  end_at: string;
  capacity: number;
  remaining: number;
  status: string;
}

export interface SlotOption {
  start_at: string;
  end_at: string;
  status: string;
}

export interface DayOptions {
  open: boolean;
  open_at: string | null;
  close_at: string | null;
  note: string | null;
  sessions: SessionOption[] | null;
  slots: SlotOption[] | null;
}

/** What the guest picked. Prices are never part of it: the database calculates them. */
export interface Selection {
  date: string;
  end_date?: string;
  period_id?: string;
  package_id?: string;
  start_time?: string;
  extra_hours?: number;
  adults: number;
  children?: number;
  toddlers?: number;
  addon_ids?: string[];
  cottages?: number;
  promo_code?: string;
}

export interface QuoteItem {
  description: string;
  quantity: number;
  unit_price: number;
  amount: number;
}

export interface Quote {
  kind: FacilityKind;
  date: string;
  end_date: string | null;
  start_at: string;
  end_at: string;
  label: string;
  guests: number;
  items: QuoteItem[];
  subtotal: number;
  discount: number;
  total: number;
  promo_name: string | null;
  promo_code: string | null;
  deposit_percent: number;
  deposit: number;
  balance: number;
  available: boolean;
  unavailable_reason?: string;
}

export interface GuestBooking {
  id: string;
  reference: string;
  status: BookingStatus;
  booking_date: string;
  end_date: string | null;
  start_at: string;
  end_at: string;
  guests: number;
  adults: number;
  children: number;
  toddlers: number;
  pool: { name: string; slug: string; image: string | null; kind: FacilityKind };
  period: string;
  event_type: string | null;
  setup_requirements: string;
  subtotal: number;
  discount: number;
  promo_code: string | null;
  items: QuoteItem[];
  checkin_token: string | null;
  checked_in_at: string | null;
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
  customer_email: string | null;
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
