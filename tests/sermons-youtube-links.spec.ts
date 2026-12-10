import { sermonsTest as test, expect } from "./helpers/test-fixtures";

// Issue #1771: a pasted YouTube link has to become the bare video ID so Fetch can look it up.
const VIDEO_ID = "jxDp_dDYlHg";

const openNewSermon = async (page: import("@playwright/test").Page) => {
  await page.locator('[data-testid="add-sermon-button"]').click();
  await page.locator("li").getByText("Add Sermon").click();
  await expect(page.locator('[data-testid="fetch-youtube-button"]')).toBeVisible({ timeout: 10000 });
};

test.describe("Sermon edit — YouTube links", () => {
  test.beforeEach(async ({ page }) => {
    // The lookup only knows the bare ID; anything else gets the same 400 the Api sends.
    await page.route("**/sermons/lookup**", (route) => {
      const videoData = new URL(route.request().url()).searchParams.get("videoData");
      if (videoData !== VIDEO_ID) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Invalid video id" }) });
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ title: "Zacchaeus Live Service", description: "From the livestream", publishDate: "2025-12-07T15:00:00.000Z", thumbnail: "", duration: 0 }) });
    });
  });

  for (const link of [
    `https://youtube.com/live/${VIDEO_ID}`,
    `https://www.youtube.com/live/${VIDEO_ID}?si=AbCdEf123`,
    `https://youtube.com/shorts/${VIDEO_ID}`,
    `https://youtu.be/${VIDEO_ID}?si=AbCdEf123`,
    `https://m.youtube.com/watch?v=${VIDEO_ID}&t=42s`
  ]) {
    test(`Fetch fills in the details for ${link}`, async ({ page }) => {
      await openNewSermon(page);
      const videoInput = page.locator('[data-testid="video-data-input"] input');
      await videoInput.fill(link);
      await expect(videoInput).toHaveValue(VIDEO_ID);
      await page.locator('[data-testid="fetch-youtube-button"]').click();
      await expect(page.locator('[data-testid="sermon-title-input"] input')).toHaveValue("Zacchaeus Live Service", { timeout: 10000 });
      await expect(page.getByText("Couldn't fetch that video's details", { exact: false })).toHaveCount(0);
    });
  }

  test("Fetch keeps the typed minutes when YouTube reports no length", async ({ page }) => {
    await openNewSermon(page);
    await page.locator('input[name="min"]').fill("45");
    await page.locator('[data-testid="video-data-input"] input').fill(VIDEO_ID);
    await page.locator('[data-testid="fetch-youtube-button"]').click();
    await expect(page.locator('[data-testid="sermon-title-input"] input')).toHaveValue("Zacchaeus Live Service", { timeout: 10000 });
    await expect(page.locator('input[name="min"]')).toHaveValue("45");
  });
});
