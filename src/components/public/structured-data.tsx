import { publicEnv } from "@/lib/env";
import { isBookable } from "@/lib/facilities";
import type { PublicSettings } from "@/lib/settings";
import type { Faq, Pool } from "@/types";

/** Structured data for search engines. "<" is escaped so content can never close the script tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

export function resortJsonLd(s: PublicSettings, facilities: Pool[]) {
  const { lat, lng } = s.mapCoordinates;
  return {
    "@context": "https://schema.org",
    "@type": "Resort",
    name: s.name,
    description: s.tagline,
    url: publicEnv.siteUrl,
    image: `${publicEnv.siteUrl}/images/og.jpg`,
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.email ? { email: s.email } : {}),
    ...(s.address ? { address: s.address } : {}),
    ...(lat !== null && lng !== null ? { geo: { "@type": "GeoCoordinates", latitude: lat, longitude: lng } } : {}),
    amenityFeature: facilities.map((f) => ({ "@type": "LocationFeatureSpecification", name: f.name, value: true })),
    potentialAction: { "@type": "ReserveAction", target: `${publicEnv.siteUrl}/book` },
    containsPlace: facilities.filter(isBookable).map((f) => ({ "@type": "Place", name: f.name, description: f.short_description, url: `${publicEnv.siteUrl}/facilities/${f.slug}` })),
  };
}

export const faqJsonLd = (faqs: Faq[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })),
});
