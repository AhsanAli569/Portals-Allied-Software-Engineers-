import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright E2E configuration (Phase 7).
 *
 * Spins up the API + web servers using their built `start` scripts (built in
 * the previous CI step) and points the browser at http://localhost:3000.
 *
 * Locally:
 *   pnpm --filter @portals/api build && pnpm --filter @portals/web build
 *   pnpm --filter @portals/api prisma:deploy && pnpm --filter @portals/api seed
 *   pnpm --filter @portals/e2e test
 */
const WEB_URL = process.env.E2E_WEB_URL ?? "http://localhost:3000";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";

export default defineConfig({
  testDir: "./specs",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false, // shared DB → keep tests serial
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI
    ? [["github"], ["html", { open: "never" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_URL,
    trace: "on-first-retry",
    video: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : [
        {
          // API: pre-built dist + prisma migrations already applied + seed run.
          command: "node ../../apps/api/dist/apps/api/src/index.js",
          url: `${API_URL}/api/v1/healthz`,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: {
            NODE_ENV: "production",
            API_PORT: "4000",
            DATABASE_URL: process.env.DATABASE_URL ?? "",
            JWT_ACCESS_SECRET: process.env.JWT_ACCESS_SECRET ?? "test_access_secret_change_me_please",
            JWT_REFRESH_SECRET: process.env.JWT_REFRESH_SECRET ?? "test_refresh_secret_change_me_please",
            CORS_ORIGINS: WEB_URL,
            PUBLIC_WEB_URL: WEB_URL,
            LOG_LEVEL: "warn",
          },
        },
        {
          command: "node ../../apps/web/.next/standalone/apps/web/server.js",
          url: WEB_URL,
          reuseExistingServer: !process.env.CI,
          timeout: 120_000,
          env: {
            NODE_ENV: "production",
            PORT: "3000",
            HOSTNAME: "0.0.0.0",
            NEXT_PUBLIC_API_URL: `${API_URL}/api/v1`,
          },
        },
      ],
});
