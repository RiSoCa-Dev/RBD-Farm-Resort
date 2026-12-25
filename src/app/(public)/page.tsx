import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Megaphone } from "lucide-react";
import { ContactBlock } from "@/components/public/contact-block";
import { FacilityCard } from "@/components/public/facility-card";
import { FaqList } from "@/components/public/faq-list";
import { HomeHero } from "@/components/public/home-hero";
import { MapPreview } from "@/components/public/map-preview";
import { RatesNote } from "@/components/public/rates-note";
import { Reveal } from "@/components/public/reveal";
import { Section } from "@/components/public/section";
import { JsonLd, faqJsonLd, resortJsonLd } from "@/components/public/structured-data";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { ASK_LABEL, isPriced, priceLine, rateRows } from "@/lib/facilities";
import { formatDate, peso } from "@/lib/format";
import { getPublicSettings } from "@/lib/settings";
import { explorerData } from "@/server/explorer";
import { getCatalog, getGallery, getSiteContent } from "@/server/public-data";
import type { Pool, PricePackage } from "@/types";

export const metadata: Metadata = { alternates: { canonical: "/" } };

function PriceText({ facility, packages }: { facility: Pool; packages: PricePackage[] }) {
  const price = priceLine(facility, packages);
  if (!price) return null;
  return (
    <p className="mt-5 text-lg text-slate">
      <span className="font-semibold text-forest">{price.amount}</span> {price.unit}
    </p>
  );
}

export default async function HomePage() {
  const [s, catalog, content, gallery, explorer] = await Promise.all([getPublicSettings(), getCatalog(), getSiteContent(), getGallery(), explorerData()]);
  const { facilities, packages, sessions } = catalog;
  const by = (kind: string) => facilities.find((f) => f.kind === kind);
  const [publicPool, privatePool, room, events] = [by("public_pool"), by("private_pool"), by("room"), by("event_area")];
  const availability = Object.fromEntries(explorer.map((e) => [e.slug, e.availability]));
  const photos = (gallery.images.some((i) => i.is_featured) ? gallery.images.filter((i) => i.is_featured) : gallery.images).slice(0, 5);

  return (
    <>
      <JsonLd data={resortJsonLd(s, facilities)} />
      {content.faqs.length ? <JsonLd data={faqJsonLd(content.faqs)} /> : null}
      <HomeHero name={s.name} heading={s.heroHeading} description={s.heroDescription} facilities={explorer} provisional={s.provisionalRates} />

      {content.announcements.length ? (
        <div className="bg-champagne-100">
          <ul className="container-page divide-y divide-gold/25">
            {content.announcements.map((a) => (
              <li key={a.id} className="flex items-start gap-3 py-4">
                <Megaphone className="mt-0.5 size-5 shrink-0 text-bronze" aria-hidden="true" />
                <p className="text-ink">
                  <strong className="font-semibold text-forest">{a.title}</strong> {a.body}{" "}
                  {a.link ? <a href={a.link} className="font-semibold text-palm underline underline-offset-4">Read more</a> : null}
                </p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <section className="container-page grid gap-8 py-20 sm:py-28 lg:grid-cols-[1.15fr_1fr] lg:gap-20 lg:py-36">
        <Reveal>
          <h2 className="text-[2.2rem] leading-[1.12] text-forest sm:text-6xl">A small farm resort with room to breathe.</h2>
        </Reveal>
        <Reveal delay={0.08} className="self-end text-lg leading-relaxed text-slate">
          <p>Two pools, one room, a garden pavilion and a quiet fishpond, all a short walk apart. Come for a morning swim, close the gate on a pool of your own, or bring everyone you love for the evening.</p>
          <Link href="/explore" className="mt-6 inline-flex min-h-11 items-center gap-2 font-semibold text-palm underline-offset-8 hover:underline">
            Walk the grounds in 3D <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </Reveal>
      </section>

      <Section
        tone="ivory"
        title="Find your spot"
        description="Everything on the grounds, with live availability."
        action={<Button asChild variant="outline"><Link href="/facilities">All facilities and rates</Link></Button>}
      >
        {facilities.length ? (
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-7 sm:gap-y-12 sm:overflow-visible sm:px-0 lg:grid-cols-3">
            {facilities.map((f, i) => (
              <Reveal key={f.id} delay={(i % 3) * 0.06} className="h-auto w-[82%] shrink-0 snap-center sm:h-full sm:w-auto">
                <FacilityCard facility={f} packages={packages} availability={availability[f.slug] ?? null} />
              </Reveal>
            ))}
          </div>
        ) : (
          <p className="text-lg text-slate">Our facilities will be listed here soon.</p>
        )}
        <RatesNote show={s.provisionalRates && facilities.length > 0} className="mt-10 text-sm text-slate" />
      </Section>

      <Section
        title="The whole resort, one tap away"
        description="Tap any area to fly there in 3D, see what's included and check the price."
        action={<Button asChild variant="book" size="lg"><Link href="/explore">Explore in 3D</Link></Button>}
      >
        <Reveal className="mx-auto h-[410px] overflow-hidden rounded-[2rem] shadow-lift sm:h-[640px]">
          <MapPreview />
        </Reveal>
        <p className="mt-4 text-sm text-slate">Drawn from the resort’s site plan. Not to exact scale.</p>
      </Section>

      {publicPool || privatePool ? (
        <section className="bg-forest text-ivory">
          <div className="grid lg:grid-cols-2">
            {[publicPool, privatePool].map((pool) =>
              pool ? (
                <div key={pool.id} className="flex flex-col">
                  <div className="relative aspect-[5/4] lg:aspect-[4/3]">
                    <ResortImage src={pool.main_image_url} alt={`Illustration of the ${pool.name.toLowerCase()}`} fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
                  </div>
                  <Reveal className="flex-1 px-4 py-12 sm:px-10 lg:px-14 lg:py-16">
                    <h2 className="text-4xl sm:text-5xl">{pool.kind === "public_pool" ? "Swim with the sun" : "A pool to yourselves"}</h2>
                    <p className="mt-4 max-w-md text-lg leading-relaxed text-ivory/75">{pool.short_description}</p>
                    <dl className="mt-7 max-w-md divide-y divide-ivory/15 border-y border-ivory/15">
                      {rateRows(pool, packages).map((r) => (
                        <div key={r.label} className="flex justify-between gap-6 py-3">
                          <dt className="text-ivory/80">{r.label}</dt>
                          <dd className="font-semibold text-champagne">{r.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {pool.kind === "public_pool" && sessions.length ? (
                      <p className="mt-4 text-sm text-ivory/70">{sessions.filter((x) => x.pool_id === pool.id).map((x) => x.name.replace(" Session", "")).join(", ")} walk-in sessions daily, when the pool isn&apos;t reserved.</p>
                    ) : null}
                    <Button asChild variant="book" size="lg" className="mt-8"><Link href={`/book?facility=${pool.slug}`}>{pool.kind === "public_pool" ? "Book the public pool" : "Reserve the pool"}</Link></Button>
                  </Reveal>
                </div>
              ) : null,
            )}
          </div>
        </section>
      ) : null}

      {content.promotions.length ? (
        <Section title="Current offers" description="Applied automatically when your booking qualifies.">
          <ul className="grid gap-4 md:grid-cols-2">
            {content.promotions.map((p) => (
              <li key={p.id} className="flex items-start gap-5 rounded-[var(--radius-card)] border border-gold/40 bg-champagne-100 p-6">
                <span className="font-display text-4xl text-bronze">{p.kind === "percent" ? `${p.value}%` : peso(p.value, { whole: true })}</span>
                <div>
                  <h3 className="font-sans text-lg font-semibold text-forest">{p.name}</h3>
                  {p.description ? <p className="mt-1 text-slate">{p.description}</p> : null}
                  {p.end_date ? <p className="mt-2 text-sm font-medium text-bronze">Until {formatDate(p.end_date, "medium")}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {[room, events].map((f, i) =>
        f ? (
          <section key={f.id} className="container-page grid items-center gap-8 py-14 sm:py-20 lg:grid-cols-12 lg:gap-14">
            <Reveal className={`relative aspect-[4/3] overflow-hidden rounded-[2rem] lg:col-span-7 ${i ? "lg:order-2" : ""}`}>
              <ResortImage src={f.main_image_url} alt={`Illustration of the ${f.name.toLowerCase()}`} fill sizes="(min-width: 1024px) 58vw, 100vw" className="object-cover" />
            </Reveal>
            <Reveal delay={0.08} className="lg:col-span-5">
              <h2 className="text-4xl leading-[1.12] text-forest sm:text-5xl">{f.kind === "room" ? "One room. Quiet nights." : "Celebrate under one roof."}</h2>
              <p className="mt-4 text-lg leading-relaxed text-slate">{f.description || f.short_description}</p>
              <PriceText facility={f} packages={packages} />
              <div className="mt-7 flex flex-wrap gap-2">
                <Button asChild size="lg">{isPriced(f, packages) ? <Link href={`/book?facility=${f.slug}`}>{f.kind === "room" ? "Book the room" : "Book your event"}</Link> : <Link href="/contact">{ASK_LABEL}</Link>}</Button>
                <Button asChild size="lg" variant="ghost"><Link href={`/facilities/${f.slug}`}>See details</Link></Button>
              </div>
            </Reveal>
          </section>
        ) : null,
      )}

      {photos.length ? (
        <Section title="A look around" action={<Button asChild variant="outline"><Link href="/gallery">Open the gallery</Link></Button>}>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:grid-rows-2">
            {photos.map((img, i) => (
              <Link key={img.id} href="/gallery" className={`group relative overflow-hidden rounded-2xl ${i === 0 ? "col-span-2 aspect-[4/3] md:row-span-2 md:aspect-auto" : "aspect-square"}`}>
                <ResortImage src={img.image_url} alt={img.caption || "RBD Farm and Resort"} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              </Link>
            ))}
          </div>
          {photos.some((p) => p.is_concept) ? <p className="mt-4 text-sm text-slate">These are 3D concept images. Real photos are on the way.</p> : null}
        </Section>
      ) : null}

      {content.testimonials.length ? (
        <Section tone="ivory" title="What guests say">
          <ul className="grid gap-5 md:grid-cols-2">
            {content.testimonials.slice(0, 4).map((t) => (
              <li key={t.id} className={t.is_placeholder ? "rounded-[var(--radius-card)] border-2 border-dashed border-slate/30 p-7" : "rounded-[var(--radius-card)] bg-white p-7 shadow-soft"}>
                <p className={t.is_placeholder ? "text-slate" : "font-display text-2xl leading-snug text-forest"}>{t.quote}</p>
                <p className="mt-5 text-sm font-semibold text-bronze">{t.is_placeholder ? "Sample space, not a real review" : [t.author, t.detail].filter(Boolean).join(", ")}</p>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {content.faqs.length ? (
        <section className="container-page grid gap-8 py-16 sm:py-24 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <h2 className="text-[2rem] leading-[1.12] text-forest sm:text-5xl">Before you visit</h2>
          <FaqList faqs={content.faqs} />
        </section>
      ) : null}

      <Section tone="ivory" title="Talk to us" description="Planning something special? Tell us about it.">
        <ContactBlock settings={s} />
      </Section>
    </>
  );
}
