import "server-only";
import { createClient } from "@/lib/supabase/server";
import { POOL_COLUMNS, normalizePool, type BookingCatalog } from "@/server/public-data";
import type { BookingPeriod, BookingStatus, FacilityAddon, PaymentKind, PaymentMethod, PaymentState, PaymentStatus, Pool, PricePackage } from "@/types";

/** Removes characters that have meaning in PostgREST filter strings. */
export function sanitizeSearch(q: string | undefined): string {
  return (q ?? "").replace(/[,()%*\\:"'.]/g, " ").trim().slice(0, 80);
}

/** Every facility, including ones kept only for old bookings. */
export async function getAllPools(): Promise<Pool[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("pools").select(POOL_COLUMNS).order("sort_order").order("name");
  return ((data ?? []) as Pool[]).map(normalizePool);
}

/** The six facilities with their packages, extras and sessions, including anything turned off. */
export async function getStaffCatalog(): Promise<BookingCatalog> {
  const supabase = await createClient();
  const [pools, packages, addons, sessions] = await Promise.all([
    getAllPools(),
    supabase.from("price_packages").select("id, pool_id, name, description, duration_minutes, price, is_active, sort_order").order("sort_order"),
    supabase.from("facility_addons").select("id, pool_id, name, description, price, is_active, sort_order").order("sort_order"),
    supabase.from("booking_periods").select("id, pool_id, name, kind, start_time, end_time, capacity, is_active, sort_order").not("pool_id", "is", null).order("sort_order"),
  ]);
  return {
    facilities: pools.filter((p) => !p.is_archived),
    packages: ((packages.data ?? []) as PricePackage[]).map((p) => ({ ...p, price: Number(p.price) })),
    addons: ((addons.data ?? []) as FacilityAddon[]).map((a) => ({ ...a, price: Number(a.price) })),
    sessions: (sessions.data ?? []) as BookingPeriod[],
  };
}

export interface BookingListRow {
  id: string;
  reference: string;
  booking_date: string;
  end_date: string | null;
  status: BookingStatus;
  guests: number;
  total_amount: number;
  source: string;
  created_at: string;
  cancellation_requested_at: string | null;
  customers: { id: string; full_name: string; mobile: string; email: string | null } | null;
  pools: { name: string } | null;
  schedule_label: string | null;
  contact_name: string | null;
  booking_periods: { name: string } | null;
  balance?: { net_paid: number; balance_due: number; payment_state: PaymentState };
}

export interface BookingFilters {
  q?: string;
  status?: string;
  pool?: string;
  payment?: string;
  from?: string;
  to?: string;
  cancel?: string;
  page?: number;
  pageSize?: number;
}

export async function listBookings(f: BookingFilters) {
  const supabase = await createClient();
  const pageSize = f.pageSize ?? 25;
  const page = Math.max(1, f.page ?? 1);
  let query = supabase
    .from("bookings")
    .select(
      "id, reference, booking_date, end_date, status, guests, total_amount, source, created_at, cancellation_requested_at, schedule_label, contact_name, customers(id, full_name, mobile, email), pools(name), booking_periods(name)",
      { count: "exact" },
    );

  const q = sanitizeSearch(f.q);
  if (q) {
    const { data: customers } = await supabase
      .from("customers")
      .select("id")
      .or(`full_name.ilike.%${q}%,mobile.ilike.%${q.replace(/\s/g, "")}%,email.ilike.%${q}%`)
      .limit(200);
    const ids = (customers ?? []).map((c) => c.id as string);
    query = ids.length ? query.or(`reference.ilike.%${q}%,contact_name.ilike.%${q}%,customer_id.in.(${ids.join(",")})`) : query.or(`reference.ilike.%${q}%,contact_name.ilike.%${q}%`);
  }
  if (f.status) {
    if (f.status === "active") query = query.in("status", ["pending", "awaiting_payment", "payment_verification", "confirmed", "checked_in"]);
    else query = query.eq("status", f.status);
  }
  if (f.pool) query = query.eq("pool_id", f.pool);
  if (f.from) query = query.gte("booking_date", f.from);
  if (f.to) query = query.lte("booking_date", f.to);
  if (f.cancel === "requested") query = query.not("cancellation_requested_at", "is", null).in("status", ["pending", "awaiting_payment", "payment_verification", "confirmed"]);
  if (f.payment) {
    const { data: bal } = await supabase.from("booking_balances").select("booking_id").eq("payment_state", f.payment).limit(2000);
    const ids = (bal ?? []).map((b) => b.booking_id as string);
    query = query.in("id", ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]);
  }

  const { data, count, error } = await query
    .order("booking_date", { ascending: false })
    .order("created_at", { ascending: false })
    .range((page - 1) * pageSize, page * pageSize - 1);
  const rows = (data ?? []) as unknown as BookingListRow[];
  if (rows.length) {
    const { data: balances } = await supabase.from("booking_balances").select("booking_id, net_paid, balance_due, payment_state").in("booking_id", rows.map((r) => r.id));
    const map = new Map((balances ?? []).map((b) => [b.booking_id as string, b]));
    for (const r of rows) {
      const b = map.get(r.id);
      if (b) r.balance = { net_paid: Number(b.net_paid), balance_due: Number(b.balance_due), payment_state: b.payment_state as PaymentState };
    }
  }
  return { rows, count: count ?? 0, page, pageSize, error };
}

export interface PaymentRow {
  id: string;
  reference: string;
  amount: number;
  method: PaymentMethod;
  kind: PaymentKind;
  status: PaymentStatus;
  external_reference: string | null;
  paid_at: string;
  submitted_by_customer: boolean;
  notes: string;
  review_note: string | null;
  verified_at: string | null;
  created_at: string;
  verifier: { full_name: string } | null;
  recorder: { full_name: string } | null;
  receipts: { receipt_number: string } | { receipt_number: string }[] | null;
  payment_proofs: { id: string; storage_path: string; mime_type: string }[];
}

export const PAYMENT_SELECT =
  "id, reference, amount, method, kind, status, external_reference, paid_at, submitted_by_customer, notes, review_note, verified_at, created_at, verifier:profiles!payments_verified_by_fkey(full_name), recorder:profiles!payments_recorded_by_fkey(full_name), receipts(receipt_number), payment_proofs(id, storage_path, mime_type)";

export function receiptNumber(r: PaymentRow["receipts"]): string | null {
  if (!r) return null;
  return Array.isArray(r) ? (r[0]?.receipt_number ?? null) : r.receipt_number;
}
