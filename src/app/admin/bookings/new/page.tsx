import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { getStaffCatalog } from "@/server/admin-data";
import { PageHeader } from "@/components/admin/page-header";
import { Card, CardBody } from "@/components/ui/card";
import { StaffBookingForm } from "@/components/admin/staff-booking-form";
import { resortToday, isIsoDate } from "@/lib/dates";
import { firstParam } from "@/lib/utils";

export const metadata: Metadata = { title: "New booking" };

export default async function NewBookingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("bookings.manage", "/admin/bookings/new");
  const sp = await searchParams;
  const catalog = await getStaffCatalog();
  const date = firstParam(sp.date);
  return (
    <>
      <Link href="/admin/bookings" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-palm hover:underline">
        <ArrowLeft className="size-4" /> Bookings
      </Link>
      <PageHeader title="New booking" description="For walk-ins and phone bookings. The same availability and guest limits apply." />
      <Card>
        <CardBody>
          <StaffBookingForm catalog={catalog} today={resortToday()} initial={{ facility: firstParam(sp.pool), date: isIsoDate(date) ? date : undefined }} idempotencyKey={crypto.randomUUID()} />
        </CardBody>
      </Card>
    </>
  );
}
