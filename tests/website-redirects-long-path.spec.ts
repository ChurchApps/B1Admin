import { test, expect } from "@playwright/test";
import { login } from "./helpers/auth";
import { navigateTo } from "./helpers/navigation";

// A redirect whose To Path is a long URL with no spaces must not push the row's
// delete button past the edge of the Redirects card, where the card clips it.
const LONG_URL = "https://gracechurch.sharepoint.com/sites/Ministries/Shared%20Documents/Forms/AllItems.aspx?id=%2Fsites%2FMinistries%2FShared%20Documents%2FYouth%2FSignups%2F2026&viewid=8f3c2a1e";

test("redirect delete button stays inside the card for a long To Path", async ({ page }) => {
  const fromPath = "/youth-signups-" + Date.now();
  await login(page);
  await navigateTo(page, "appearance");

  await page.locator('[data-testid="redirect-from-input"] input').fill(fromPath);
  await page.locator('[data-testid="redirect-to-input"] input').fill(LONG_URL);
  await page.locator('[data-testid="redirect-add"]').click();

  const row = page.locator('[data-testid="redirect-row"]', { hasText: fromPath });
  await expect(row).toBeVisible({ timeout: 10000 });
  const deleteButton = row.locator('[data-testid="redirect-delete"]');
  const card = page.locator(".MuiCard-root", { has: deleteButton });

  const cardBox = (await card.boundingBox())!;
  const buttonBox = (await deleteButton.boundingBox())!;
  expect(buttonBox.x + buttonBox.width, "delete button right edge must be inside the card").toBeLessThanOrEqual(cardBox.x + cardBox.width);

  await deleteButton.click();
  await expect(row).toHaveCount(0, { timeout: 10000 });
});
