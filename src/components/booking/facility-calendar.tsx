"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { AvailabilityCalendar } from "@/components/booking/availability-calendar";
import type { Way } from "@/lib/draft";
import { cn } from "@/lib/utils";

const LABEL: Record<Way, string> = { exclusive: "Whole pool", walk_in: "Walk-in" };

/** Calendar on a facility page: picking a date continues in the booking flow. */
export function FacilityCalendar({ facilityId, slug, lastDay, ways }: { facilityId: string; slug: string; lastDay: string; ways?: Way[] }) {
  const router = useRouter();
  const [way, setWay] = useState<Way | undefined>(ways?.[0]);
  return (
    <>
      {ways ? (
        <div role="group" aria-label="How would you like to visit?" className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-ivory p-1">
          {ways.map((w) => (
            <button key={w} type="button" aria-pressed={way === w} onClick={() => setWay(w)} className={cn("min-h-11 rounded-full text-sm font-semibold transition-colors", way === w ? "bg-forest text-ivory" : "text-forest")}>
              {LABEL[w]}
            </button>
          ))}
        </div>
      ) : null}
      <AvailabilityCalendar facilityId={facilityId} exclusive={way === "exclusive"} lastDay={lastDay} onChange={(date) => router.push(`/book?facility=${slug}&date=${date}${way ? `&way=${way}` : ""}`)} />
    </>
  );
}
