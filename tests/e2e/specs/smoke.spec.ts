import { test, expect } from "@playwright/test";

// Seeded CEO from `apps/api/prisma/seed.ts`. Override via env when the seeded
// account has already had its temporary password rotated.
const CEO_EMAIL = process.env.SEED_CEO_EMAIL ?? "ahsanalialliedsoftwareengineers01@gmail.com";
const CEO_PASSWORD = process.env.SEED_CEO_PASSWORD ?? process.env.SEED_TEMP_PASSWORD ?? "Allied@2026";
const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";

/**
 * Phase 7 smoke suite — exercises the high-value flows end-to-end against the
 * built artifacts. Kept intentionally narrow: deeper feature coverage lives in
 * unit/integration tests; here we just prove the deploy is alive.
 */
test.describe("Portal smoke", () => {
  test("health + readiness endpoints respond", async ({ request }) => {
    const h = await request.get(`${API_URL}/api/v1/healthz`);
    expect(h.status()).toBe(200);
    const r = await request.get(`${API_URL}/api/v1/readyz`);
    // Redis is optional — accept 200; 503 only if db is down.
    expect([200, 503]).toContain(r.status());
  });

  // The login form uses placeholders "Enter User Name" / "Enter Password" and
  // a button labelled "Login" — locator-by-placeholder is the most stable
  // selector we have until the design system gives every Field a real htmlFor.
  const signIn = async (page: import("@playwright/test").Page) => {
    await page.goto("/login");
    await page.getByPlaceholder(/user name/i).fill(CEO_EMAIL);
    await page.getByPlaceholder(/password/i).fill(CEO_PASSWORD);
    await page.getByRole("button", { name: /^login$|signing in/i }).click();
  };

  test("CEO can log in and reach the dashboard", async ({ page }) => {
    await signIn(page);

    // After the first sign-in the seed account may be forced to change password.
    // Either land on /dashboard or get bounced to /change-password.
    await page.waitForURL(/\/(dashboard|change-password)/, { timeout: 15_000 });
    expect(page.url()).toMatch(/\/(dashboard|change-password)/);
  });

  test("CEO can post an announcement and see it in the list", async ({ page }) => {
    await signIn(page);
    await page.waitForURL(/\/(dashboard|change-password)/);
    test.skip(page.url().includes("change-password"), "Password change required — skipping post-login flows");

    await page.goto("/announcements");
    const title = `E2E announcement ${Date.now()}`;
    // Composer is the first form on the page; first textbox = title.
    await page.locator('form input[type="text"], form input:not([type])').first().fill(title);
    await page.locator("form textarea").first().fill("Posted by Playwright smoke suite.");
    await page.getByRole("button", { name: /post announcement/i }).click();

    await expect(page.getByText(title, { exact: false })).toBeVisible({ timeout: 10_000 });
  });
});
