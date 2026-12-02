import { settingsTest as test, expect } from "./helpers/test-fixtures";

const CUSTOM_PROVIDER_URL = "https://custom-providers.test.churchapps.org/my-church-media.json";
const CUSTOM_MANIFEST = {
  engine: 1,
  id: "test-custom-church-media",
  name: "Test Custom Church Media",
  logos: { light: "", dark: "" },
  hosts: ["custom-providers.test.churchapps.org"],
  requiresAuth: false,
  capabilities: { browse: true, playlist: true, instructions: false, mediaLicensing: false },
  apiBase: "https://custom-providers.test.churchapps.org",
  datasets: {
    catalog: [
      { id: "ep1", title: "Sunday Kids Clip", url: "https://custom-providers.test.churchapps.org/ep1.mp4" }
    ]
  },
  routes: [
    { path: "/", browse: "map(datasets.catalog, c => folder(c.id, c.title, '/' + c.id, undefined, true))" },
    { path: "/:id", playlist: "with(find(datasets.catalog, c => c.id == params.id), item => item ? [file(item.id, item.title, item.url)] : null)" }
  ]
};

test("church can add, persist, and remove a custom content provider via settings", async ({ page }) => {
  await page.route(CUSTOM_PROVIDER_URL, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(CUSTOM_MANIFEST)
    });
  });

  await page.locator('[data-testid="settings-section-content-providers"]').click();
  const section = page.locator('[data-testid="settings-content-providers"]');
  await expect(section).toBeVisible({ timeout: 15000 });

  // Clean up any leftover entry from a prior aborted run
  const existingRemove = section.locator('[data-testid="remove-custom-provider-test-custom-church-media"]');
  if (await existingRemove.count()) {
    await existingRemove.click();
    await expect(section.locator('[data-testid="custom-provider-row-test-custom-church-media"]')).toHaveCount(0, { timeout: 10000 });
  }

  // Open Add Provider form and confirm validation rejects non-HTTPS URLs
  await section.locator('[data-testid="add-custom-provider-button"]').click();
  const addForm = page.locator('[data-testid="custom-provider-add-form"]');
  await expect(addForm).toBeVisible({ timeout: 10000 });

  const urlInput = addForm.locator('[data-testid="custom-provider-url-input"]');
  await urlInput.fill("http://insecure.example.com/provider.json");
  await addForm.locator('[data-testid="custom-provider-save-button"]').click();
  await expect(addForm.locator('[data-testid="custom-provider-error"]')).toContainText(/https:\/\//i);

  // Add a valid custom provider manifest from HTTPS URL
  await urlInput.fill(CUSTOM_PROVIDER_URL);
  await addForm.locator('[data-testid="custom-provider-save-button"]').click();

  const row = section.locator('[data-testid="custom-provider-row-test-custom-church-media"]');
  await expect(row).toBeVisible({ timeout: 15000 });
  await expect(row).toContainText("Test Custom Church Media");
  await expect(row).toContainText(CUSTOM_PROVIDER_URL);

  // Reload to confirm it persisted in the church's generic settings table
  await page.reload();
  await page.locator('[data-testid="settings-section-content-providers"]').click();
  await expect(page.locator('[data-testid="custom-provider-row-test-custom-church-media"]')).toBeVisible({ timeout: 15000 });

  // Confirm the custom provider shows up in Serving → Content Providers selector
  await page.goto("/serving/plans");
  const linkBtn = page.locator('[data-testid="link-new-provider-button"]');
  if (await linkBtn.isVisible({ timeout: 10000 }).catch(() => false)) {
    await linkBtn.click();
    await expect(page.locator('[data-testid="provider-option-test-custom-church-media"]')).toBeVisible({ timeout: 10000 });
  }

  // Clean up: remove the custom provider in Settings
  await page.goto("/settings#content-providers");
  const cleanupRow = page.locator('[data-testid="custom-provider-row-test-custom-church-media"]');
  await expect(cleanupRow).toBeVisible({ timeout: 15000 });
  await cleanupRow.locator('[data-testid="remove-custom-provider-test-custom-church-media"]').click();
  await expect(cleanupRow).toHaveCount(0, { timeout: 10000 });
});
