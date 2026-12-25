import { Clock, Mail, MapPin, Navigation, Phone } from "lucide-react";
import { ContactForm } from "@/components/public/contact-form";
import { SocialLinks } from "@/components/public/social-links";
import { Button } from "@/components/ui/button";
import type { PublicSettings } from "@/lib/settings";

/** Google Maps link from the owner's coordinates, or the link they pasted. Never guessed. */
export function directionsUrl(s: PublicSettings): string | null {
  const { lat, lng } = s.mapCoordinates;
  if (lat !== null && lng !== null) return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  return s.mapUrl || null;
}

export function ContactBlock({ settings: s }: { settings: PublicSettings }) {
  const directions = directionsUrl(s);
  const items = [
    { icon: MapPin, label: "Address", value: s.address, href: null },
    { icon: Phone, label: "Phone", value: s.phone, href: `tel:${s.phone}` },
    { icon: Mail, label: "Email", value: s.email, href: `mailto:${s.email}` },
    { icon: Clock, label: "Opening hours", value: s.operatingHours, href: null },
  ].filter((i) => i.value);

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-20">
      <div>
        <ul className="space-y-6">
          {!s.address && !s.phone && !s.email ? <li className="text-lg text-slate">Our address and phone number will be posted here soon. Until then, send us a message and we&apos;ll get back to you.</li> : null}
          {items.map((item) => (
            <li key={item.label} className="flex gap-4">
              <item.icon className="mt-1 size-5 shrink-0 text-bronze" aria-hidden="true" />
              <div>
                <p className="text-sm text-slate">{item.label}</p>
                {item.href ? <a href={item.href} className="break-words text-lg font-medium text-forest underline-offset-4 hover:underline">{item.value}</a> : <p className="text-lg font-medium text-forest">{item.value}</p>}
              </div>
            </li>
          ))}
        </ul>
        {directions ? (
          <Button asChild className="mt-8"><a href={directions} target="_blank" rel="noopener noreferrer"><Navigation /> Get directions</a></Button>
        ) : null}
        <div className="mt-8"><SocialLinks social={s.social} /></div>
      </div>
      <div className="rounded-[2rem] bg-white p-6 shadow-soft sm:p-9"><ContactForm /></div>
    </div>
  );
}
