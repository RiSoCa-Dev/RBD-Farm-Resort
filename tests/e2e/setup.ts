import { existsSync } from "node:fs";
import { OWNER, STAFF, db } from "./helpers";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

/** Creates two sign-ins and test receiving accounts in the local database. */
export default async function setup() {
  const host = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://missing.invalid").hostname;
  if (!["localhost", "127.0.0.1"].includes(host)) throw new Error("E2E tests only run against a local Supabase stack.");
  const admin = db();
  for (const [user, role, name] of [[OWNER, "super_admin", "Test Owner"], [STAFF, "staff", "Test Staff"]] as const) {
    const { data } = await admin.auth.admin.createUser({ ...user, email_confirm: true, user_metadata: { full_name: name } });
    if (data.user) await admin.from("user_roles").upsert({ user_id: data.user.id, role });
  }
  const set = (key: string, value: unknown) => admin.from("website_settings").update({ value }).eq("key", key);
  await set("booking.payment_methods", ["gcash", "maya", "cash"]);
  await set("booking.gcash", { account_name: "Local Test Account", account_number: "0900 000 0000", qr_image_url: null });
  await set("booking.maya", { account_name: "Local Test Account", account_number: "0900 000 0001", qr_image_url: null });
  // Only the pools have official prices. The room and event area get test rates here, as an owner would enter them.
  await admin.from("pools").update({ base_price: 1800, extra_guest_price: 300 }).eq("slug", "room");
  const { data: events } = await admin.from("pools").update({ extra_hour_price: 700, max_extra_hours: 6 }).eq("slug", "events").select("id, price_packages(id)").single();
  if (events && !events.price_packages.length) await admin.from("price_packages").insert({ pool_id: events.id, name: "Test event package", duration_minutes: 240, price: 3500 });
  // The local database is for tests only. Old test bookings would keep whole days reserved.
  await admin.from("bookings").update({ status: "cancelled" }).in("status", ["pending", "awaiting_payment", "payment_verification", "confirmed"]);
  await admin.from("rate_limits").delete().gte("hits", 0);
}
