"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarPlus, Compass, Home, Images, UserRound } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/book", label: "Book", icon: CalendarPlus },
  { href: "/gallery", label: "Gallery", icon: Images },
  { href: "/profile", label: "Profile", icon: UserRound },
];
const PROFILE = ["/profile", "/my-bookings", "/account"];

/** Page frame. The booking flow has its own action bar, and Explore fills the screen, so both adjust it. */
export function SiteShell({ header, footer, children }: { header: React.ReactNode; footer: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname();
  const booking = path === "/book";
  const full = path === "/explore";
  return (
    <MotionConfig reducedMotion="user">
    <div className={cn("flex min-h-dvh flex-col", !booking && "has-bottom-nav")}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-full focus:bg-champagne focus:px-4 focus:py-2 focus:text-forest">
        Skip to content
      </a>
      {header}
      <main id="main" className="flex-1">{children}</main>
      {full || booking ? null : footer}
      {booking ? null : <BottomNav path={path} />}
    </div>
    </MotionConfig>
  );
}

function BottomNav({ path }: { path: string }) {
  return (
    <nav aria-label="Main" className="no-print fixed inset-x-0 bottom-0 z-50 border-t border-line bg-paper/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden">
      <ul className="mx-auto grid h-[4.25rem] max-w-md grid-cols-5 items-center px-1">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? path === "/" : href === "/profile" ? PROFILE.some((p) => path.startsWith(p)) : path.startsWith(href);
          const book = href === "/book";
          return (
            <li key={href} className="relative">
              <Link href={href} onClick={() => haptic()} aria-current={active ? "page" : undefined} className={cn("flex h-[4.25rem] flex-col items-center justify-center gap-1 text-[11px] font-semibold", active || book ? "text-forest" : "text-slate")}>
                {active ? <motion.span layoutId="tab" className="absolute top-0 h-[3px] w-8 rounded-b-full bg-forest" transition={{ type: "spring", stiffness: 480, damping: 38 }} aria-hidden="true" /> : null}
                {book ? (
                  <span className="-mt-7 grid size-[52px] place-items-center rounded-full bg-champagne text-midnight shadow-lift ring-4 ring-paper">
                    <Icon className="size-6" aria-hidden="true" />
                  </span>
                ) : (
                  <Icon className="size-[22px]" strokeWidth={active ? 2.3 : 1.8} aria-hidden="true" />
                )}
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
