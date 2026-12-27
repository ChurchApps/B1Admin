import { loggedInTest as test, expect } from "./helpers/test-fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("the AI New Page dialog scrolls and keeps Save on screen on a phone", async ({ page }) => {
  await page.goto("/site/pages");
  await page.getByTestId("add-page-button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("template-ai-button").click();
  await dialog.getByTestId("ai-prompt-input").getByRole("textbox").fill(Array(8).fill("A page for our youth ministry").join("\n"));

  // Checked before anything clicks or focuses the footer: Playwright would scroll a clipped button into view.
  const save = dialog.getByRole("button", { name: "Save", exact: true });
  const title = dialog.locator("[name=title]");
  for (const viewport of [{ width: 390, height: 844 }, { width: 440, height: 800 }]) {
    await page.setViewportSize(viewport);
    await expect(save).toBeInViewport({ ratio: 1 });
    await dialog.hover({ position: { x: 100, y: 200 } });
    await page.mouse.wheel(0, 2000);
    await expect(title).toBeInViewport({ ratio: 1 });
    // The pinned footer must not sit on top of the last field.
    await expect.poll(async () => (await title.boundingBox())!.y + (await title.boundingBox())!.height)
      .toBeLessThanOrEqual((await save.boundingBox())!.y);
  }
});

test("the page settings dialog keeps Save on screen on a phone held sideways", async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/site/pages");
  await page.getByTestId("page-settings-button").first().click();
  await expect(page.getByRole("dialog").getByRole("button", { name: "Save", exact: true })).toBeInViewport({ ratio: 1 });
});
