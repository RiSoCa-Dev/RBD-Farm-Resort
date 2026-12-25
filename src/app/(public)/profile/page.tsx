import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, FileText, HelpCircle, LayoutDashboard, LogIn, LogOut, MessageCircle, Ticket, UserRound } from "lucide-react";
import { LookupForm } from "@/components/booking/lookup-form";
import { InstallCard } from "@/components/pwa/install";
import { getSessionUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };

export default async function ProfilePage() {
  const user = await getSessionUser();
  const links = [
    ...(user?.isStaff ? [{ href: "/admin", icon: LayoutDashboard, label: "Resort dashboard" }] : []),
    ...(user ? [{ href: "/account", icon: Ticket, label: "Bookings on my account" }] : [{ href: "/auth/login?next=/account", icon: LogIn, label: "Sign in" }, { href: "/auth/signup", icon: UserRound, label: "Create an account" }]),
    { href: "/how-to-book", icon: HelpCircle, label: "How booking works" },
    { href: "/policies", icon: FileText, label: "Terms and cancellation" },
    { href: "/contact", icon: MessageCircle, label: "Contact the resort" },
  ];
  return (
    <div className="container-page grid gap-8 py-8 sm:py-14 lg:grid-cols-2 lg:gap-16">
      <div>
        <h1 className="text-4xl text-forest sm:text-5xl">{user?.fullName ? `Hello, ${user.fullName.split(" ")[0]}` : "Profile"}</h1>
        <p className="mt-2 text-lg text-slate">{user ? user.email : "Your bookings, your way. An account is optional."}</p>
        <ul className="mt-7 divide-y divide-line border-y border-line">
          {links.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className="flex min-h-14 items-center gap-4 font-medium text-forest hover:text-palm">
                <l.icon className="size-5 text-bronze" aria-hidden="true" /> <span className="flex-1">{l.label}</span> <ChevronRight className="size-5 text-slate" aria-hidden="true" />
              </Link>
            </li>
          ))}
          {user ? (
            <li>
              <form action="/auth/signout" method="post">
                <button type="submit" className="flex min-h-14 w-full cursor-pointer items-center gap-4 text-left font-medium text-forest"><LogOut className="size-5 text-bronze" aria-hidden="true" /> Sign out</button>
              </form>
            </li>
          ) : null}
        </ul>
        <InstallCard className="mt-8" />
      </div>
      <section className="self-start rounded-[2rem] border border-line bg-white p-6 shadow-soft sm:p-9 max-lg:order-first">
        <h2 className="text-2xl text-forest">Open your booking</h2>
        <p className="mb-6 mt-1 text-slate">Use the reference and code from your voucher.</p>
        <LookupForm />
      </section>
    </div>
  );
}
