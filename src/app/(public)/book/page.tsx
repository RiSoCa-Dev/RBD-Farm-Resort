import type { Metadata } from "next";
import { BookingWizard } from "@/components/booking/booking-wizard";
import { getSessionUser } from "@/lib/auth";
import { addDays, isIsoDate, resortToday } from "@/lib/dates";
import { isBookable } from "@/lib/facilities";
import { availableMethods, getPublicSettings } from "@/lib/settings";
import { firstParam } from "@/lib/utils";
import { getCatalog } from "@/server/public-data";

export const metadata: Metadata = {
  title: "Book your visit",
  description: "Check live availability and reserve a swim, the private pool, the room or the event area. No account needed.",
  alternates: { canonical: "/book" },
};

export default async function BookPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const [catalog, s, user] = await Promise.all([getCatalog(), getPublicSettings(), getSessionUser()]);
  const guest = user && !user.isStaff ? user : null;
  const date = firstParam(sp.date);
  const lastDay = addDays(resortToday(), s.maxAdvanceDays);
  return (
    <div className="container-page py-6 sm:py-12">
      <h1 className="sr-only">Book your visit</h1>
      <BookingWizard
        facilities={catalog.facilities.filter(isBookable)}
        packages={catalog.packages}
        addons={catalog.addons}
        methods={availableMethods(s)}
        depositPercent={s.depositPercent}
        feeRefundable={s.feeRefundable}
        holdHours={s.holdHours}
        cashHoldHours={s.cashHoldHours}
        lastDay={lastDay}
        provisional={s.provisionalRates}
        initial={{ facility: firstParam(sp.facility), way: firstParam(sp.way) === "exclusive" ? "exclusive" : firstParam(sp.way) === "walk_in" ? "walk_in" : undefined, date: isIsoDate(date) && date >= resortToday() && date <= lastDay ? date : undefined, packageId: firstParam(sp.package) }}
        prefill={{ fullName: guest?.fullName ?? "", email: guest?.email ?? "" }}
      />
    </div>
  );
}
