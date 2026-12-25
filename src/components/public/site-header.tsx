"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/explore", label: "Explore" },
  { href: "/facilities", label: "Facilities" },
  { href: "/gallery", label: "Gallery" },
  { href: "/contact", label: "Contact" },
];

export function SiteHeader({ name, logoUrl }: { name: string; logoUrl: string | null }) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const home = pathname === "/";
  const clear = home && !scrolled;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header
      className={cn(
        "no-print top-0 z-50 pt-[env(safe-area-inset-top)] transition-colors duration-300",
        home ? "fixed inset-x-0" : "sticky",
        clear ? "bg-transparent" : "border-b border-line/70 bg-paper/95 backdrop-blur-md",
      )}
    >
      <div className="container-page flex h-16 items-center justify-between gap-4 lg:h-20">
        <Link href="/" aria-label={`${name} home`}>
          <Logo name={name} logoUrl={logoUrl} inverted={clear} />
        </Link>
        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative px-4 py-2.5 text-[15px] font-medium transition-colors after:absolute after:inset-x-4 after:bottom-1 after:h-px after:origin-left after:scale-x-0 after:bg-champagne after:transition-transform hover:after:scale-x-100",
                  clear ? "text-ivory" : "text-forest",
                  active && "after:scale-x-100",
                )}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="flex items-center gap-3">
          <Link href="/my-bookings" className={cn("hidden px-2 py-2.5 text-[15px] font-medium lg:block", clear ? "text-ivory" : "text-forest")}>
            My bookings
          </Link>
          {pathname === "/book" ? null : (
            <Button asChild variant="book" className="hidden lg:inline-flex">
              <Link href="/book">Book your visit</Link>
            </Button>
          )}
          <Link href="/contact" aria-label="Contact the resort" className={cn("grid size-11 place-items-center rounded-full lg:hidden", clear ? "text-ivory" : "text-forest")}>
            <MessageCircle className="size-[22px]" />
          </Link>
        </div>
      </div>
    </header>
  );
}
