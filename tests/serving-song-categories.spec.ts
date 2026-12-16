import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Song categories (#1730): each church song can carry one optional category, and the Songs page
// narrows its list with category chips. Demo seed: the modern worship songs are "Sunday", the
// classic hymns are "Hymns", and "Graves Into Gardens" (SON00000005) has no category.
const API = process.env.API_BASE || "http://localhost:8084";
const UNCATEGORIZED_ID = "SON00000005";

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc.jwt as string;
}

test.describe("Serving - song categories", () => {
  test.describe.configure({ mode: "serial", retries: 0 });
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    auth = { headers: { Authorization: "Bearer " + (await apiLogin(ctx)) } };
  });

  test.afterAll(async () => {
    const song = await (await ctx.get(`${API}/content/songs/${UNCATEGORIZED_ID}`, auth)).json();
    if (song?.id) await ctx.post(`${API}/content/songs`, { ...auth, data: [{ ...song, categoryName: "" }] });
    await ctx.dispose();
  });

  test("category chips narrow the Songs list", async ({ page }) => {
    await page.goto("/serving/songs");
    await expect(page.getByText("Amazing Grace")).toBeVisible({ timeout: 20000 });

    // Other specs add songs, pushing the last alphabetical title onto page two.
    await page.getByRole("combobox", { name: /Rows per page/ }).click();
    await page.getByRole("option", { name: "25", exact: true }).click();
    await expect(page.getByRole("link", { name: "What a Beautiful Name" })).toBeVisible();
    await page.getByTestId("songs-category-Sunday").click();
    await expect(page.getByRole("link", { name: "What a Beautiful Name" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Amazing Grace" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Graves Into Gardens" })).toHaveCount(0);

    await page.getByTestId("songs-category-Hymns").click();
    await expect(page.getByRole("link", { name: "Amazing Grace" })).toBeVisible();
    await expect(page.getByRole("link", { name: "What a Beautiful Name" })).toHaveCount(0);

    await page.getByTestId("songs-category-all").click();
    await expect(page.getByRole("link", { name: "Graves Into Gardens" })).toBeVisible();
    await expect(page.getByRole("link", { name: "What a Beautiful Name" })).toBeVisible();
  });

  test("a song's category is set on its page and becomes a chip", async ({ page }) => {
    await page.goto(`/serving/songs/${UNCATEGORIZED_ID}`);
    await page.getByTestId("song-edit-button").click();
    await page.getByTestId("song-category-select").click();
    await page.getByTestId("add-new-option").click();
    await page.getByTestId("song-category-input").locator("input").fill("Christmas");
    await page.getByTestId("song-category-card").getByRole("button", { name: /save/i }).click();
    await expect(page.getByTestId("song-facts")).toContainText("Christmas", { timeout: 20000 });

    await page.goto("/serving/songs");
    await page.getByTestId("songs-category-Christmas").click();
    await expect(page.getByRole("link", { name: "Graves Into Gardens" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Amazing Grace" })).toHaveCount(0);
  });
});
