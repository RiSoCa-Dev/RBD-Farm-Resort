import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LookupForm } from "@/components/booking/lookup-form";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "My bookings", description: "Open your booking with its reference and verification code.", robots: { index: false } };

export default async function MyBookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <div className="container-page grid min-h-[70vh] items-center gap-10 py-10 lg:grid-cols-2 lg:gap-20">
      <div>
        <h1 className="text-4xl text-forest sm:text-5xl">My bookings</h1>
        <p className="mt-4 max-w-md text-lg text-slate">Open your voucher, check your payment, or change your plans. You don&apos;t need an account, just your reference and code.</p>
        <Link href="/account" className="mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-palm underline-offset-4 hover:underline">
          Sign in to see all your bookings <ArrowRight className="size-4" />
        </Link>
      </div>
      <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-lift sm:p-8 lg:justify-self-end">
        <LookupForm reference={firstParam(sp.reference)} />
      </div>
    </div>
  );
}
