import { attendanceTest as test, expect } from "./helpers/test-fixtures";

test("engagement compares periods, drills into individual visitors and exports", async ({ page }) => {
  await page.getByTestId("attendance-verb-years").click();
  await page.getByTestId("attendance-tab-engagement").click();
  const report = page.getByTestId("engagement-report");
  await report.getByLabel(/^From/).fill("2024-03-01");
  await report.getByLabel("Through").fill("2024-05-01");
  await report.getByRole("button", { name: "Run report" }).click();
  await expect(report.getByText("2024-03-01 – 2024-05-01")).toBeVisible();
  await report.getByRole("button", { name: /^First recorded visit/ }).click();
  await expect(report.getByRole("table", { name: "First recorded visit" })).toBeVisible();
  await report.getByLabel("Find a person").fill("Smith");
  await expect(report.getByRole("link", { name: "John Smith", exact: true })).toBeVisible();
  const download = page.waitForEvent("download");
  await report.getByRole("button", { name: "Export people" }).click();
  expect((await download).suggestedFilename()).toContain("2024-03-01");
  await report.getByLabel("Through").fill("2026-01-01");
  await expect(report.getByRole("button", { name: "Run report" })).toBeDisabled();
});
