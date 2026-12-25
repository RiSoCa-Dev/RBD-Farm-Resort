import type { Metadata } from "next";
import Link from "next/link";
import { HowToBookSteps } from "@/components/public/how-to-book-steps";
import { PageHero } from "@/components/public/section";
import { Button } from "@/components/ui/button";
import { PAYMENT_METHOD } from "@/lib/format";
import { availableMethods, getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "How booking works", description: "How to reserve at RBD Farm and Resort, pay the deposit and get your voucher.", alternates: { canonical: "/how-to-book" } };

export default async function HowToBookPage() {
  const s = await getPublicSettings();
  const methods = availableMethods(s).map((m) => (m === "cash" ? "in person at the resort" : `with ${PAYMENT_METHOD[m]}`));
  const facts = [
    ["Deposit", `A ${s.depositPercent}% deposit secures your booking and comes off your total. It is ${s.feeRefundable ? "refundable under our cancellation policy" : "non-refundable"}.`],
    ["How long we hold your slot", `You have ${s.holdHours} hours to pay the deposit online. If you choose to pay at the resort, we hold your slot for ${s.cashHoldHours} hours while our team confirms it.`],
    ["Ways to pay", methods.length ? `You can pay ${methods.length > 1 ? `${methods.slice(0, -1).join(", ")} or ${methods.at(-1)}` : methods[0]}.` : "Payment options will be posted soon."],
    ["Your booking, anytime", "Open My Bookings with your reference and the verification code on your voucher."],
  ];
  return (
    <>
      <PageHero title="How booking works" description={s.bookingInfo || undefined} />
      <div className="container-page pb-20">
        <HowToBookSteps />
        <dl className="mt-14 grid gap-x-14 gap-y-9 rounded-[2rem] bg-ivory p-7 sm:p-12 md:grid-cols-2">
          {facts.map(([t, d]) => (
            <div key={t}>
              <dt className="text-xl font-semibold text-forest">{t}</dt>
              <dd className="mt-1.5 leading-relaxed text-slate">{d}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-10 flex flex-wrap gap-2">
          <Button asChild variant="book" size="lg"><Link href="/book">Book your visit</Link></Button>
          <Button asChild variant="ghost" size="lg"><Link href="/my-bookings">Open my booking</Link></Button>
        </div>
      </div>
    </>
  );
}
