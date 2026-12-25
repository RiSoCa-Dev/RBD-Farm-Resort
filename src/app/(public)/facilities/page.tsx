import type { Metadata } from "next";
import { FacilityCard } from "@/components/public/facility-card";
import { RatesNote } from "@/components/public/rates-note";
import { PageHero } from "@/components/public/section";
import { AmenityIcon } from "@/components/shared/amenity-icon";
import { getPublicSettings } from "@/lib/settings";
import { nextOpenings } from "@/server/availability";
import { openingLabel } from "@/server/explorer";
import { getAmenities, getCatalog } from "@/server/public-data";

export const metadata: Metadata = {
  title: "Facilities and rates",
  description: "Public pool, private pool, room, event area, fishpond and parking at RBD Farm and Resort, with rates and live availability.",
  alternates: { canonical: "/facilities" },
};

export default async function FacilitiesPage() {
  const [s, { facilities, packages }, amenities] = await Promise.all([getPublicSettings(), getCatalog(), getAmenities()]);
  const openings = await nextOpenings(facilities);
  return (
    <>
      <PageHero title="Everything on the grounds" description="Two pools, one room, one event area, a fishpond and parking by the gate." />
      <div className="container-page pb-20">
        {facilities.length ? (
          <div className="grid gap-x-7 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {facilities.map((f, i) => (
              <FacilityCard key={f.id} facility={f} packages={packages} availability={openingLabel(openings[f.id])} priority={i < 2} />
            ))}
          </div>
        ) : (
          <p className="text-lg text-slate">Our facilities will be listed here soon.</p>
        )}
        <RatesNote show={s.provisionalRates} className="mt-10 text-sm text-slate" />
        {amenities.length ? (
          <section className="mt-20 border-t border-line pt-12">
            <h2 className="text-3xl text-forest sm:text-4xl">Also here for you</h2>
            <ul className="mt-7 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
              {amenities.map((a) => (
                <li key={a.id} className="flex gap-4">
                  <AmenityIcon name={a.icon} className="mt-1 size-6 shrink-0 text-palm" />
                  <div>
                    <p className="font-semibold text-forest">{a.name}{a.is_available ? "" : " (temporarily unavailable)"}</p>
                    <p className="text-slate">{a.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </>
  );
}
