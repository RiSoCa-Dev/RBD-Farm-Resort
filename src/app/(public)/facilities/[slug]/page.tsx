import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Box, Check } from "lucide-react";
import { FacilityCalendar } from "@/components/booking/facility-calendar";
import { RatesNote } from "@/components/public/rates-note";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { addDays, resortToday } from "@/lib/dates";
import { ASK_LABEL, BOOK_LABEL, bookingChoices, isBookable, isPriced, priceLine, rateRows } from "@/lib/facilities";
import { formatTime } from "@/lib/format";
import { getPublicSettings } from "@/lib/settings";
import { getAmenities, getCatalog, getPoolBySlug } from "@/server/public-data";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPoolBySlug(slug);
  if (!data || !isBookable(data.pool)) return { title: "Facility not found" };
  return {
    title: data.pool.name,
    description: data.pool.short_description,
    alternates: { canonical: `/facilities/${slug}` },
    openGraph: { title: data.pool.name, description: data.pool.short_description, images: [data.pool.main_image_url ?? "/images/og.jpg"] },
  };
}

export default async function FacilityPage({ params }: Params) {
  const { slug } = await params;
  const data = await getPoolBySlug(slug);
  if (!data || !isBookable(data.pool)) notFound();
  const { pool: f, images, amenityIds } = data;
  const [s, { packages, addons, sessions }, amenities] = await Promise.all([getPublicSettings(), getCatalog(), getAmenities()]);
  const price = priceLine(f, packages);
  const priced = isPriced(f, packages);
  const ways = bookingChoices([f], packages);
  const extras = addons.filter((a) => a.pool_id === f.id);
  const times = sessions.filter((x) => x.pool_id === f.id);
  const included = amenities.filter((a) => amenityIds.includes(a.id));

  return (
    <>
      <div className="relative h-[52svh] min-h-80 lg:h-[64svh]">
        <ResortImage src={f.main_image_url} alt={`${f.name} at RBD Farm and Resort`} fill priority sizes="100vw" className="object-cover" />
        <div className="absolute inset-0 bg-gradient-to-t from-midnight/80 via-midnight/10 to-transparent" aria-hidden="true" />
        <div className="container-page absolute inset-x-0 bottom-8 text-ivory lg:bottom-12">
          <h1 className="text-5xl sm:text-7xl">{f.name}</h1>
          <p className="mt-2 max-w-xl text-lg text-ivory/85">{f.short_description}</p>
        </div>
        {f.main_image_url?.startsWith("/images/facilities/") ? <p className="absolute right-4 top-4 rounded-full bg-midnight/65 px-3 py-1 text-xs text-ivory">3D concept image</p> : null}
      </div>

      <div className="container-page grid gap-12 py-12 lg:grid-cols-[1fr_400px] lg:gap-20 lg:py-20">
        <div className="space-y-14">
          <section>
            <p className="max-w-2xl whitespace-pre-line text-xl leading-relaxed text-ink">{f.description}</p>
            <ul className="mt-7 grid gap-3 sm:grid-cols-2">
              {f.highlights.map((h) => (
                <li key={h} className="flex items-center gap-3 text-ink"><Check className="size-5 shrink-0 text-palm" aria-hidden="true" /> {h}</li>
              ))}
            </ul>
            <Button asChild variant="outline" className="mt-8"><Link href={`/explore?facility=${f.slug}`}><Box /> See it in 3D</Link></Button>
          </section>

          {!priced ? (
          <section>
            <h2 className="text-3xl text-forest">Rates</h2>
            <p className="mt-4 text-ink">Please contact us for the rate and to reserve. Up to {f.capacity_max} guests.</p>
          </section>
          ) : (
          <section>
            <h2 className="text-3xl text-forest">Rates</h2>
            <dl className="mt-4 divide-y divide-line border-y border-line">
              {rateRows(f, packages).map((r) => (
                <div key={r.label} className="flex justify-between gap-6 py-3.5">
                  <dt className="text-slate">{r.label}</dt>
                  <dd className="text-right font-semibold text-forest">{r.value}</dd>
                </div>
              ))}
              {extras.map((a) => (
                <div key={a.id} className="flex justify-between gap-6 py-3.5">
                  <dt className="text-slate">{a.name} (optional)</dt>
                  <dd className="text-right font-semibold text-forest">+₱{a.price.toLocaleString("en-PH")}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-slate">{f.kind === "public_pool" ? "Entrance and cottages are for walk-in guests, on days the whole pool isn't reserved. " : f.kind === "private_pool" ? "" : `Up to ${f.capacity_max} guests. `}A {f.deposit_percent ?? s.depositPercent}% deposit secures your booking.</p>
            <RatesNote show={s.provisionalRates} className="mt-1 text-sm text-slate" />
          </section>
          )}

          {times.length ? (
            <section>
              <h2 className="text-3xl text-forest">Walk-in sessions</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-3">
                {times.map((t) => (
                  <li key={t.id} className="rounded-2xl bg-ivory p-5">
                    <p className="font-semibold text-forest">{t.name}</p>
                    <p className="mt-1 text-slate">{formatTime(t.start_time)} to {formatTime(t.end_time)}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {included.length ? (
            <section>
              <h2 className="text-3xl text-forest">Included</h2>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">{included.map((a) => <li key={a.id} className="text-ink">{a.name}</li>)}</ul>
            </section>
          ) : null}

          {images.length ? (
            <section className="grid grid-cols-2 gap-3">
              {images.map((img) => (
                <div key={img.id} className="relative aspect-[4/3] overflow-hidden rounded-2xl">
                  <ResortImage src={img.image_url} alt={img.caption || f.name} fill sizes="(min-width: 1024px) 30vw, 50vw" className="object-cover" />
                </div>
              ))}
            </section>
          ) : null}
        </div>

        <aside className="lg:sticky lg:top-28 lg:self-start">
          <div className="rounded-[2rem] border border-line bg-white p-5 shadow-lift sm:p-7">
            {ways.length > 1 ? ways.map((w) => <p key={w.key} className="text-slate"><span className="font-display text-2xl text-forest">{w.price.amount}</span> {w.price.unit}</p>) : price ? <p className="text-slate"><span className="font-display text-3xl text-forest">{price.amount}</span> {price.unit}</p> : null}
            {priced ? (
              <>
                <h2 className="mt-1 font-sans text-base font-semibold text-forest">Pick a date to start</h2>
                <div className="mt-4"><FacilityCalendar facilityId={f.id} slug={f.slug} ways={ways.length > 1 ? ways.map((w) => w.way) : undefined} lastDay={addDays(resortToday(), s.maxAdvanceDays)} /></div>
                <Button asChild variant="book" size="lg" className="mt-5 w-full"><Link href={`/book?facility=${f.slug}`}>{BOOK_LABEL[f.kind]}</Link></Button>
              </>
            ) : (
              <>
                <h2 className="font-sans text-base font-semibold text-forest">Planning a stay or an event?</h2>
                <p className="mt-1 text-slate">Send us your date and group size and we will reply with the rate.</p>
                <Button asChild variant="book" size="lg" className="mt-5 w-full"><Link href="/contact">{ASK_LABEL}</Link></Button>
              </>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
