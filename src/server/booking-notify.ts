import "server-only";
import { sendBookingUpdate, type BookingEmailKind } from "@/lib/email";
import { getPublicSettings } from "@/lib/settings";
import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export async function bookingStatus(db: Db, id: string): Promise<string | null> {
  const { data } = await db.from("bookings").select("status").eq("id", id).maybeSingle();
  return (data?.status as string | undefined) ?? null;
}

/** Emails the guest about a status change. A mail problem never undoes the change itself; the outcome is logged. */
export async function notifyGuest(db: Db, bookingId: string, kind: BookingEmailKind, note?: string): Promise<"sent" | "failed" | "skipped"> {
  try {
    const [{ data }, { data: balance }, settings] = await Promise.all([
      db.from("bookings").select("id, reference, booking_date, schedule_label, contact_name, customers(full_name, email), pools(name), booking_periods(name)").eq("id", bookingId).maybeSingle(),
      db.from("booking_balances").select("balance_due").eq("booking_id", bookingId).maybeSingle(),
      getPublicSettings(),
    ]);
    if (!data) return "skipped";
    const b = data as unknown as { id: string; reference: string; booking_date: string; schedule_label: string | null; contact_name: string | null; customers: { full_name: string; email: string | null }; pools: { name: string }; booking_periods: { name: string } | null };
    return await sendBookingUpdate(
      kind,
      {
        id: b.id,
        reference: b.reference,
        guest: b.contact_name ?? b.customers.full_name,
        email: b.customers.email,
        facility: b.pools.name,
        schedule: b.schedule_label ?? b.booking_periods?.name ?? "",
        date: b.booking_date,
        balance: balance ? Number(balance.balance_due) : undefined,
      },
      settings.name,
      note,
    );
  } catch {
    return "failed";
  }
}
