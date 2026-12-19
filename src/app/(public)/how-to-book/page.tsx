import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { PageHero, Section } from "@/components/public/section";
import { HowToBookSteps } from "@/components/public/how-to-book-steps";
import { Button } from "@/components/ui/button";
import { getPublicSettings } from "@/lib/settings";
import { peso } from "@/lib/format";

export const metadata: Metadata = { title: "How to Book", description: "Step-by-step guide to reserving a pool at RBD Farms." };

export default async function HowToBookPage() {
  const s = await getPublicSettings();
  return (
    <>
      <PageHero eyebrow="How to book" title="Booking made simple" description={s.bookingInfo || undefined} />
      <div className="container-page py-12">
        <HowToBookSteps />
      </div>
      <Section tone="pale" title="Good to know">
        <div className="mx-auto grid max-w-4xl gap-5 md:grid-cols-2">
          <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-soft">
            <h3 className="font-sans text-lg font-semibold text-navy">Reservation fee</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate">
              {s.reservationFee > 0
                ? `A ${peso(s.reservationFee, { whole: true })} reservation fee secures your date and is deducted from your total. It is ${s.feeRefundable ? "refundable under our cancellation policy" : "non-refundable"}.`
                : "No reservation fee is currently required."}
            </p>
          </div>
          <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-soft">
            <h3 className="font-sans text-lg font-semibold text-navy">Payment window</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate">
              Unpaid reservations are held for {s.holdHours} hours. Upload your proof of payment within that time to keep your date.
            </p>
          </div>
          <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-soft">
            <h3 className="font-sans text-lg font-semibold text-navy">Payment methods</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate">
              {s.paymentMethods.includes("gcash") ? "GCash (upload a screenshot of your payment). " : ""}
              {s.paymentMethods.includes("cash") ? "Cash at the resort for remaining balances." : ""}
            </p>
          </div>
          <div className="rounded-[var(--radius-card)] bg-white p-6 shadow-soft">
            <h3 className="font-sans text-lg font-semibold text-navy">Track anytime</h3>
            <p className="mt-2 text-sm leading-relaxed text-slate">
              Use your booking reference and email on the <Link className="text-royal underline" href="/track">Track booking</Link> page to see your status and balance.
            </p>
          </div>
        </div>
        <div className="mt-10 text-center">
          <Button asChild variant="book" size="lg">
            <Link href="/book">
              <CalendarCheck /> Book now
            </Link>
          </Button>
        </div>
      </Section>
    </>
  );
}
