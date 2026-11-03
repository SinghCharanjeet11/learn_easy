import { defineConfig, devices } from "@playwright/test";

/**
 * Browser smoke tests against a running stack (web on E2E_BASE_URL, API on NEXT_PUBLIC_API_URL).
 * Start it first, e.g. `docker compose up` or the API + `npm run dev`, then run `npm run e2e`.
 */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
