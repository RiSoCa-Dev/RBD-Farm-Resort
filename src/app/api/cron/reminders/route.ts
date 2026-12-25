import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { emailConfigured, sendBookingUpdate } from "@/lib/email";
import { getPublicSettings } from "@/lib/settings";
import { createAdminClient, isAdminClientConfigured } from "@/lib/supabase/admin";

export const maxDuration = 60;

interface Reminder {
  id: string;
  reference: string;
  email: string;
  guest: string;
  facility: string;
  schedule: string;
  booking_date: string;
  balance_due: number;
}

function authorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Once a day: emails guests whose confirmed visit is tomorrow. Each booking is claimed once, so reruns don't repeat. */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!isAdminClientConfigured() || !emailConfigured()) return NextResponse.json({ result: "Email is not set up, so no reminders were sent." });
  const { data, error } = await createAdminClient().rpc("claim_reminders");
  if (error) return NextResponse.json({ error: "Could not load reminders" }, { status: 500 });
  const { name } = await getPublicSettings();
  const counts = { sent: 0, failed: 0, skipped: 0 };
  for (const r of (data ?? []) as Reminder[]) {
    const outcome = await sendBookingUpdate("reminder", { id: r.id, reference: r.reference, guest: r.guest, email: r.email, facility: r.facility, schedule: r.schedule, date: r.booking_date, balance: Number(r.balance_due) }, name).catch(() => "failed" as const);
    counts[outcome]++;
  }
  return NextResponse.json(counts);
}
