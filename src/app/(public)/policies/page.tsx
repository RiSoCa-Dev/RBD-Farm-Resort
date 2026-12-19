import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Terms & Policies" };

export default async function PoliciesPage() {
  const s = await getPublicSettings();
  return (
    <>
      <PageHero eyebrow="Policies" title="Reservation terms & cancellation" />
      <div className="container-page max-w-3xl space-y-10 py-12">
        <section>
          <h2 className="text-2xl font-semibold text-navy">Reservation terms</h2>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-slate">{s.terms || "Terms will be published soon."}</p>
        </section>
        <section>
          <h2 className="text-2xl font-semibold text-navy">Cancellation policy</h2>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-slate">{s.cancellationPolicy || "Policy will be published soon."}</p>
        </section>
      </div>
    </>
  );
}
