import type { Metadata } from "next";
import { ContactBlock } from "@/components/public/contact-block";
import { PageHero } from "@/components/public/section";
import { getPublicSettings } from "@/lib/settings";

export const metadata: Metadata = { title: "Contact and location", description: "Call, message or find your way to RBD Farm and Resort.", alternates: { canonical: "/contact" } };

export default async function ContactPage() {
  const s = await getPublicSettings();
  const { lat, lng } = s.mapCoordinates;
  const d = 0.008;
  return (
    <>
      <PageHero title="Let's plan your visit" description="Ask about dates, groups or events. We read every message." />
      <div className="container-page pb-20">
        <ContactBlock settings={s} />
        {lat !== null && lng !== null ? (
          <div className="mt-14 h-96 overflow-hidden rounded-[2rem] border border-line">
            <iframe
              title={`Map showing ${s.name}`}
              className="size-full"
              loading="lazy"
              referrerPolicy="no-referrer"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - d},${lat - d},${lng + d},${lat + d}&layer=mapnik&marker=${lat},${lng}`}
            />
          </div>
        ) : null}
      </div>
    </>
  );
}
