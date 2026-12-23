import { type Page } from "@playwright/test";
import { donationsTest as test, expect } from "./helpers/test-fixtures";

// Printing every batch in a range made one /donations?batchId= call per batch, all at once, and made them all
// again on every window focus and on every date change. In production that showed up as bursts of ~150
// identical calls within ten seconds. The printout must stay the same; only the calls change.
const MARCH = "/donations/batches/print-all?start=2025-03-01&end=2025-03-31";
const BATCH_CALL = /\/giving\/donations\?batchId=/;

// Counts batch calls and the most that were in flight at once. The delay keeps calls overlapping.
async function watchBatchCalls(page: Page) {
  const stats = { total: 0, inFlight: 0, maxInFlight: 0, ids: [] as string[] };
  await page.route(BATCH_CALL, async (route) => {
    stats.total++;
    stats.ids.push(new URL(route.request().url()).searchParams.get("batchId") || "");
    stats.inFlight++;
    stats.maxInFlight = Math.max(stats.maxInFlight, stats.inFlight);
    await new Promise((r) => setTimeout(r, 300));
    try { await route.continue(); } finally { stats.inFlight--; }
  });
  return stats;
}

async function openMarch(page: Page) {
  await page.addInitScript(() => { window.print = () => {}; });
  await page.goto(MARCH);
  const documents = page.getByTestId("batch-print-document");
  // The five March 2025 seed batches each hold seven gifts.
  await expect(documents).toHaveCount(5, { timeout: 20000 });
  await expect(documents.first()).toContainText("March 2, 2025 Batch");
  await expect(documents.last()).toContainText("March 30, 2025 Batch");
  return documents;
}

test.describe("Print all batches: donation calls", () => {
  test("fetches each batch once, a few at a time", async ({ page }) => {
    const calls = await watchBatchCalls(page);
    await openMarch(page);
    expect(calls.total).toBe(5);
    expect(new Set(calls.ids).size).toBe(5);
    expect(calls.maxInFlight).toBeLessThanOrEqual(4);
  });

  test("coming back to the window does not fetch every batch again", async ({ page }) => {
    const calls = await watchBatchCalls(page);
    const documents = await openMarch(page);
    const before = calls.total;
    // What the browser sends when the print dialog closes or the tab is shown again.
    await page.evaluate(() => {
      window.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
    });
    await page.waitForTimeout(1500);
    expect(calls.total - before).toBe(0);
    await expect(documents).toHaveCount(5);
  });

  test("changing the range only fetches batches it has not fetched yet", async ({ page }) => {
    const calls = await watchBatchCalls(page);
    const documents = await openMarch(page);
    const firstDoc = await documents.first().textContent();

    await page.getByTestId("print-batches-end").locator("input").fill("2025-03-15");
    await expect(documents.last()).not.toContainText("March 30, 2025 Batch", { timeout: 15000 });
    await page.getByTestId("print-batches-end").locator("input").fill("2025-03-31");
    await expect(documents).toHaveCount(5, { timeout: 15000 });
    await expect(documents.last()).toContainText("March 30, 2025 Batch");
    await page.waitForTimeout(1000);

    expect(calls.total).toBe(5);
    // Same printout as the first load, donor names included.
    expect(await documents.first().textContent()).toBe(firstDoc);
  });

  test("asks only for the gifts and batches it prints", async ({ page }) => {
    const calls: URL[] = [];
    page.on("request", (r) => { if (/\/giving\/(fundDonations|donationbatches)/i.test(r.url())) calls.push(new URL(r.url())); });
    const documents = await openMarch(page);
    await expect(documents.first()).toContainText("General Fund");
    const funds = calls.filter((u) => /fundDonations/i.test(u.pathname));
    expect(funds.length).toBe(5);
    expect(funds.every((u) => !!u.searchParams.get("batchId"))).toBe(true);
    expect(calls.filter((u) => /donationbatches/i.test(u.pathname)).every((u) => u.searchParams.get("startDate") === "2025-03-01")).toBe(true);
  });
});
