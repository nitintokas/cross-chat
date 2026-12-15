import { defineConfig, devices } from "@playwright/test";

// Runs against the end-to-end stack (`npm run test:e2e` starts it): its own API and web server on
// the `cross_e2e` database, which `global-setup.ts` empties before every run. Development data is
// never touched.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
