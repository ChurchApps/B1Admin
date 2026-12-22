import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// A song in a plan is a chosen arrangement and key. Its length, key and details
// come from that arrangement and key, not the shared song library.
// Demo: Amazing Grace is in G in the library; its "Modern" arrangement has key D (ARK00000012).
const API = process.env.API_BASE || "http://localhost:8084";

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc.jwt as string;
}

test.describe("Serving - plan songs use the chosen arrangement", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };
    const planRes = await ctx.post(`${API}/doing/plans`, { ...auth, data: [{ name: "Arrangement Songs Plan", serviceDate: "2030-05-02", serviceOrder: true }] });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;
    const sectionRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort: 1, itemType: "header", label: "Worship Set" }] });
    expect(sectionRes.ok()).toBeTruthy();
    const sectionId = (await sectionRes.json())[0].id;
    const songRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [{ planId, parentId: sectionId, sort: 1, itemType: "arrangementKey", relatedId: "ARK00000012", label: "Amazing Grace (Modern)", description: "John Newton - Modern key (D)", seconds: 240 }]
    });
    expect(songRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("adding a song takes the arrangement's length", async ({ page }) => {
    await page.route("**/songs/search**", (route) => route.fulfill({
      json: [
        {
          id: "SDT00000006",
          title: "Amazing Grace",
          artist: "John Newton",
          keySignature: "G",
          seconds: 300,
          arrangementKeyId: "ARK00000012",
          arrangementKeySignature: "D",
          shortDescription: "Modern key",
          arrangementName: "Modern",
          arrangementSeconds: 245
        }
      ]
    }));
    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByText("Worship Set")).toBeVisible({ timeout: 20000 });

    await page.getByRole("button", { name: "Add Item" }).first().click();
    await page.getByRole("menuitem").filter({ hasText: "Song" }).click();
    const search = page.getByTestId("song-search-input").locator("input");
    await search.fill("Amazing Grace");
    await search.press("Enter");
    const chip = page.getByRole("dialog").locator(".MuiChip-root").first();
    await expect(chip).toBeVisible({ timeout: 10000 });
    await chip.click();

    const row = page.locator(".planItem").filter({ hasText: "John Newton - Modern · Modern key (D)" });
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect(row.getByTitle("Duration", { exact: true })).toHaveText("4:05");
  });

  test("the song opens in the plan's key with the arrangement's details", async ({ page }) => {
    await page.route(/\/content\/arrangements\/ARR00000007$/, async (route) => {
      const response = await route.fetch();
      const arrangement = await response.json();
      await route.fulfill({ response, json: { ...arrangement, lyrics: "[G]Amazing [C]grace", seconds: 240 } });
    });
    await page.goto(`/serving/plans/${planId}/order`);
    await page.getByText("Amazing Grace (Modern)").click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.locator(".chordPro sup")).toHaveText(["D", "G"], { timeout: 15000 });
    await expect(dialog.getByRole("combobox")).toHaveText("D");
    await expect(dialog.getByRole("row", { name: /Key Signature/ }).getByRole("cell").last()).toHaveText("D");
    await expect(dialog.getByRole("row", { name: /Length/ }).getByRole("cell").last()).toHaveText("4:00");
  });
});
