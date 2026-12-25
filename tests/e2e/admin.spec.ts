import { expect, test, type Page } from "@playwright/test";
import { OWNER, STAFF, day, db, signIn } from "./helpers";

test.beforeEach(async () => void (await db().from("rate_limits").delete().gte("hits", 0)));

const main = (page: Page) => page.locator("main");

async function book(name: string, date: string, status = "confirmed") {
  const admin = db();
  const { data: pool } = await admin.from("pools").select("id").eq("slug", "public-pool").single();
  const { data: periods } = await admin.from("booking_periods").select("id").eq("pool_id", pool!.id).order("sort_order", { ascending: false }).limit(1);
  const { data, error } = await admin.rpc("create_reservation", {
    p_pool_id: pool!.id,
    p_selection: { date, period_id: periods![0].id, adults: 2 },
    p_contact: { full_name: name, mobile: "09175550199", email: `${Date.now()}@example.test` },
  });
  if (error) throw error;
  const b = data as { id: string; reference: string };
  // Walk-in rules are tested elsewhere; here a confirmed booking is enough.
  if (status !== "pending") await admin.from("bookings").update({ status }).eq("id", b.id);
  return b;
}

test("owner creates, edits and confirms a walk-in private pool booking", async ({ page }) => {
  const date = day(60 + Math.floor(Math.random() * 100)); // a fresh day, so the test can run again on the same database
  await signIn(page, OWNER);
  await page.goto(`/admin/bookings/new?date=${date}`);
  await page.getByLabel("Facility").selectOption({ label: "Private Pool" });
  await page.getByText("Private Basic").click();
  await page.getByRole("button", { name: /1:00 PM to 4:00 PM/ }).click();
  await expect(page.getByText("₱2,500.00").last()).toBeVisible();
  await page.getByRole("button", { name: "Create booking" }).click();
  // What was chosen stays on screen when a field is missing.
  await expect(page.getByText("Please check the highlighted fields.")).toBeVisible();
  await expect(page.getByText("₱2,500.00").last()).toBeVisible();
  await page.getByLabel("Guest's full name").fill("Walk-in Guest");
  await page.getByLabel("Mobile number").fill("0917 555 0123");
  await page.getByRole("button", { name: "Create booking" }).click();
  await page.waitForURL(/\/admin\/bookings\/[0-9a-f-]{36}/);
  await expect(page.getByRole("heading", { name: "Walk-in Guest" })).toBeVisible();

  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await page.getByRole("button", { name: /Change schedule/ }).click();
  await expect(page.getByRole("button", { name: "1:00 PM to 4:00 PM", exact: true })).toBeEnabled();
  await page.getByRole("dialog").getByText("Private Extended").click();
  await page.getByRole("dialog").getByRole("button", { name: /10:00 AM to/ }).click();
  await page.getByLabel("Reason for change (logged)").fill("Guest asked for more time");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(main(page).getByText("₱4,500.00").first()).toBeVisible();

  await page.getByRole("button", { name: "Record payment" }).click();
  await page.getByRole("dialog").getByLabel("Amount (₱)").fill("1350");
  await page.getByRole("dialog").getByRole("button", { name: "Record payment" }).click();
  await expect(main(page).getByText("Confirmed").first()).toBeVisible();
  await expect(main(page).getByText("₱3,150.00").first()).toBeVisible();
});

test("staff check a guest in with the voucher code, and see nothing else", async ({ page }, info) => {
  const b = await book(`Arriving ${info.project.name}`, day(info.project.name === "phone" ? 26 : 27));
  // Moved to right now, so the test works at any hour.
  const hour = 3600_000;
  await db().from("bookings").update({ booking_date: day(0), end_date: null, start_at: new Date(Date.now() - hour).toISOString(), end_at: new Date(Date.now() + 3 * hour).toISOString() }).eq("id", b.id);
  const { data } = await db().from("booking_checkins").select("token").eq("booking_id", b.id).single();
  await signIn(page, STAFF);
  await page.goto(`/admin/check-in?c=${data!.token}`);
  await expect(page.getByRole("heading", { name: `Arriving ${info.project.name}` })).toBeVisible();
  await expect(page.getByText("Collect ₱")).toBeVisible();
  await page.getByRole("button", { name: "Check in", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Check in" }).click();
  await expect(page.getByText(/Checked in .* by Test Staff/)).toBeVisible();

  await page.goto(`/admin/check-in?c=${"0".repeat(48)}`);
  await expect(main(page).getByRole("alert")).toBeVisible();
  for (const path of ["/admin/settings", "/admin/payments", "/admin/users", "/admin/pools/rates"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/forbidden/);
  }
});

test("a price change reaches the website, and old bookings keep their price", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "Changes shared prices, so it runs once.");
  const old = await book("Old Price", day(25), "pending");
  await signIn(page, OWNER);
  await page.goto("/admin/pools");
  await page.getByRole("listitem").filter({ hasText: "Public Pool" }).getByRole("link", { name: "Edit" }).click();
  await page.getByLabel("Adult price (₱)").fill("175");
  await page.getByRole("button", { name: "Save facility" }).click();
  await expect(page.getByText(/Facility saved/)).toBeVisible();
  await page.goto("/facilities/public-pool");
  await expect(page.getByText("₱175").first()).toBeVisible();
  const { data } = await db().from("bookings").select("total_amount").eq("id", old.id).single();
  expect(Number(data!.total_amount)).toBe(300);
  await db().from("pools").update({ base_price: 150 }).eq("slug", "public-pool");
});

test("blocking a date closes it for guests", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "One run is enough.");
  await signIn(page, OWNER);
  await page.goto("/admin/pools");
  await page.getByRole("button", { name: "Block dates" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Facility").selectOption({ label: "Event Area" });
  await dialog.getByLabel("From date").fill(day(33));
  await dialog.getByLabel("To date").fill(day(33));
  await dialog.getByLabel("Reason").fill("Stage repair");
  await dialog.getByRole("button", { name: "Schedule" }).click();
  await expect(page.getByText(/Stage repair/).first()).toBeVisible();
  const { data: pool } = await db().from("pools").select("id").eq("slug", "events").single();
  const res = await page.request.get(`/api/day?facility=${pool!.id}&date=${day(33)}&minutes=240`);
  const slots = ((await res.json()) as { slots: { status: string }[] }).slots;
  expect(slots.length).toBeGreaterThan(0);
  expect(slots.every((s) => s.status !== "available")).toBe(true);
});

test("signed-out visitors can't open the admin area or its data", async ({ page, request }) => {
  await page.goto("/admin/bookings");
  await expect(page).toHaveURL(/auth\/login/);
  expect((await request.get("/api/admin/export/bookings")).status()).toBe(403);
  expect((await request.post("/api/webhooks/paymongo", { data: {} })).status()).toBe(404);
  expect((await request.get("/api/cron/reminders")).status()).toBe(401);
});
