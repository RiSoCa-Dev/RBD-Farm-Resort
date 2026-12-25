"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bell,
  BookOpen,
  CalendarDays,
  ChartColumn,
  CreditCard,
  ExternalLink,
  History,
  Images,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  ScanLine,
  Settings,
  ShieldCheck,
  UserCog,
  Users,
  Waves,
  X,
  type LucideIcon,
} from "lucide-react";
import { LogoMark } from "@/components/shared/logo";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface NavItem {
  href: string;
  label: string;
  icon: string;
}

const ICONS: Record<string, LucideIcon> = {
  overview: LayoutDashboard,
  checkin: ScanLine,
  bookings: BookOpen,
  calendar: CalendarDays,
  pools: Waves,
  customers: Users,
  payments: CreditCard,
  expenses: Receipt,
  reports: ChartColumn,
  employees: UserCog,
  content: Images,
  notifications: Bell,
  users: ShieldCheck,
  activity: History,
  settings: Settings,
};

export function AdminShell({
  nav,
  user,
  unread,
  children,
}: {
  nav: NavItem[];
  user: { name: string; email: string; roles: string };
  unread: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  // Live refresh when new notifications arrive (Supabase Realtime, RLS-filtered).
  useEffect(() => {
    let supabase: ReturnType<typeof createClient> | null = null;
    try {
      supabase = createClient();
    } catch {
      return;
    }
    const channel = supabase
      .channel("admin-notifications")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => router.refresh())
      .subscribe();
    return () => {
      supabase?.removeChannel(channel);
    };
  }, [router]);

  const sidebar = (
    <div className="flex h-full flex-col bg-forest text-white/80">
      <div className="flex items-center gap-3 px-5 py-5">
        <LogoMark className="size-9" />
        <div className="leading-tight">
          <p className="font-display text-base font-semibold text-white">RBD Farm and Resort</p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-champagne">Resort admin</p>
        </div>
      </div>
      <nav aria-label="Admin" className="flex-1 overflow-y-auto px-3 pb-4">
        <ul className="space-y-0.5">
          {nav.map((item) => {
            const Icon = ICONS[item.icon] ?? LayoutDashboard;
            const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors",
                    active ? "bg-white/10 text-white" : "hover:bg-white/5 hover:text-white",
                  )}
                >
                  {active ? <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-champagne" aria-hidden="true" /> : null}
                  <Icon className={cn("size-[18px]", active ? "text-champagne" : "text-white/60")} aria-hidden="true" />
                  {item.label}
                  {item.icon === "notifications" && unread > 0 ? (
                    <span className="ml-auto rounded-full bg-champagne px-2 py-0.5 text-[11px] font-bold text-forest">{unread > 99 ? "99+" : unread}</span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="border-t border-white/10 p-4">
        <p className="truncate text-sm font-semibold text-white">{user.name || user.email}</p>
        <p className="truncate text-xs text-white/60">{user.roles}</p>
        <div className="mt-3 flex gap-2">
          <Link href="/" target="_blank" className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-xs font-semibold hover:bg-white/15">
            <ExternalLink className="size-3.5" /> Website
          </Link>
          <form action="/auth/signout" method="post" className="flex-1">
            <button type="submit" className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-white/10 px-2 py-2 text-xs font-semibold hover:bg-white/15">
              <LogOut className="size-3.5" /> Sign out
            </button>
          </form>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-mist">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 lg:block no-print">{sidebar}</aside>
      {open ? (
        <div className="fixed inset-0 z-40 lg:hidden no-print" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-midnight/60" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72">{sidebar}</div>
          <button type="button" onClick={() => setOpen(false)} className="absolute left-74 top-4 grid size-10 place-items-center rounded-full bg-white text-forest" aria-label="Close navigation">
            <X className="size-5" />
          </button>
        </div>
      ) : null}
      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-white/90 px-4 backdrop-blur lg:hidden no-print">
          <button type="button" onClick={() => setOpen(true)} className="grid size-10 place-items-center rounded-full text-forest hover:bg-ivory" aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
          <span className="font-display font-semibold text-forest">RBD Farm and Resort Admin</span>
          <Link href="/admin/notifications" className="relative grid size-10 place-items-center rounded-full text-forest hover:bg-ivory" aria-label={`Notifications (${unread} unread)`}>
            <Bell className="size-5" />
            {unread > 0 ? <span className="absolute right-2 top-2 size-2 rounded-full bg-champagne" /> : null}
          </Link>
        </header>
        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
