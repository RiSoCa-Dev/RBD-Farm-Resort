import Link from "next/link";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import type { PublicSettings } from "@/lib/settings";
import { SocialLinks } from "@/components/public/social-links";

export function SiteFooter({ settings }: { settings: PublicSettings }) {
  const year = new Date().getFullYear();
  return (
    <footer className="relative mt-24 bg-navy text-white/80">
      <div className="absolute inset-x-0 -top-px h-10 -translate-y-full rotate-180 wave-divider" aria-hidden="true" />
      <div className="container-page grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-4">
          <Logo name={settings.name} logoUrl={settings.logoUrl} inverted />
          {settings.footerText ? <p className="text-sm leading-relaxed">{settings.footerText}</p> : null}
          <SocialLinks social={settings.social} inverted />
        </div>
        <div>
          <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-sun">Explore</h3>
          <ul className="mt-4 space-y-2 text-sm">
            {[
              ["/pools", "Our Pools"],
              ["/amenities", "Amenities"],
              ["/gallery", "Gallery"],
              ["/how-to-book", "How to Book"],
              ["/contact", "Contact"],
            ].map(([href, label]) => (
              <li key={href}>
                <Link href={href} className="hover:text-white">
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-sun">Bookings</h3>
          <ul className="mt-4 space-y-2 text-sm">
            <li><Link href="/book" className="hover:text-white">Book a pool</Link></li>
            <li><Link href="/track" className="hover:text-white">Track your booking</Link></li>
            <li><Link href="/account" className="hover:text-white">My account</Link></li>
            <li><Link href="/policies" className="hover:text-white">Terms &amp; cancellation policy</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="font-sans text-sm font-semibold uppercase tracking-wider text-sun">Visit us</h3>
          <ul className="mt-4 space-y-3 text-sm">
            {settings.address ? (
              <li className="flex gap-2"><MapPin className="mt-0.5 size-4 shrink-0 text-sun" />{settings.address}</li>
            ) : null}
            {settings.phone ? (
              <li className="flex gap-2"><Phone className="mt-0.5 size-4 shrink-0 text-sun" /><a href={`tel:${settings.phone}`} className="hover:text-white">{settings.phone}</a></li>
            ) : null}
            {settings.email ? (
              <li className="flex gap-2"><Mail className="mt-0.5 size-4 shrink-0 text-sun" /><a href={`mailto:${settings.email}`} className="hover:text-white">{settings.email}</a></li>
            ) : null}
            {settings.operatingHours ? (
              <li className="flex gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-sun" />{settings.operatingHours}</li>
            ) : null}
            {!settings.address && !settings.phone && !settings.email ? (
              <li className="text-white/60">Contact details will be published soon.</li>
            ) : null}
          </ul>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-white/60 sm:flex-row sm:items-center sm:justify-between">
          <p>© {year} {settings.name}. All rights reserved.</p>
          <Link href="/auth/login" className="hover:text-white">Staff sign in</Link>
        </div>
      </div>
    </footer>
  );
}
