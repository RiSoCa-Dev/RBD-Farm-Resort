"use client";
import { useRouter } from "next/navigation";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";

/** Calendar on a facility page: picking a date continues in the booking flow. */
export function FacilityCalendar({ facilityId, slug, lastDay }: { facilityId: string; slug: string; lastDay: string }) {
  const router = useRouter();
  return <AvailabilityCalendar facilityId={facilityId} lastDay={lastDay} onChange={(date) => router.push(`/book?facility=${slug}&date=${date}`)} />;
}
