import { siblingNav } from "./helpers/navigation";
import { siteTest as test, expect } from "./helpers/test-fixtures";

// ZERUBBABEL is the marker name for blog authoring tests. Any "Zerubbabel"
// post/page left behind is a result of this spec.
test.describe.serial("Blog Authoring", () => {
  test.describe.configure({ retries: 0 });

  const TITLE = "Zerubbabel Blog Post";

  test("create post → row appears → delete → gone", async ({ page }) => {
    // Enter the Blog section from the website secondary bar.
    await (await siblingNav(page)).getByText("Blog", { exact: true }).first().click();
    await page.waitForURL(/\/site\/blog/, { timeout: 15000 });

    // Add a post.
    await page.locator('[data-testid="add-post-button"]').first().click();
    await page.locator('[data-testid="blog-title-input"] input').fill(TITLE);

    const postPost = page.waitForResponse((r) => r.url().includes("/content/posts") && r.request().method() === "POST", { timeout: 20000 });
    await page.getByRole("button", { name: "Save" }).click();
    await postPost;

    // Row shows up in the table.
    const row = page.locator("td").getByText(TITLE, { exact: true });
    await expect(row).toHaveCount(1, { timeout: 10000 });

    // Delete the post.
    // Other specs create posts too, so delete by row.
    await page.getByRole("row", { name: new RegExp(TITLE) }).getByTestId("delete-post-button").click();
    const deleteReq = page.waitForResponse((r) => r.url().includes("/content/posts/") && r.request().method() === "DELETE", { timeout: 15000 });
    await page.getByRole("button", { name: "Delete" }).click();
    await deleteReq;

    await expect(page.locator("td").getByText(TITLE, { exact: true })).toHaveCount(0, { timeout: 10000 });
  });

  test("who can read a post is kept on reopen and shown in the list", async ({ page }) => {
    const MEMBERS_TITLE = "Zerubbabel Members Letter";
    await (await siblingNav(page)).getByText("Blog", { exact: true }).first().click();
    await page.waitForURL(/\/site\/blog/, { timeout: 15000 });
    await page.getByTestId("add-post-button").click();
    await page.locator('[data-testid="blog-title-input"] input').fill(MEMBERS_TITLE);

    const audience = page.getByRole("combobox", { name: "Who can read this" });
    await expect(audience).toHaveText("Everyone");
    await audience.click();
    await expect(page.getByRole("option")).toHaveText(["Everyone", "Members", "Staff"]);
    await page.getByRole("option", { name: "Members", exact: true }).click();
    await expect(page.getByText("It is left out of the RSS feed.")).toBeVisible();
    await page.getByRole("button", { name: "Save" }).click();

    const row = page.getByRole("row", { name: new RegExp(MEMBERS_TITLE) });
    try {
      await expect(row.getByTestId("post-visibility-chip")).toHaveText(/Members$/, { timeout: 10000 });
      await row.getByTestId("edit-post-button").click();
      await expect(audience).toHaveText("Members");

      // Back to Everyone removes the chip.
      await audience.click();
      await page.getByRole("option", { name: "Everyone", exact: true }).click();
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByTestId("blog-post-edit")).toHaveCount(0);
      await expect(row.getByTestId("post-visibility-chip")).toHaveCount(0);
    } finally {
      if (await page.getByTestId("blog-post-edit").count()) await page.getByRole("button", { name: "Cancel" }).click();
      await row.getByTestId("delete-post-button").click();
      await page.getByRole("button", { name: "Delete", exact: true }).last().click();
      await expect(row).toHaveCount(0, { timeout: 10000 });
    }
  });

  // ChurchAppsSupport#1841: the Below Every Post code can also be shown under posts in the member app.
  test("Also show in the app is off until ticked and is kept after saving", async ({ page }) => {
    await (await siblingNav(page)).getByText("Blog", { exact: true }).first().click();
    await page.waitForURL(/\/site\/blog/, { timeout: 15000 });

    const inApp = page.getByRole("checkbox", { name: "Also show in the app" });
    const save = page.getByTestId("blog-footer-save");
    const saved = () => page.waitForResponse((r) => r.url().includes("/content/settings") && r.request().method() === "POST", { timeout: 20000 });
    await expect(inApp).not.toBeChecked({ timeout: 15000 });

    try {
      await inApp.check();
      const done = saved();
      await save.click();
      const rows = (await (await done).json()) as { keyName: string, value: string, public: number | boolean }[];
      const row = rows.find((s) => s.keyName === "blogFooterInApp");
      expect(row?.value).toBe("true");
      expect(Boolean(row?.public)).toBe(true);

      await page.reload();
      await expect(inApp).toBeChecked({ timeout: 15000 });
    } finally {
      await inApp.uncheck();
      const done = saved();
      await save.click();
      await done;
    }
    await page.reload();
    await expect(inApp).not.toBeChecked({ timeout: 15000 });
  });
});
