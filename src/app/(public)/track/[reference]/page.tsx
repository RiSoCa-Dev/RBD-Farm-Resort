import type { Metadata } from "next";
import { BookingView } from "@/components/booking/booking-view";
import { LookupForm } from "@/components/booking/lookup-form";
import { createClient } from "@/lib/supabase/server";
import { readGuestProof } from "@/lib/guest-access";
import { gcashReady, getPublicSettings } from "@/lib/settings";
import { getSessionUser } from "@/lib/auth";
import { firstParam } from "@/lib/utils";
import type { GuestBooking } from "@/types";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };

export default async function TrackBookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ reference: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ reference: raw }, sp] = await Promise.all([params, searchParams]);
  const reference = raw.toUpperCase();
  const token = firstParam(sp.t);
  const supabase = await createClient();

  // Access proof: private token link, a verified lookup cookie, or a signed-in owner.
  let email: string | null = null;
  if (!token) {
    const proof = await readGuestProof(reference);
    email = proof?.email ?? null;
    if (!email) {
      const user = await getSessionUser();
      if (user) {
        const { data } = await supabase.from("bookings").select("reference, customers(email)").eq("reference", reference).maybeSingle();
        const owner = data as unknown as { customers: { email: string } | null } | null;
        email = owner?.customers?.email ?? null;
      }
    }
  }

  let booking: GuestBooking | null = null;
  if (token || email) {
    const { data } = await supabase.rpc("get_guest_booking", { p_reference: reference, p_email: email, p_token: token ?? null });
    booking = (data as GuestBooking | null) ?? null;
  }

  if (!booking) {
    return (
      <div className="container-page grid min-h-[60vh] place-items-center py-16">
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-8 shadow-lift">
          <h1 className="text-2xl font-semibold text-navy">Confirm it&apos;s you</h1>
          <p className="mt-2 text-sm text-slate">Enter the email used for booking {reference} to view it.</p>
          <div className="mt-6">
            <LookupForm reference={reference} />
          </div>
        </div>
      </div>
    );
  }

  const settings = await getPublicSettings();
  return (
    <div className="bg-gradient-to-b from-pale to-white">
      <div className="container-page py-10">
        <BookingView booking={booking} settings={settings} token={token} isNew={firstParam(sp.new) === "1"} gcashReady={gcashReady(settings)} />
      </div>
    </div>
  );
}
