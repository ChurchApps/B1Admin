import { loggedInTest as test, expect } from "./helpers/test-fixtures";

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test("phone lists fit the screen and keep their actions visible", async ({ page }) => {
  for (const [url, selector] of [
    ["/forms", "[data-testid^=print-form-button]"],
    ["/calendars", "[data-testid^=manage-calendar]"],
    ["/site/blocks", "[data-testid^=rename-block]"],
    ["/email-templates", "tbody button"]
  ]) {
    await page.goto(url);
    const action = page.locator(selector).first();
    await expect(action).toBeVisible();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await expect(action).toBeInViewport({ ratio: 1 });
      await expect(action.locator("xpath=ancestor::td")).toHaveCSS("opacity", "1");
    }
  }
});

test("the household directory keeps names and selection on phones and restores photos on desktop", async ({ page }) => {
  await page.goto("/people");
  const row = page.getByTestId("household-row").first();
  await expect(row.locator("a").first()).toBeVisible();
  await expect(row.getByRole("checkbox")).toBeVisible();
  await expect(row.locator(".MuiAvatarGroup-root")).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(row.locator(".MuiAvatarGroup-root")).toBeVisible();
});

test("mobile tab actions sit below the visibility label", async ({ page }) => {
  await page.goto("/mobile/navigation");
  const item = page.locator("li[data-nested]").first();
  const edit = item.getByRole("button", { name: "Edit", exact: true });
  await expect(edit).toBeVisible();
  const text = await item.locator(".MuiListItemText-root").boundingBox();
  expect((await edit.boundingBox())!.y).toBeGreaterThanOrEqual(text!.y + text!.height);
});

test("pagination at phone width needs no sideways scrolling", async ({ page }) => {
  for (const url of ["/serving/songs", "/settings/audit-log"]) {
    await page.goto(url);
    const pager = page.locator(".MuiTablePagination-root").first();
    await expect(pager).toBeVisible();
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => pager.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    }
  }
});

test("a failed service request can be retried without reloading the page", async ({ page }) => {
  let attempts = 0;
  await page.route("**/content/streamingServices", route => {
    attempts++;
    return attempts === 1
      ? route.fulfill({ status: 500, json: { error: { message: "Internal Server Error" } } })
      : route.fulfill({ json: [] });
  });
  await page.goto("/sermons/times");
  const panel = page.getByTestId("services-display-box");
  await expect(panel.getByRole("alert")).toContainText("load live stream times");
  await panel.getByRole("button", { name: "Try Again" }).click();
  await expect(panel).toContainText("No services yet");
  expect(attempts).toBe(2);
});

test("hidden column names stay inside scrolling tables", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  for (const url of ["/donations/funds", "/calendars/rooms", "/mobile/notifications"]) {
    await page.goto(url);
    await expect(page.getByRole("columnheader", { name: "Actions" }).first()).toBeAttached();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
});

test("keyboard users can skip the header and reach named editor controls", async ({ page }) => {
  await page.goto("/email-templates");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByText("Edit", { exact: true }).first().click();
  await expect(page.getByRole("combobox", { name: "Category" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Paragraph style" })).toBeVisible();
  await expect(page.locator(".editor-input[contenteditable=true]").first()).toHaveAccessibleName(/.+/);
});

test("new page keeps its draft and template buttons when the viewport narrows", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/site/pages");
  await page.getByTestId("add-page-button").click();
  const title = page.getByTestId("page-title-input").locator("input");
  await title.fill("Unsaved draft");
  await page.setViewportSize({ width: 320, height: 844 });
  await expect(page.getByTestId("add-page-button")).toBeAttached();
  await expect(title).toHaveValue("Unsaved draft");
  const dialog = page.getByRole("dialog", { name: "New Page" });
  await expect(dialog).toBeVisible();
  await expect.poll(() => dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  const buttons = dialog.locator("button[data-testid^=template-]");
  await expect(buttons.first()).toBeVisible();
  expect(await buttons.evaluateAll(items => items.every(btn => btn.scrollWidth <= btn.clientWidth + 1))).toBe(true);
});

test("post editor fits narrow phones and exposes its formatting toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/site/blog");
  await page.getByTestId("add-post-button").click();
  const dialog = page.getByRole("dialog", { name: "New Post" });
  await expect(dialog.locator(".editor-input")).toHaveAccessibleName(/.+/);
  for (const selector of [".toolbar", "[data-testid=blog-post-edit]"]) {
    await expect.poll(() => dialog.locator(selector).first().evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});

test("the website appearance preview keeps its links and buttons within the panel", async ({ page }) => {
  await page.goto("/site/appearance");
  const preview = page.locator(".site-appearance-preview");
  await expect(preview.getByTestId("preview-plan-visit-button")).toBeVisible();
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => preview.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});

test("the keyboard opens a workflow card independently of its selection box", async ({ page }) => {
  await page.goto("/serving/tasks/workflows/WFL00000001");
  const title = page.getByTestId("workflow-card-TSK00000101").getByRole("button");
  await title.press("Enter");
  await expect(page.getByTestId("workflow-card-drawer")).toBeVisible();
});

test("the theme preview flags low contrast as colors change without saving", async ({ page }) => {
  await page.goto("/mobile/theme");
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
  const warning = page.getByTestId("app-theme-contrast-light");
  await page.getByTestId("app-theme-hex-light-surface").fill("#ffffff");
  const secondary = page.getByTestId("app-theme-hex-light-secondary");
  await secondary.fill("#eeeeee");
  await expect(warning).toContainText("Secondary");
  await secondary.fill("#111111");
  await expect(warning.filter({ hasText: "Secondary" })).toHaveCount(0);
});

test("the app theme form waits for the saved colors before it can be edited", async ({ page }) => {
  let release = () => {};
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/membership/settings", async route => {
    await held;
    await route.continue();
  });
  await page.goto("/mobile/theme");
  const save = page.getByRole("button", { name: "Save", exact: true });
  const secondary = page.getByTestId("app-theme-hex-light-secondary");
  await expect(save).toBeDisabled();
  await secondary.focus();
  await expect(secondary).not.toBeFocused();
  release();
  await expect(save).toBeEnabled();
  await secondary.focus();
  await expect(secondary).toBeFocused();
});

test("phone donation batches keep totals, sort and edit controls in view", async ({ page }) => {
  await page.route("**/giving/donationbatches", route => route.fulfill({ json: [
    { id: "batch1", name: "Sunday morning special collection", batchDate: "2026-01-02", donationCount: 12, totalAmount: 12345 }
  ] }));
  await page.goto("/donations/batches");
  const total = page.getByTestId("batch-row-total");
  await expect(total).toBeVisible();
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => total.evaluate(el => el.closest("table")!.offsetWidth - el.closest("table")!.parentElement!.clientWidth)).toBe(0);
    await expect(page.locator("thead .MuiTableSortLabel-root").first()).toBeVisible();
    await expect(page.getByRole("button", { name: /Edit Sunday/ })).toBeVisible();
  }
});
