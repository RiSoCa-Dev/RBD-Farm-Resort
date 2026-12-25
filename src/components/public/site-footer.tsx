import Link from "next/link";
import { Logo } from "@/components/shared/logo";
import { SocialLinks } from "@/components/public/social-links";
import type { PublicSettings } from "@/lib/settings";

const LINKS = [
  {
    title: "The resort",
    items: [["/explore", "Explore in 3D"], ["/facilities", "Facilities"], ["/gallery", "Gallery"], ["/contact", "Contact and location"]],
  },
  {
    title: "Your visit",
    items: [["/book", "Book your visit"], ["/my-bookings", "My bookings"], ["/how-to-book", "How booking works"], ["/policies", "Terms and cancellation"]],
  },
];

export function SiteFooter({ settings: s }: { settings: PublicSettings }) {
  return (
    <footer className="no-print bg-midnight pb-[var(--nav-h)] text-ivory/75">
      <div className="container-page grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1.2fr] lg:py-20">
        <div className="max-w-xs space-y-5">
          <Logo name={s.name} logoUrl={s.logoUrl} inverted />
          <p className="font-display text-2xl leading-snug text-ivory">{s.tagline}</p>
          <SocialLinks social={s.social} inverted />
        </div>
        {LINKS.map((group) => (
          <div key={group.title}>
            <h2 className="text-lg text-champagne">{group.title}</h2>
            <ul className="mt-2">
              {group.items.map(([href, label]) => (
                <li key={href}>
                  <Link href={href} className="inline-flex min-h-11 items-center hover:text-ivory lg:min-h-9">{label}</Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div>
          <h2 className="text-lg text-champagne">Find us</h2>
          <ul className="mt-3 space-y-3">
            {s.address ? <li>{s.address}</li> : null}
            {s.phone ? <li><a href={`tel:${s.phone}`} className="hover:text-ivory">{s.phone}</a></li> : null}
            {s.email ? <li><a href={`mailto:${s.email}`} className="break-words hover:text-ivory">{s.email}</a></li> : null}
            {!s.address && !s.phone && !s.email ? <li>Our address and phone number will be posted here soon.</li> : null}
            {s.operatingHours ? <li>{s.operatingHours}</li> : null}
          </ul>
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="container-page flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-5 text-sm text-ivory/60">
          <p>© {new Date().getFullYear()} {s.name}</p>
          <Link href="/auth/login?next=/admin" className="inline-flex min-h-11 items-center hover:text-ivory">Staff sign in</Link>
        </div>
      </div>
    </footer>
  );
}
