import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarCheck, Check, Ruler, Users, Wallet } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import { getAmenities, getBookablePeriods, getPoolBySlug } from "@/server/public-data";
import { getPublicSettings } from "@/lib/settings";
import { peso } from "@/lib/format";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPoolBySlug(slug);
  return data ? { title: data.pool.name, description: data.pool.short_description } : { title: "Pool not found" };
}

export default async function PoolDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [data, amenities, periods, settings] = await Promise.all([getPoolBySlug(slug), getAmenities(), getBookablePeriods(), getPublicSettings()]);
  if (!data) notFound();
  const { pool, images, amenityIds } = data;
  const included = amenities.filter((a) => amenityIds.includes(a.id));

  return (
    <div className="container-page py-10">
      <Link href="/pools" className="inline-flex items-center gap-1.5 text-sm font-medium text-royal hover:underline">
        <ArrowLeft className="size-4" /> All pools
      </Link>
      <div className="mt-6 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <div className="relative aspect-[16/10] overflow-hidden rounded-[var(--radius-card)] shadow-lift">
            <ResortImage src={pool.main_image_url} alt={pool.name} fill priority sizes="(min-width: 1024px) 60vw, 100vw" className="object-cover" />
          </div>
          {images.length ? (
            <div className="mt-3 grid grid-cols-4 gap-3">
              {images.slice(0, 8).map((img) => (
                <div key={img.id} className="relative aspect-square overflow-hidden rounded-xl">
                  <ResortImage src={img.image_url} alt={img.caption ?? pool.name} fill sizes="25vw" className="object-cover" />
                </div>
              ))}
            </div>
          ) : null}
          <div className="prose mt-8 max-w-none">
            <h2 className="text-2xl font-semibold text-navy">About this pool</h2>
            <p className="mt-3 whitespace-pre-line leading-relaxed text-slate">{pool.description || pool.short_description}</p>
          </div>
          {included.length ? (
            <div className="mt-8">
              <h2 className="text-2xl font-semibold text-navy">Included with your booking</h2>
              <ul className="mt-4 grid gap-2 sm:grid-cols-2">
                {included.map((a) => (
                  <li key={a.id} className="flex items-center gap-2 text-sm text-ink">
                    <Check className="size-4 text-success" aria-hidden="true" /> {a.name}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-[var(--radius-card)] border border-line bg-white p-6 shadow-soft">
            <p className="eyebrow">Private pool</p>
            <h1 className="mt-2 text-4xl font-semibold text-navy">{pool.name}</h1>
            <p className="mt-2 text-slate">{pool.short_description}</p>
            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-xl bg-pale px-4 py-3">
                <dt className="flex items-center gap-2 text-slate"><Wallet className="size-4 text-royal" /> Price</dt>
                <dd className="text-lg font-bold text-navy">{peso(pool.base_price, { whole: true })}</dd>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-pale px-4 py-3">
                <dt className="flex items-center gap-2 text-slate"><Users className="size-4 text-royal" /> Capacity</dt>
                <dd className="font-semibold text-navy">{pool.capacity_min}–{pool.capacity_max} guests</dd>
              </div>
              <div className="flex items-center justify-between rounded-xl bg-pale px-4 py-3">
                <dt className="flex items-center gap-2 text-slate"><Ruler className="size-4 text-royal" /> Depth</dt>
                <dd className="font-semibold text-navy">{pool.depth_label || "—"}</dd>
              </div>
            </dl>
            <p className="mt-4 text-xs text-slate">
              Weekend, holiday and seasonal rates may apply; the exact price is shown before you confirm.
              {settings.reservationFee > 0 ? ` A ${peso(settings.reservationFee, { whole: true })} reservation fee secures your date.` : ""}
            </p>
            <Button asChild variant="book" size="lg" className="mt-6 w-full">
              <Link href={`/book?pool=${pool.id}`}>
                <CalendarCheck /> Book {pool.name}
              </Link>
            </Button>
          </div>
        </aside>
      </div>

      <section className="mt-16">
        <h2 className="text-3xl font-semibold text-navy">Availability for {pool.name}</h2>
        <p className="mt-2 text-slate">Select an open date to book it.</p>
        <div className="mt-6">
          <AvailabilityCalendar
            poolId={pool.id}
            pools={[{ id: pool.id, name: pool.name }]}
            periods={periods.map((p) => ({ id: p.id, name: p.name }))}
          />
        </div>
      </section>
    </div>
  );
}
