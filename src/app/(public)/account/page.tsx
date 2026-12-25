import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarCheck, LayoutDashboard, LogOut } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { BookingStatusBadge } from "@/components/shared/status-badge";
import { formatDate, peso } from "@/lib/format";
import type { BookingStatus } from "@/types";

export const metadata: Metadata = { title: "My bookings", robots: { index: false } };

interface Row {
  id: string;
  reference: string;
  booking_date: string;
  status: BookingStatus;
  total_amount: number;
  pools: { name: string } | null;
  schedule_label: string | null;
  booking_periods: { name: string } | null;
}

export default async function AccountPage() {
  const user = await getSessionUser();
  if (!user) redirect("/auth/login?next=/account");
  const supabase = await createClient();
  // RLS returns only bookings whose customer record is linked to this account.
  const { data } = await supabase
    .from("bookings")
    .select("id, reference, booking_date, status, total_amount, pools(name), schedule_label, booking_periods(name), customers!inner(user_id)")
    .eq("customers.user_id", user.id)
    .order("booking_date", { ascending: false });
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="container-page py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl text-forest sm:text-5xl">Hello{user.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}</h1>
          <p className="mt-1 text-slate">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.isStaff ? (
            <Button asChild variant="navy">
              <Link href="/admin"><LayoutDashboard /> Admin dashboard</Link>
            </Button>
          ) : null}
          <Button asChild variant="book">
            <Link href="/book"><CalendarCheck /> New booking</Link>
          </Button>
          <form action="/auth/signout" method="post">
            <Button type="submit" variant="outline"><LogOut /> Sign out</Button>
          </form>
        </div>
      </div>
      <Card className="mt-8">
        {rows.length === 0 ? (
          <EmptyState
            icon={<CalendarCheck />}
            title="No bookings linked to your account yet"
            description="Bookings made while signed in with this email appear here. Open any other booking with its reference and code."
            action={<Button asChild variant="outline"><Link href="/my-bookings">Open a booking</Link></Button>}
          />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={r.id}>
                <Link href={`/my-bookings/${r.reference}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-ivory/60">
                  <div>
                    <p className="font-semibold text-forest">{r.pools?.name} · {formatDate(r.booking_date, "long")}</p>
                    <p className="text-xs text-slate">{r.reference} · {r.schedule_label ?? r.booking_periods?.name}</p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-forest">{peso(r.total_amount)}</span>
                    <BookingStatusBadge status={r.status} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
