import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Terms and cancellation", alternates: { canonical: "/policies" } };

export default async function PoliciesPage() {
  const s = await getPublicSettings();
  return (
    <>
      <PageHero title="Terms and cancellation" />
      <div className="container-page space-y-12 pb-20 [&_p]:max-w-2xl [&_p]:text-lg">
        <section>
          <h2 className="text-2xl text-forest">Reservation terms</h2>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-slate">{s.terms || "Terms will be published soon."}</p>
        </section>
        <section>
          <h2 className="text-2xl text-forest">Cancellation policy</h2>
          <p className="mt-3 whitespace-pre-line leading-relaxed text-slate">{s.cancellationPolicy || "Policy will be published soon."}</p>
        </section>
      </div>
    </>
  );
}
