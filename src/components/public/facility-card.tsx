import Link from "next/link";
import { ResortImage } from "@/components/shared/resort-image";
import { Button } from "@/components/ui/button";
import { ASK_LABEL, BOOK_LABEL, facilityHref, isBookable, isPriced, priceLine } from "@/lib/facilities";
import type { Pool, PricePackage } from "@/types";

/** One facility: picture first, then the price and what to do next. */
export function FacilityCard({ facility: f, packages, availability, priority }: { facility: Pool; packages: PricePackage[]; availability: string | null; priority?: boolean }) {
  const price = priceLine(f, packages);
  const href = facilityHref(f) ?? `/explore?facility=${f.slug}`;
  return (
    <article className="group flex h-full flex-col">
      <Link href={href} className="relative block aspect-[4/3] overflow-hidden rounded-[var(--radius-card)]" tabIndex={-1} aria-hidden="true">
        <ResortImage src={f.main_image_url} alt="" fill priority={priority} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
        {availability ? (
          <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-midnight/75 px-3 py-1.5 text-xs font-semibold text-ivory">
            <span className="size-1.5 rounded-full bg-aqua" /> {availability}
          </span>
        ) : null}
      </Link>
      <div className="flex flex-1 flex-col pt-4">
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-2xl text-forest"><Link href={href}>{f.name}</Link></h3>
          {price ? (
            <p className="shrink-0 text-right text-sm text-slate"><span className="text-base font-semibold text-forest">{price.amount}</span> {price.unit}</p>
          ) : null}
        </div>
        <p className="mt-1.5 flex-1 leading-relaxed text-slate">{f.short_description}</p>
        <div className="mt-4 flex gap-2">
          {isBookable(f) ? (
            <>
              <Button asChild variant="primary">{isPriced(f, packages) ? <Link href={`/book?facility=${f.slug}`}>{BOOK_LABEL[f.kind]}</Link> : <Link href="/contact">{ASK_LABEL}</Link>}</Button>
              <Button asChild variant="ghost"><Link href={href}>See details</Link></Button>
            </>
          ) : (
            <Button asChild variant="outline"><Link href={href}>See it in 3D</Link></Button>
          )}
        </div>
      </div>
    </article>
  );
}
