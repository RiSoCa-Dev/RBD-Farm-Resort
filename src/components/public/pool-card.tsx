import Link from "next/link";
import { Ruler, Users, CalendarCheck } from "lucide-react";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { peso } from "@/lib/format";
import type { Pool } from "@/types";

export function PoolCard({ pool, availability }: { pool: Pool; availability?: { open: number; days: number } }) {
  return (
    <article className="group flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line/80 bg-white shadow-soft transition-all duration-300 hover:-translate-y-1 hover:shadow-lift">
      <div className="relative aspect-[4/3] overflow-hidden">
        <ResortImage
          src={pool.main_image_url}
          alt={`${pool.name} at RBD Farms`}
          fill
          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
          className="object-cover transition-transform duration-700 group-hover:scale-105"
        />
        <div className="absolute left-4 top-4 rounded-full bg-white/95 px-3 py-1 text-sm font-bold text-navy shadow-soft">
          {peso(pool.base_price, { whole: true })} <span className="text-xs font-medium text-slate">/ booking</span>
        </div>
        {availability ? (
          <div className="absolute bottom-4 left-4 rounded-full bg-navy/85 px-3 py-1 text-xs font-semibold text-white backdrop-blur">
            {availability.open > 0 ? (
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-emerald-400" aria-hidden="true" />
                {availability.open} of next {availability.days} days open
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-sun" aria-hidden="true" /> Fully booked this week
              </span>
            )}
          </div>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-6">
        <h3 className="text-2xl font-semibold text-navy">{pool.name}</h3>
        <p className="mt-2 flex-1 text-sm leading-relaxed text-slate">{pool.short_description}</p>
        <dl className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div className="flex items-center gap-2 rounded-xl bg-pale px-3 py-2">
            <Users className="size-4 text-royal" aria-hidden="true" />
            <div>
              <dt className="sr-only">Capacity</dt>
              <dd className="font-semibold text-navy">
                {pool.capacity_min === pool.capacity_max ? pool.capacity_max : `${pool.capacity_min}–${pool.capacity_max}`} guests
              </dd>
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl bg-pale px-3 py-2">
            <Ruler className="size-4 text-royal" aria-hidden="true" />
            <div>
              <dt className="sr-only">Depth</dt>
              <dd className="font-semibold text-navy">{pool.depth_label || "—"} deep</dd>
            </div>
          </div>
        </dl>
        <div className="mt-6 flex gap-2">
          <Button asChild variant="outline" className="flex-1">
            <Link href={`/pools/${pool.slug}`}>View details</Link>
          </Button>
          <Button asChild variant="book" className="flex-1">
            <Link href={`/book?pool=${pool.id}`}>
              <CalendarCheck /> Book this pool
            </Link>
          </Button>
        </div>
      </div>
    </article>
  );
}
