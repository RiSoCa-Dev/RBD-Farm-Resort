import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests. They need the app running against a LOCAL Supabase stack:
 *   supabase start && supabase db reset && npm run build && npm start
 * They create bookings, so the setup refuses to run against anything but localhost.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const executablePath = process.env.E2E_CHROMIUM_PATH || undefined;
const launchOptions = { executablePath, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] };

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 40_000,
  expect: { timeout: 10_000 },
  workers: 2,
  reporter: [["list"]],
  globalSetup: "./tests/e2e/setup.ts",
  use: { baseURL, launchOptions, actionTimeout: 8_000, trace: "retain-on-failure", screenshot: "only-on-failure" },
  projects: [
    { name: "phone", use: { ...devices["Pixel 7"], launchOptions } },
    { name: "desktop", use: { viewport: { width: 1440, height: 900 }, launchOptions }, testMatch: /(admin|layout)\.spec\.ts/ },
  ],
});
