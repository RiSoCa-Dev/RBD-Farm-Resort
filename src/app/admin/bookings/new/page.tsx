import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { getAllPeriods, getAllPools } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { StaffBookingForm } from "@/components/admin/staff-booking-form";
import { resortToday, isIsoDate } from "@/lib/dates";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "New reservation" };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("bookings.manage", "/admin/bookings/new");
  const sp = await searchParams;
  const [pools, periods] = await Promise.all([getAllPools(), getAllPeriods()]);
  const date = firstParam(sp.date);
  return (
    <>
      <Link href="/admin/bookings" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-royal hover:underline">
        <ArrowLeft className="size-4" /> Bookings
      </Link>
      <PageHeader title="New reservation" description="For walk-ins and phone bookings. All availability and capacity rules still apply." />
      <Card>
        <CardBody>
          <StaffBookingForm pools={pools} periods={periods} today={resortToday()} initial={{ pool: firstParam(sp.pool), date: isIsoDate(date) ? date : undefined }} />
        </CardBody>
      </Card>
    </>
  );
}
