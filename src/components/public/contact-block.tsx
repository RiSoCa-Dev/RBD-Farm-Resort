import { Clock, Mail, MapPin, Phone } from "lucide-react";
import type { PublicSettings } from "@/lib/settings";
import { ContactForm } from "@/components/public/contact-form";
import { SocialLinks } from "@/components/public/social-links";

export function ContactBlock({ settings }: { settings: PublicSettings }) {
  const items = [
    settings.address && { icon: MapPin, label: "Location", value: settings.address, href: settings.mapUrl || undefined },
    settings.phone && { icon: Phone, label: "Phone", value: settings.phone, href: `tel:${settings.phone}` },
    settings.email && { icon: Mail, label: "Email", value: settings.email, href: `mailto:${settings.email}` },
    settings.operatingHours && { icon: Clock, label: "Operating hours", value: settings.operatingHours },
  ].filter(Boolean) as { icon: typeof MapPin; label: string; value: string; href?: string }[];

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_1.3fr]">
      <div className="rounded-[var(--radius-card)] bg-navy p-8 text-white shadow-lift">
        <h3 className="text-2xl font-semibold">Get in touch</h3>
        <p className="mt-2 text-sm text-white/70">Questions about pools, dates or events? Send us a message.</p>
        <ul className="mt-8 space-y-5">
          {items.length === 0 ? <li className="text-sm text-white/70">Contact details will be published soon.</li> : null}
          {items.map((item) => (
            <li key={item.label} className="flex gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-sun">
                <item.icon className="size-5" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-xs font-semibold uppercase tracking-wider text-white/60">{item.label}</span>
                {item.href ? (
                  <a href={item.href} className="font-medium hover:text-sun" {...(item.href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
                    {item.value}
                  </a>
                ) : (
                  <span className="font-medium">{item.value}</span>
                )}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-8">
          <SocialLinks social={settings.social} inverted />
        </div>
      </div>
      <div className="rounded-[var(--radius-card)] border border-line bg-white p-8 shadow-soft">
        <ContactForm />
      </div>
    </div>
  );
}
