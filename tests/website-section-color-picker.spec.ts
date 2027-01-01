import { expect, siteTest as test } from "./helpers/test-fixtures";

// The section editor opens in a narrow side panel, so the background color picker
// has to shrink to its own column and leave the text color swatches clickable.
test("section background color picker leaves the text color swatches clickable", async ({ page }) => {
  await page.locator('[data-testid="edit-content-button"]').first().click();
  const sectionWrapper = page.locator(".sectionEditWrapper").first();
  await expect(sectionWrapper).toBeVisible({ timeout: 30000 });
  await sectionWrapper.hover();
  await sectionWrapper.locator('[data-testid="section-toolbar-settings"]').click();

  const details = page.locator("#sectionDetailsBox");
  await expect(details).toBeVisible({ timeout: 10000 });
  await details.getByRole("tab", { name: "Custom" }).click();
  await details.getByTestId("background-type-select").getByRole("combobox").click();
  await page.getByRole("option", { name: "Color", exact: true }).click();

  const picker = details.locator(".react-colorful");
  await expect(picker).toBeVisible();

  const sample = details.getByText("Sample Text", { exact: true });
  const swatches = (label: string) => details.locator("label").filter({ hasText: label }).first().locator("xpath=../following-sibling::table[1]//a");

  // Start from the dark swatch so picking the light one is a visible change.
  await swatches("Text Color").last().click();
  const darkText = await sample.evaluate(el => getComputedStyle(el).color);

  for (const label of ["Text Color", "Link Color"]) {
    const pickerBox = (await picker.boundingBox())!;
    const swatchBox = (await swatches(label).first().boundingBox())!;
    expect(pickerBox.x + pickerBox.width, `picker must not cover the first ${label} swatch`).toBeLessThanOrEqual(swatchBox.x);
  }

  await swatches("Text Color").first().click({ timeout: 5000 });
  await expect(sample).not.toHaveCSS("color", darkText);
});
