import type { Metadata } from "next";
import { PageHero } from "@/components/public/section";
import { AmenityIcon } from "@/components/shared/amenity-icon";
import { ResortImage } from "@/components/shared/resort-image";
import { Badge } from "@/components/ui/card";
import { getAmenities } from "@/server/public-data";

export const metadata: Metadata = { title: "Amenities", description: "Cottages, parking, showers and more at RBD Farms." };

export default async function AmenitiesPage() {
  const amenities = await getAmenities();
  return (
    <>
      <PageHero eyebrow="Amenities" title="Comfort, all day long" description="Everything included to make your pool day easy." />
      <div className="container-page grid gap-6 py-12 sm:grid-cols-2 lg:grid-cols-3">
        {amenities.length === 0 ? <p className="text-slate">Amenities will be listed soon.</p> : null}
        {amenities.map((a) => (
          <article key={a.id} className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-white shadow-soft">
            {a.image_url ? (
              <div className="relative aspect-[16/9]">
                <ResortImage src={a.image_url} alt={a.name} fill sizes="(min-width: 1024px) 33vw, 100vw" className="object-cover" />
              </div>
            ) : null}
            <div className="flex gap-4 p-6">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-royal/10 text-royal">
                <AmenityIcon name={a.icon} className="size-6" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-sans text-lg font-semibold text-navy">{a.name}</h2>
                  {!a.is_available ? <Badge tone="amber">Temporarily unavailable</Badge> : null}
                </div>
                <p className="mt-1 text-sm leading-relaxed text-slate">{a.description}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}
