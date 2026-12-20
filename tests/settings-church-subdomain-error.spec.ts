import { type Page } from "@playwright/test";
import { settingsTest as test, expect } from "./helpers/test-fixtures";

// Sentry B1-ADMIN-E2: saving Church Info with a subdomain the Api refuses (401 with
// "Please enter only lower case letters and numbers for the subdomain...") left the save
// promise rejected and unhandled, so the form sat open with no explanation. The Api's
// reason must appear on the subdomain field, and nothing may reach the page as an error.
test.describe("Church info subdomain errors", () => {
  test("shows the Api's subdomain message instead of failing silently", async ({ page }: { page: Page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await expect(page.locator('[data-testid="settings-section-church-info"]')).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="small-button-edit"]').first().dispatchEvent("click");
    const subDomain = page.locator('[name="subDomain"]');
    await expect(subDomain).toBeVisible({ timeout: 10000 });
    await subDomain.fill("Grace Church");
    const post = page.waitForResponse((r) => r.url().endsWith("/membership/churches") && r.request().method() === "POST", { timeout: 15000 });
    await page.locator("#section-church-info").getByRole("button", { name: "Save" }).click();
    expect((await post).status()).toBe(401);
    await expect(page.locator('[data-testid="subdomain-input"]')).toContainText("lower case letters and numbers", { timeout: 10000 });
    await expect(subDomain).toBeVisible();
    expect(pageErrors.filter((m) => /subdomain/i.test(m))).toEqual([]);
  });
});
