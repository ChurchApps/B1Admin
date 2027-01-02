import { donationsTest as test, expect } from "./helpers/test-fixtures";

// Demo giving data: John Smith (PER00000001) gave weekly March-May 2025 and nothing
// since, so he's lapsed when 2025 is compared with 2026.
test.describe("Lapsed Givers report", () => {
  test("lists a lapsed giver with last gift date and total, and exports a CSV", async ({ page }) => {
    const lapsedTab = page.getByTestId("giving-view-lapsed");
    await expect(lapsedTab).toBeVisible({ timeout: 10000 });
    await lapsedTab.click();

    const table = page.locator("table").filter({ hasText: "Last Gift Date" });
    await expect(table).toBeVisible({ timeout: 15000 });
    await page.getByLabel("Previous Period Start").fill("2025-01-01");
    await page.getByLabel("Previous Period End").fill("2025-12-31");
    await page.getByLabel("Current Period Start").fill("2026-01-01");
    await page.getByLabel("Current Period End").fill("2026-12-31");
    await page.getByRole("button", { name: "Run Report" }).click();
    await expect(table.getByRole("cell", { name: "John Smith", exact: true })).toBeVisible({ timeout: 15000 });

    const downloadOptions = page.getByRole("button", { name: "Download Options" });
    await expect(downloadOptions).toBeVisible();
    await downloadOptions.click();

    // ExportLink lazy-loads react-csv; until that chunk resolves the Suspense fallback
    // renders a look-alike button with no anchor, so wait for the real CSVLink <a>.
    const summaryLink = page.getByRole("menuitem", { name: "Summary" }).locator("a");
    await expect(summaryLink).toBeVisible({ timeout: 15000 });

    const downloadPromise = page.waitForEvent("download", { timeout: 15000 });
    await summaryLink.click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/);
  });
});
