import { expect, test } from "@playwright/test";
import { day } from "./helpers";

// The service worker only runs in a production build (npm run build && npm start).
test("installable, and says so clearly when offline", async ({ page, context, request }) => {
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i: { sizes: string; purpose?: string }) => `${i.sizes} ${i.purpose ?? "any"}`)).toEqual(expect.arrayContaining(["192x192 any", "512x512 any", "512x512 maskable"]));
  for (const icon of manifest.icons as { src: string }[]) expect((await request.get(icon.src)).ok()).toBe(true);

  await page.goto("/");
  const active = await page.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 6000))]));
  test.skip(!active, "Development server: no service worker.");
  await page.reload();

  // Private pages and answers must never be kept on the device.
  await page.goto("/my-bookings");
  await page.goto(`/book?facility=public-pool&date=${day(9)}`);
  const kept = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(kept.filter((p) => /^\/(api|admin|auth|my-bookings|account|book)(\/|$)/.test(p))).toEqual([]);

  await context.setOffline(true);
  await page.goto("/facilities/room").catch(() => undefined);
  await expect(page.getByRole("heading", { name: /offline|connection/i })).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("heading", { name: /Room/ }).first()).toBeVisible();
});
