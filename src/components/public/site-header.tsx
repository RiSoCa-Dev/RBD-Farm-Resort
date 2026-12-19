"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Menu, X, CalendarCheck } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/pools", label: "Pools" },
  { href: "/gallery", label: "Gallery" },
  { href: "/amenities", label: "Amenities" },
  { href: "/how-to-book", label: "How to Book" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 border-b transition-all duration-300",
        scrolled ? "border-line/80 bg-white/90 shadow-soft backdrop-blur-md" : "border-transparent bg-white",
      )}
    >
      <div className="container-page flex h-18 items-center justify-between gap-4 py-3">
        <Link href="/" aria-label={`${name} home`} onClick={() => setOpen(false)}>
          <Logo name={name} logoUrl={logoUrl} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                  active ? "bg-pale text-royal" : "text-navy hover:text-royal",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-2">
          <Link href="/track" className="hidden text-sm font-medium text-navy hover:text-royal sm:block">
            Track booking
          </Link>
          <Button asChild variant="book" size="md" className="hidden sm:inline-flex">
            <Link href="/book">
              <CalendarCheck /> Book Now
            </Link>
          </Button>
          <button
            type="button"
            className="grid size-10 place-items-center rounded-full text-navy hover:bg-pale lg:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav id="mobile-nav" aria-label="Mobile" className="border-t border-line bg-white lg:hidden">
          <div className="container-page flex flex-col gap-1 py-4">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-3 py-3 text-base font-medium text-navy hover:bg-pale"
              >
                {item.label}
              </Link>
            ))}
            <Link href="/track" onClick={() => setOpen(false)} className="rounded-xl px-3 py-3 text-base font-medium text-navy hover:bg-pale">
              Track booking
            </Link>
            <Button asChild variant="book" size="lg" className="mt-2">
              <Link href="/book" onClick={() => setOpen(false)}>
                <CalendarCheck /> Book Now
              </Link>
            </Button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
