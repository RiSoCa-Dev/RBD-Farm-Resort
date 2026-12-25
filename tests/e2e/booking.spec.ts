import { expect, test } from "@playwright/test";
import { RECEIPT, day, db, fillContact, next, pay } from "./helpers";

test.describe.configure({ mode: "parallel" });
// Every test shares one address, so the hourly booking limit would stop the suite.
test.beforeEach(async () => void (await db().from("rate_limits").delete().gte("hits", 0)));

test("walk-in: 4 guests and 2 cottages cost 1,400, paid by GCash with a receipt", async ({ page }) => {
  await page.goto(`/book?facility=public-pool&way=walk_in&date=${day(5)}`);
  await page.getByText("Morning Session").first().click();
  await next(page);
  await page.getByRole("button", { name: "More: Children" }).click();
  await page.getByRole("button", { name: "More: Children" }).click();
  await page.getByRole("button", { name: "More: Cottages" }).click();
  await page.getByRole("button", { name: "More: Cottages" }).click();
  await expect(page.getByText("₱1,400").first()).toBeVisible(); // 4 x 100 + 2 x 500
  await fillContact(page, "Public Guest");
  await next(page);
  await expect(page.getByText("Public Guest")).toBeVisible();
  await next(page);
  const ref = await pay(page, "GCash", "Reserve and pay deposit");
  await expect(page.getByText("₱420").first()).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({ name: "receipt.png", mimeType: "image/png", buffer: RECEIPT });
  await page.getByLabel(/reference number/i).fill(`T${Date.now()}`);
  await page.getByRole("button", { name: /send|submit/i }).click();
  await expect.poll(async () => (await db().from("bookings").select("status").eq("reference", ref).single()).data?.status).toBe("payment_verification");
  const { data } = await db().from("bookings").select("status, payments(status, amount)").eq("reference", ref).single();
  // An uploaded screenshot is never a confirmed payment.
  expect(data!.payments[0].status).toBe("pending");
});

test("private pool: 4,500 for the whole day, paid at the resort", async ({ page }) => {
  await page.goto(`/book?facility=private-pool&date=${day(6)}`);
  await expect(page.getByRole("button", { name: "8:00 AM to 10:00 PM" })).toHaveAttribute("aria-pressed", "true");
  await next(page);
  await expect(page.getByRole("button", { name: "More: Cottages" })).toHaveCount(0);
  await fillContact(page, "Private Guest");
  await next(page);
  await expect(page.getByText("₱4,500").first()).toBeVisible();
  await next(page);
  await pay(page, "Pay at the resort", "Send booking request");
  await expect(page.getByText(/waiting|not confirmed|review/i).first()).toBeVisible();

  // The same day is now closed to everyone else.
  await page.goto(`/book?facility=private-pool&date=${day(6)}`);
  await expect(page.getByText("This date is already reserved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Continue", exact: true })).toBeDisabled();
});

test("whole public pool: 9,000 with no entrance or cottage fees, and walk-ins close", async ({ page, request }) => {
  await page.goto("/book");
  await expect(page.getByRole("button", { name: /Public Pool, walk-in.*₱100/ })).toBeVisible();
  await page.goto(`/book?facility=public-pool&way=exclusive&date=${day(18)}`);
  await expect(page.getByRole("button", { name: "8:00 AM to 10:00 PM" })).toHaveAttribute("aria-pressed", "true");
  await next(page);
  await expect(page.getByRole("button", { name: "More: Cottages" })).toHaveCount(0);
  for (let i = 0; i < 10; i++) await page.getByRole("button", { name: "More: Adults" }).click();
  await expect(page.getByRole("button", { name: "More: Adults" })).toBeDisabled(); // 30 guests at most
  await fillContact(page, "Whole Pool Guest");
  await next(page);
  await expect(page.getByText("₱9,000").first()).toBeVisible();
  await expect(page.getByText(/entrance|cottage/i).filter({ visible: true })).toHaveCount(0);
  await next(page);
  await pay(page, "Pay at the resort", "Send booking request");

  await page.goto(`/book?facility=public-pool&way=walk_in&date=${day(18)}`);
  await expect(page.getByText(/no walk-in entrance/)).toBeVisible();
  const { data: pool } = await db().from("pools").select("id, booking_periods(id)").eq("slug", "public-pool").single();
  const guest = { facilityId: pool!.id, fullName: "Late Walkin", mobile: "09175550104", email: "", paymentMethod: "cash", acceptTerms: true, idempotencyKey: crypto.randomUUID() };
  const res = await request.post("/api/bookings", { data: { ...guest, selection: { date: day(18), period_id: pool!.booking_periods[0].id, adults: 1 } } });
  expect((await res.json()).code).toBe("SLOT_TAKEN");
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
  await page.goto(`/book?facility=public-pool&way=walk_in&date=${day(12)}`);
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
  await expect(page.getByRole("button", { name: "8:00 AM to 10:00 PM" })).toHaveAttribute("aria-pressed", "true");
  await next(page);
  await fillContact(page, "Slow Guest");
  await next(page);
  await expect(page.getByText("₱4,500").first()).toBeVisible();
  await next(page);
  const { data: pool } = await db().from("pools").select("id, price_packages(id)").eq("slug", "private-pool").single();
  const res = await request.post("/api/bookings", {
    data: { facilityId: pool!.id, selection: { date: day(14), package_id: pool!.price_packages[0].id, adults: 2 }, fullName: "Fast Guest", mobile: "09175550102", email: "", paymentMethod: "cash", acceptTerms: true, idempotencyKey: crypto.randomUUID() },
  });
  expect(res.status(), await res.text()).toBeLessThan(300);
  await page.getByText("Pay at the resort", { exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Send booking request" }).click();
  await expect(page.getByRole("alert").first()).toContainText(/already reserved/i);
});

test("a booking opens with its reference and code, and with nothing less", async ({ page, browser }) => {
  await page.goto(`/book?facility=public-pool&way=walk_in&date=${day(15)}`);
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
  expect(Number(data!.total_amount)).toBe(100);
  for (const date of ["2020-01-01", "not-a-date", "2030-02-31"]) {
    const bad = await request.post("/api/bookings", { data: { ...base, selection: { ...sel, date }, idempotencyKey: crypto.randomUUID() } });
    expect(bad.status()).toBeGreaterThanOrEqual(400);
  }
});

test("receipts must be real images or PDFs, and belong to the guest's own booking", async ({ page, request }) => {
  await page.goto(`/book?facility=public-pool&way=walk_in&date=${day(17)}`);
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
  const res = await request.post(`/api/bookings/${ref}/payments`, { multipart: { amount: "60", method: "gcash", externalReference: "X123456", proof: { name: "r.png", mimeType: "image/png", buffer: RECEIPT } } });
  expect(res.status()).toBeGreaterThanOrEqual(400);
  const { data } = await db().from("bookings").select("payments(id)").eq("reference", ref).single();
  expect(data!.payments).toEqual([]);
});
