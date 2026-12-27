import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
/** An address that is already published, such as the public demo. */
const EXTERNAL_URL = process.env.E2E_BASE_URL;

/**
 * E2E runs against a production build in demo mode: deterministic data, no
 * backend required, same code path as the public demo.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: EXTERNAL_URL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    locale: "pt-BR"
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /navigation\.spec\.ts/ }
  ],
  webServer: EXTERNAL_URL ? undefined : {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: { COSTINTEL_DATA_SOURCE: "demo", NEXT_TELEMETRY_DISABLED: "1" }
  }
});
