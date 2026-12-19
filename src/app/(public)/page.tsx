import Link from "next/link";
import { CalendarCheck, Heart, Images, ShieldCheck, Sparkles, Users } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { PoolCard } from "@/components/public/pool-card";
import { Section } from "@/components/public/section";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import { HowToBookSteps } from "@/components/public/how-to-book-steps";
import { AmenityIcon } from "@/components/shared/amenity-icon";
import { ContactBlock } from "@/components/public/contact-block";
import { getPublicSettings } from "@/lib/settings";
import { getAmenities, getBookablePeriods, getGallery, getPublishedPools } from "@/server/public-data";
import { upcomingOpenDays } from "@/server/availability";
import { peso } from "@/lib/format";

export default async function HomePage() {
  const [settings, pools, amenities, periods, gallery, openDays] = await Promise.all([
    getPublicSettings(),
    getPublishedPools(),
    getAmenities(),
    getBookablePeriods(),
    getGallery(),
    upcomingOpenDays(7),
  ]);
  const minPrice = pools.length ? Math.min(...pools.map((p) => p.base_price)) : null;
  const featured = gallery.images.filter((i) => i.is_featured).slice(0, 5);

  return (
    <>
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10">
          <ResortImage src={settings.heroImageUrl} alt="" fill priority sizes="100vw" className="object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-navy-950/85 via-navy/60 to-navy/10" />
        </div>
        <div className="container-page flex min-h-[78vh] flex-col justify-center py-24">
          <div className="max-w-2xl animate-fade-up">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold uppercase tracking-[0.2em] text-sun backdrop-blur">
              <Sparkles className="size-3.5" /> {settings.name}
            </p>
            <h1 className="mt-6 text-5xl font-semibold leading-[1.05] text-white sm:text-6xl lg:text-7xl">{settings.heroHeading}</h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/85">{settings.heroDescription}</p>
            <div className="mt-10 flex flex-wrap gap-3">
              <Button asChild variant="book" size="lg">
                <Link href="/book">
                  <CalendarCheck /> Book a Pool
                </Link>
              </Button>
              <Button asChild size="lg" className="bg-white/15 text-white backdrop-blur hover:bg-white/25">
                <Link href="/gallery">
                  <Images /> View Gallery
                </Link>
              </Button>
            </div>
            {minPrice !== null ? (
              <p className="mt-8 text-sm text-white/75">
                Private pools from <span className="font-bold text-sun">{peso(minPrice, { whole: true })}</span> per booking
              </p>
            ) : null}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-10 wave-divider" aria-hidden="true" />
      </section>

      {/* Pools */}
      <Section id="pools" eyebrow="Our pools" title="A private pool for every occasion" description="Every booking reserves the pool for your group only. Choose the size that fits your celebration.">
        {pools.length ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {pools.map((pool) => (
              <PoolCard key={pool.id} pool={pool} availability={openDays[pool.id]} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl bg-pale p-8 text-center text-slate">Pool listings are being finalised. Please check back soon.</p>
        )}
      </Section>

      {/* Calendar */}
      <Section id="availability" tone="pale" eyebrow="Availability" title="Check open dates" description="Live availability for all pools. Pick a date to see which pools you can still reserve.">
        <AvailabilityCalendar pools={pools.map((p) => ({ id: p.id, name: p.name }))} periods={periods.map((p) => ({ id: p.id, name: p.name }))} />
      </Section>

      {/* Why choose */}
      <Section eyebrow="Why RBD Farms" title="Made for slow days and happy gatherings">
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { icon: ShieldCheck, title: "Private & relaxing", text: "Your pool is reserved for your group alone. No crowds, no strangers." },
            { icon: Sparkles, title: "Clean & safe", text: "Pools and facilities are cleaned and maintained between bookings." },
            { icon: Users, title: "Perfect for families", text: "Birthdays, reunions and barkada outings, with room for everyone." },
            { icon: Heart, title: "Easy booking", text: "Check dates, reserve and track your booking online in minutes." },
          ].map((item) => (
            <div key={item.title} className="rounded-[var(--radius-card)] border border-line bg-white p-6 text-center shadow-soft">
              <div className="mx-auto grid size-14 place-items-center rounded-2xl bg-sun-100 text-gold-700">
                <item.icon className="size-7" aria-hidden="true" />
              </div>
              <h3 className="mt-4 font-sans text-lg font-semibold text-navy">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate">{item.text}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* Amenities */}
      {amenities.length ? (
        <Section tone="pale" eyebrow="Amenities" title="Everything you need for the day">
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {amenities.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 shadow-soft">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-royal/10 text-royal">
                  <AmenityIcon name={a.icon} className="size-5" />
                </span>
                <span className="text-sm font-semibold text-navy">{a.name}</span>
              </li>
            ))}
          </ul>
          <div className="mt-8 text-center">
            <Button asChild variant="outline">
              <Link href="/amenities">See all amenities</Link>
            </Button>
          </div>
        </Section>
      ) : null}

      {/* Gallery preview */}
      {featured.length ? (
        <Section eyebrow="Gallery" title="A glimpse of RBD Farms">
          <div className="grid auto-rows-[180px] grid-cols-2 gap-3 sm:auto-rows-[220px] md:grid-cols-4">
            {featured.map((img, i) => (
              <div key={img.id} className={`relative overflow-hidden rounded-2xl ${i === 0 ? "col-span-2 row-span-2" : ""}`}>
                <ResortImage src={img.image_url} alt={img.caption || "RBD Farms"} fill sizes="(min-width: 768px) 50vw, 100vw" className="object-cover transition-transform duration-700 hover:scale-105" />
              </div>
            ))}
          </div>
          <div className="mt-8 text-center">
            <Button asChild variant="outline">
              <Link href="/gallery">Open the full gallery</Link>
            </Button>
          </div>
        </Section>
      ) : null}

      {/* How to book */}
      <Section tone="pale" eyebrow="How to book" title="Reserve in six simple steps">
        <HowToBookSteps />
        <div className="mt-10 text-center">
          <Button asChild variant="book" size="lg">
            <Link href="/book">
              <CalendarCheck /> Start booking
            </Link>
          </Button>
        </div>
      </Section>

      {/* Contact */}
      <Section eyebrow="Contact" title="We'd love to host you">
        <ContactBlock settings={settings} />
      </Section>
    </>
  );
}
