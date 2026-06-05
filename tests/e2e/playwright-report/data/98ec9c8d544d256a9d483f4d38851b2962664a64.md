# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: smoke.spec.ts >> Portal smoke >> CEO can post an announcement and see it in the list
- Location: specs\smoke.spec.ts:40:7

# Error details

```
Test timeout of 60000ms exceeded.
```

```
Error: page.waitForURL: Test timeout of 60000ms exceeded.
=========================== logs ===========================
waiting for navigation until "load"
  navigated to "http://localhost:3000/login"
============================================================
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - banner [ref=e3]:
      - generic [ref=e4]:
        - img "Allied Software Engineers" [ref=e6]
        - generic [ref=e7]:
          - generic [ref=e8]: Allied Software Engineers
          - generic [ref=e9]: Comprehensive Management System for CEO, Admin, Employees & Interns
    - main [ref=e10]:
      - generic [ref=e11]:
        - heading "Allied Software Engineers Portal" [level=1] [ref=e12]
        - paragraph [ref=e13]: CEO • Admin • Employee • Intern Management System
      - generic [ref=e15]:
        - generic [ref=e17]:
          - img "Allied Software Engineers" [ref=e20]
          - heading "Integrated Management Portal" [level=2] [ref=e21]
          - paragraph [ref=e22]: Comprehensive platform for managing CEO operations, administrative tasks, employee supervision, and intern development with attendance tracking, task management, and performance evaluation.
          - generic [ref=e23]:
            - generic [ref=e24]: "Instructions:"
            - list [ref=e26]:
              - listitem [ref=e27]:
                - generic [ref=e28]: •
                - generic [ref=e29]: Please utilize your Username and Password provided by the administrator.
              - listitem [ref=e30]:
                - generic [ref=e31]: •
                - generic [ref=e32]: For technical queries, please contact the system administrator.
              - listitem [ref=e33]:
                - generic [ref=e34]: •
                - generic [ref=e35]: "Access is role-based: Admin, Employee, Intern, and CEO portals."
        - generic [ref=e37]:
          - generic [ref=e38]:
            - heading "Login Your Account" [level=2] [ref=e39]
            - paragraph [ref=e40]: Enter your credentials to access the portal
          - generic [ref=e41]:
            - generic [ref=e42]: User Name
            - generic [ref=e43]:
              - img [ref=e44]
              - textbox "Enter User Name" [ref=e47]: ceo@allied.example
          - generic [ref=e48]:
            - generic [ref=e49]: Password
            - generic [ref=e50]:
              - img [ref=e51]
              - textbox "Enter Password" [ref=e54]: ChangeMe!Now123
          - generic [ref=e55]: Invalid credentials
          - button "Login" [ref=e56] [cursor=pointer]:
            - img [ref=e57]
            - text: Login
          - paragraph [ref=e60]: "Note: Use credentials provided by your administrator."
      - generic [ref=e61]:
        - text: © Copyright All Rights Reserved 2026
        - text: Allied Software Engineers || Automation Department
  - alert [ref=e62]
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | const CEO_EMAIL = process.env.SEED_CEO_EMAIL ?? "ceo@allied.example";
  4  | const CEO_PASSWORD = process.env.SEED_CEO_PASSWORD ?? "ChangeMe!Now123";
  5  | const API_URL = process.env.E2E_API_URL ?? "http://localhost:4000";
  6  | 
  7  | /**
  8  |  * Phase 7 smoke suite — exercises the high-value flows end-to-end against the
  9  |  * built artifacts. Kept intentionally narrow: deeper feature coverage lives in
  10 |  * unit/integration tests; here we just prove the deploy is alive.
  11 |  */
  12 | test.describe("Portal smoke", () => {
  13 |   test("health + readiness endpoints respond", async ({ request }) => {
  14 |     const h = await request.get(`${API_URL}/api/v1/healthz`);
  15 |     expect(h.status()).toBe(200);
  16 |     const r = await request.get(`${API_URL}/api/v1/readyz`);
  17 |     // Redis is optional — accept 200; 503 only if db is down.
  18 |     expect([200, 503]).toContain(r.status());
  19 |   });
  20 | 
  21 |   // The login form uses placeholders "Enter User Name" / "Enter Password" and
  22 |   // a button labelled "Login" — locator-by-placeholder is the most stable
  23 |   // selector we have until the design system gives every Field a real htmlFor.
  24 |   const signIn = async (page: import("@playwright/test").Page) => {
  25 |     await page.goto("/login");
  26 |     await page.getByPlaceholder(/user name/i).fill(CEO_EMAIL);
  27 |     await page.getByPlaceholder(/password/i).fill(CEO_PASSWORD);
  28 |     await page.getByRole("button", { name: /^login$|signing in/i }).click();
  29 |   };
  30 | 
  31 |   test("CEO can log in and reach the dashboard", async ({ page }) => {
  32 |     await signIn(page);
  33 | 
  34 |     // After the first sign-in the seed account may be forced to change password.
  35 |     // Either land on /dashboard or get bounced to /change-password.
  36 |     await page.waitForURL(/\/(dashboard|change-password)/, { timeout: 15_000 });
  37 |     expect(page.url()).toMatch(/\/(dashboard|change-password)/);
  38 |   });
  39 | 
  40 |   test("CEO can post an announcement and see it in the list", async ({ page }) => {
  41 |     await signIn(page);
> 42 |     await page.waitForURL(/\/(dashboard|change-password)/);
     |                ^ Error: page.waitForURL: Test timeout of 60000ms exceeded.
  43 |     test.skip(page.url().includes("change-password"), "Password change required — skipping post-login flows");
  44 | 
  45 |     await page.goto("/announcements");
  46 |     const title = `E2E announcement ${Date.now()}`;
  47 |     // Composer is the first form on the page; first textbox = title.
  48 |     await page.locator('form input[type="text"], form input:not([type])').first().fill(title);
  49 |     await page.locator("form textarea").first().fill("Posted by Playwright smoke suite.");
  50 |     await page.getByRole("button", { name: /post announcement/i }).click();
  51 | 
  52 |     await expect(page.getByText(title, { exact: false })).toBeVisible({ timeout: 10_000 });
  53 |   });
  54 | });
  55 | 
```