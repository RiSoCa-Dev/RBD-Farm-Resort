import type { Metadata } from "next";
import { BookingWizard } from "@/components/booking/booking-wizard";
import { getBookablePeriods, getPublishedPools } from "@/server/public-data";
import { gcashReady, getPublicSettings } from "@/lib/settings";
import { getSessionUser } from "@/lib/auth";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Book a Pool", description: "Reserve a private pool at RBD Farms." };

export default async function BookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const [pools, periods, settings, user] = await Promise.all([getPublishedPools(), getBookablePeriods(), getPublicSettings(), getSessionUser()]);
  return (
    <div className="bg-gradient-to-b from-pale to-white">
      <div className="container-page py-10 sm:py-14">
        <p className="eyebrow">Online reservation</p>
        <h1 className="sr-only">Book a pool</h1>
        <div className="mt-6">
          <BookingWizard
            pools={pools}
            periods={periods}
            reservationFee={settings.reservationFee}
            feeRefundable={settings.feeRefundable}
            holdHours={settings.holdHours}
            paymentMethods={settings.paymentMethods}
            gcashReady={gcashReady(settings)}
            terms={settings.terms}
            initial={{ poolId: firstParam(sp.pool), date: firstParam(sp.date), periodId: firstParam(sp.period) }}
            prefill={{ fullName: user && !user.isStaff ? user.fullName : "", email: user && !user.isStaff ? user.email : "" }}
          />
        </div>
      </div>
    </div>
  );
}
