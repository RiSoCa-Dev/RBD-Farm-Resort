import type { Metadata } from "next";
import { LookupForm } from "@/components/booking/lookup-form";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "Track your booking", robots: { index: false } };

export default async function TrackPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <div className="bg-gradient-to-b from-pale to-white">
      <div className="container-page grid min-h-[60vh] place-items-center py-16">
        <div className="w-full max-w-md rounded-[var(--radius-card)] border border-line bg-white p-8 shadow-lift">
          <p className="eyebrow">Track booking</p>
          <h1 className="mt-2 text-3xl font-semibold text-navy">Find your reservation</h1>
          <p className="mt-2 text-sm text-slate">Enter your booking reference and the email address you used. Both are required to protect your details.</p>
          <div className="mt-6">
            <LookupForm reference={firstParam(sp.reference)} />
          </div>
        </div>
      </div>
    </div>
  );
}
