import { expect, test } from "@playwright/test";
import { RECEIPT, day, db, fillContact, next, pay } from "./helpers";

test.describe.configure({ mode: "parallel" });
// Every test shares one address, so the hourly booking limit would stop the suite.
test.beforeEach(async () => void (await db().from("rate_limits").delete().gte("hits", 0)));

test("public pool: 2 adults and 2 children cost 500, paid by GCash with a receipt", async ({ page }) => {
  await page.goto(`/book?facility=public-pool&date=${day(5)}`);
  await page.getByText("Morning Session").first().click();
  await next(page);
  await page.getByRole("button", { name: "More: Children" }).click();
  await page.getByRole("button", { name: "More: Children" }).click();
  await expect(page.getByText("₱500").first()).toBeVisible();
  await fillContact(page, "Public Guest");
  await next(page);
  await expect(page.getByText("Public Guest")).toBeVisible();
  await next(page);
  const ref = await pay(page, "GCash", "Reserve and pay deposit");
  await expect(page.getByText("₱150").first()).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: RECEIPT });
  await page.getByLabel(/reference number/i).fill(`T${Date.now()}`);
  await page.getByRole("button", { name: /send|submit/i }).click();
  await expect.poll(async () => (await db().from("bookings").select("status").eq("reference", ref).single()).data?.status).toBe("payment_verification");
  const { data } = await db().from("bookings").select("status, payments(status, amount)").eq("reference", ref).single();
  // An uploaded screenshot is never a confirmed payment.
  expect(data!.payments[0].status).toBe("pending");
});

test("private pool: choose a package and start time, pay at the resort", async ({ page }) => {
  await page.goto(`/book?facility=private-pool&date=${day(6)}`);
  await page.getByText("Private Basic").first().click();
  await page.getByRole("button", { name: /9:00 AM to 12:00 PM/ }).click();
  await next(page);
  await fillContact(page, "Private Guest");
  await next(page);
  await expect(page.getByText("₱2,500").first()).toBeVisible();
  await next(page);
  await pay(page, "Pay at the resort", "Send booking request");
  await expect(page.getByText(/waiting|not confirmed|review/i).first()).toBeVisible();

  // The same time is now closed to everyone else.
  await page.goto(`/book?facility=private-pool&date=${day(6)}`);
  await page.getByText("Private Basic").first().click();
  await expect(page.getByRole("button", { name: /10:00 AM to 1:00 PM, not available/ })).toBeDisabled();
});

test("room: two nights with one additional guest", async ({ page }) => {
  await page.goto(`/book?facility=room&date=${day(8)}`);
  await page.getByRole("button", { name: "More: Nights" }).click();
  await next(page);
  await page.getByRole("button", { name: "More: Adults" }).click();
  await page.getByRole("button", { name: "More: Adults" }).click();
  await expect(page.getByText("₱4,200").first()).toBeVisible(); // 2 x 1,800 + 2 x 300
  await fillContact(page, "Room Guest");
  await next(page);
  await next(page);
  await pay(page, "Maya", "Reserve and pay deposit");
});

test("event area: asks for the event type", async ({ page }) => {
  await page.goto(`/book?facility=events&date=${day(9)}`);
  await page.getByRole("button", { name: /1:00 PM to 5:00 PM/ }).click();
  await next(page);
  await fillContact(page, "Event Guest");
  await next(page);
  await expect(page.getByText("Tell us what kind of event it is.")).toBeVisible();
  await page.getByLabel("Type of event").fill("Birthday");
  await page.getByLabel("Setup requirements (optional)").fill("Cake table near the garden");
  await next(page);
  await next(page);
  await pay(page, "Pay at the resort", "Send booking request");
});

test("a retry after a lost connection does not book twice", async ({ page }) => {
  await page.goto(`/book?facility=public-pool&date=${day(12)}`);
  await page.getByText("Evening Session").first().click();
  await next(page);
  await fillContact(page, "Retry Guest");
  await next(page);
  await next(page);
  await page.getByText("Pay at the resort", { exact: true }).click();
  await page.getByRole("checkbox").check();
  let calls = 0;
  await page.route("**/api/bookings", async (route) => {
    calls += 1;
    if (calls > 1) return route.continue();
    await route.fetch(); // The server saves the booking...
    await route.abort("connectionreset"); // ...but the reply never arrives.
  });
  const send = page.getByRole("button", { name: "Send booking request" });
  await send.click();
  await expect(page.getByRole("alert").filter({ hasText: /connection|again/i })).toBeVisible();
  await send.click();
  await page.waitForURL(/my-bookings\/RBD-/);
  const { count } = await db().from("bookings").select("id", { count: "exact", head: true }).eq("contact_name", "Retry Guest").gte("created_at", new Date(Date.now() - 60_000).toISOString());
  expect(count).toBe(1);
});

test("someone else takes the slot first", async ({ page, request }) => {
  await page.goto(`/book?facility=private-pool&date=${day(14)}`);
  await page.getByText("Private Basic").first().click();
  await page.getByRole("button", { name: /9:00 AM to 12:00 PM/ }).click();
  await next(page);
  await fillContact(page, "Slow Guest");
  await next(page);
  await expect(page.getByText("₱2,500").first()).toBeVisible();
  await next(page);
  const { data: pool } = await db().from("pools").select("id, price_packages(id, name)").eq("slug", "private-pool").single();
  const res = await request.post("/api/bookings", {
    data: { facilityId: pool!.id, selection: { date: day(14), package_id: pool!.price_packages.find((p) => p.name === "Private Basic")!.id, start_time: "10:00", adults: 2 }, fullName: "Fast Guest", mobile: "09175550102", email: "", paymentMethod: "cash", acceptTerms: true, idempotencyKey: crypto.randomUUID() },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  await page.getByText("Pay at the resort", { exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByRole("alert").first()).toContainText(/already reserved/i);
});

test("a booking opens with its reference and code, and with nothing less", async ({ page, browser }) => {
  await page.goto(`/book?facility=public-pool&date=${day(15)}`);
  await page.getByText("Morning Session").first().click();
  await next(page);
  await fillContact(page, "Lookup Guest");
  await next(page);
  await next(page);
  const ref = await pay(page, "Pay at the resort", "Send booking request");
  const code = (await page.locator("body").innerText()).match(/\b[0-9A-F]{5}-[0-9A-F]{5}\b/)![0];

  const other = await (await browser.newContext()).newPage();
  await other.goto(`/my-bookings/${ref}`);
  await expect(other.getByText("Lookup Guest")).toHaveCount(0);
  await other.goto("/my-bookings");
  await other.getByLabel("Booking reference").fill(ref);
  await other.getByLabel("Verification code").fill("00000-00000");
  await other.getByRole("button", { name: "Find my booking" }).click();
  await expect(other.getByRole("alert").first()).toBeVisible();
  await other.getByLabel("Booking reference").fill(ref);
  await other.getByLabel("Verification code").fill(code);
  await other.getByRole("button", { name: "Find my booking" }).click();
  await other.waitForURL(`**/my-bookings/${ref}`);
  await expect(other.getByText("Lookup Guest").first()).toBeVisible();
});

test("the server ignores prices sent by the browser and rejects bad dates", async ({ request }) => {
  const { data: pool } = await db().from("pools").select("id, booking_periods(id)").eq("slug", "public-pool").single();
  const base = { facilityId: pool!.id, fullName: "Api Guest", mobile: "09175550103", email: "", paymentMethod: "cash", acceptTerms: true };
  const sel = { date: day(16), period_id: pool!.booking_periods[0].id, adults: 1 };
  const ok = await request.post("/api/bookings", { data: { ...base, selection: { ...sel, total: 1, price: 1 }, total_amount: 1, idempotencyKey: crypto.randomUUID() } });
  const { reference } = await ok.json();
  const { data } = await db().from("bookings").select("total_amount").eq("reference", reference).single();
  expect(Number(data!.total_amount)).toBe(150);
  for (const date of ["2020-01-01", "not-a-date", "2030-02-31"]) {
    const bad = await request.post("/api/bookings", { data: { ...base, selection: { ...sel, date }, idempotencyKey: crypto.randomUUID() } });
    expect(bad.status()).toBeGreaterThanOrEqual(400);
  }
});

test("receipts must be real images or PDFs, and belong to the guest's own booking", async ({ page, request }) => {
  await page.goto(`/book?facility=public-pool&date=${day(17)}`);
  await page.getByText("Afternoon Session").first().click();
  await next(page);
  await fillContact(page, "Upload Guest");
  await next(page);
  await next(page);
  const ref = await pay(page, "GCash", "Reserve and pay deposit");
  await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: Buffer.from("<script>alert(1)</script>") });
  await page.getByLabel(/reference number/i).fill("FAKE123456");
  await page.getByRole("button", { name: /send|submit/i }).click();
  await expect(page.getByText(/Unsupported file/).first()).toBeVisible();
  // Someone else, without the private link or code.
  const res = await request.post(`/api/bookings/${ref}/payments`, { multipart: { amount: "90", method: "gcash", externalReference: "X123456", proof: { name: "r.png", mimeType: "image/png", buffer: RECEIPT } } });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  const { data } = await db().from("bookings").select("payments(id)").eq("reference", ref).single();
  expect(data!.payments).toEqual([]);
});
