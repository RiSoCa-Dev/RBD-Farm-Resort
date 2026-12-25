import { createClient } from "@supabase/supabase-js";
import { expect, type Page } from "@playwright/test";

export const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

export const OWNER = { email: "owner@example.test", password: "Local-test-owner-1" };
export const STAFF = { email: "staff@example.test", password: "Local-test-staff-1" };

/** YYYY-MM-DD in Manila, n days from now. */
export const day = (n: number) => new Date(Date.now() + 8 * 3600_000 + n * 86400_000).toISOString().slice(0, 10);

/** A small valid PNG used as a payment receipt. */
export const RECEIPT = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

export const next = (page: Page) => page.getByRole("button", { name: "Continue", exact: true }).click();

export async function fillContact(page: Page, name: string, email = "") {
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Mobile number").fill("0917 555 0101");
  if (email) await page.getByLabel("Email (optional)").fill(email);
}

export async function pay(page: Page, method: string, button: string | RegExp) {
  await page.getByText(method, { exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: button }).click();
  await page.waitForURL(/\/my-bookings\/RBD-/, { timeout: 30_000 });
  const reference = page.url().match(/RBD-\d{4}-\d{6}/)![0];
  await expect(page.getByText(reference).first()).toBeVisible();
  return reference;
}

export async function signIn(page: Page, user: { email: string; password: string }, next = "/admin") {
  await page.goto(`/auth/login?next=${next}`);
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === next);
}
