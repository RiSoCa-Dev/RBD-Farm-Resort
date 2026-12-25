import type { Metadata } from "next";
import QRCode from "qrcode";
import { BookingView } from "@/components/booking/booking-view";
import { LookupForm } from "@/components/booking/lookup-form";
import type { VoucherData } from "@/components/booking/voucher";
import type { PayTarget } from "@/components/booking/payment-upload-form";
import { accessCodeFor, formatCode } from "@/lib/access-code";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env";
import { readGuestProof } from "@/lib/guest-access";
import { BOOKING_STATUS, formatDate, peso } from "@/lib/format";
import { availableMethods, getPublicSettings, payAccount } from "@/lib/settings";
import { getSessionUser } from "@/lib/auth";
import { firstParam } from "@/lib/utils";
import type { GuestBooking } from "@/types";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function BookingPage({ params, searchParams }: { params: Promise<{ reference: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ reference: raw }, sp] = await Promise.all([params, searchParams]);
  const reference = raw.toUpperCase();
  const token = firstParam(sp.t);
  const supabase = await createClient();

  // Access proof: the private link, a verified lookup cookie, or the signed-in owner.
  const proof = token ? { reference, token } : await readGuestProof(reference);
  let booking: GuestBooking | null = null;
  if (proof) {
    const p = proof as { email?: string; code?: string; token?: string };
    const { data } = await supabase.rpc("get_guest_booking", { p_reference: reference, p_email: p.email ?? null, p_token: p.token ?? null, p_code: p.code ?? null });
    booking = (data as GuestBooking | null) ?? null;
  } else if (await getSessionUser()) {
    const { data } = await supabase.rpc("get_guest_booking", { p_reference: reference });
    booking = (data as GuestBooking | null) ?? null;
  }

  if (!booking) {
    return (
      <div className="container-page grid min-h-[70vh] place-items-center py-10">
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-lift sm:p-8">
          <h1 className="text-3xl text-forest">Open your booking</h1>
          <p className="mt-2 text-slate">Enter the verification code for {reference}.</p>
          <div className="mt-6">
            <LookupForm reference={reference} />
          </div>
        </div>
      </div>
    );
  }

  const settings = await getPublicSettings();
  const confirmed = ["confirmed", "checked_in", "completed"].includes(booking.status);
  const code = token ? accessCodeFor(token) : (proof as { code?: string } | null)?.code;
  const party = [
    `${booking.adults || booking.guests} ${booking.pool.kind === "event_area" ? "expected" : booking.adults === 1 ? "adult" : "adults"}`,
    booking.children ? `${booking.children} ${booking.children === 1 ? "child" : "children"}` : "",
    booking.toddlers ? `${booking.toddlers} small ${booking.toddlers === 1 ? "child" : "children"}` : "",
  ].filter(Boolean);
  const voucher: VoucherData = {
    reference: booking.reference,
    code: code ? formatCode(code) : null,
    resort: settings.name,
    facility: booking.pool.name,
    date: booking.end_date && booking.end_date !== booking.booking_date ? `${formatDate(booking.booking_date, "short")} to ${formatDate(booking.end_date)}` : formatDate(booking.booking_date),
    schedule: booking.period,
    guests: party.join(", "),
    guest: booking.customer_name,
    status: BOOKING_STATUS[booking.status].label,
    confirmed,
    total: peso(booking.total_amount),
    balance: peso(booking.balance_due),
    qr: booking.checkin_token
      ? await QRCode.toDataURL(`${publicEnv.siteUrl}/admin/check-in?c=${booking.checkin_token}`, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#0A1713", light: "#FFFFFF" } })
      : null,
    startAt: booking.start_at,
    endAt: booking.end_at,
    place: settings.address,
    url: `${publicEnv.siteUrl}/my-bookings/${booking.reference}`,
  };
  const payTargets = availableMethods(settings).flatMap((m): PayTarget[] => {
    if (m === "cash") return [];
    const a = payAccount(settings, m);
    return a ? [{ method: m, ...a }] : [];
  });

  return (
    <div className="container-page py-6 sm:py-10">
      <BookingView booking={booking} settings={settings} token={token} isNew={firstParam(sp.new) === "1"} voucher={voucher} payTargets={payTargets} />
    </div>
  );
}
