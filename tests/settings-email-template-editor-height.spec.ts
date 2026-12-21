import { settingsTest as test, expect } from "./helpers/test-fixtures";

// ChurchAppsSupport#1830: the email template body editor was a 200px strip, too short for a real email.
test("the email template body editor is tall enough to work in, in both views", async ({ page }) => {
  await page.goto("/settings/email-templates");
  await page.getByTestId("new-email-template-button").click();

  const visual = page.locator(".editor-scroller");
  await expect(visual).toBeVisible();
  expect((await visual.boundingBox())!.height).toBeGreaterThanOrEqual(400);

  await page.getByRole("button", { name: "HTML Source" }).click();
  const source = page.getByPlaceholder("Enter HTML code...");
  await expect(source).toBeVisible();
  expect((await source.boundingBox())!.height).toBeGreaterThanOrEqual(300);
});
