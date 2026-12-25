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
  await admin.from("rate_limits").delete().gte("hits", 0);
}
