import { expect, test, type Page } from "@playwright/test";
import { OWNER, day, signIn } from "./helpers";

const SIZES = [
  [360, 800],
  [375, 812],
  [390, 844],
  [393, 873],
  [412, 915],
  [820, 1180],
  [1440, 900],
] as const;
const PAGES = ["/", "/explore", "/facilities", "/facilities/public-pool", "/facilities/room", `/book?facility=private-pool&date=${day(12)}`, "/book", "/my-bookings", "/gallery", "/how-to-book", "/policies", "/contact", "/profile", "/auth/login"];
const ADMIN = ["/admin", "/admin/check-in", "/admin/bookings", "/admin/bookings/new", "/admin/calendar", "/admin/pools", "/admin/pools/rates", "/admin/payments", "/admin/customers", "/admin/reports", "/admin/expenses", "/admin/employees", "/admin/settings", "/admin/content", "/admin/content?tab=gallery", "/admin/content?tab=reviews", "/admin/users", "/admin/activity", "/admin/notifications"];

test.describe.configure({ mode: "parallel" });

/** No page may scroll sideways, break or log an error, at any of these sizes. */
async function check(page: Page, paths: string[], sizes: readonly (readonly [number, number])[]) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`${page.url()} ${e.message}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()} ${m.text()}`));
  for (const path of paths) {
    const res = await page.goto(path, { waitUntil: "load" });
    if (!res?.ok()) problems.push(`${path} answered ${res?.status()}`);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(80);
      const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (extra > 0) problems.push(`${path} is ${extra}px too wide at ${width}x${height}`);
    }
  }
  expect(problems).toEqual([]);
}

// Half the pages per test keeps each one short. "?quality=none" shows the still picture: 3D has its own test.
const plain = PAGES.map((p) => (p === "/" || p === "/explore" ? `${p}?quality=none` : p));
for (const part of [0, 1]) {
  test(`public pages fit every screen (${part + 1})`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "Sizes are set inside the test.");
    await check(page, plain.filter((_, i) => i % 2 === part), SIZES);
  });
  test(`admin pages fit every screen (${part + 1})`, async ({ page }, info) => {
    test.skip(info.project.name !== "phone", "Sizes are set inside the test.");
    await signIn(page, OWNER);
    await check(page, ADMIN.filter((_, i) => i % 2 === part), [SIZES[0], SIZES[2], SIZES[5], SIZES[6]]);
  });
}

test("Explore draws the resort in 3D and opens a facility", async ({ page }) => {
  test.setTimeout(80_000);
  await page.goto("/explore?quality=low");
  await expect(page.locator("canvas")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/Drag to explore|based on the resort.s site plan/)).toHaveCount(0);
  // Software rendering draws less than one frame a second, so the moving label needs time to settle.
  await page.getByRole("button", { name: /Private Pool/ }).first().click({ timeout: 25_000 });
  await expect(page.getByRole("link", { name: /Book/ }).first()).toBeVisible();
});

test("without WebGL the resort is still explorable and bookable", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return /webgl/.test(type) ? null : (original as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/explore");
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.getByRole("button", { name: /Event Hall/ }).first().click();
  await expect(page.getByRole("link", { name: /Book/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
