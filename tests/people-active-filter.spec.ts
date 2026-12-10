import { request, type APIRequestContext, type Page } from "@playwright/test";
import { peopleTest as test, expect } from "./helpers/test-fixtures";

// ChurchAppsSupport#1742: the People page leaves Inactive and Deceased people out by default, with a remembered
// "Include inactive and deceased" toggle. A search that names a membership status is never filtered.
test.describe.serial("People page hides inactive and deceased people", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const last = "Zzactive" + Date.now().toString().slice(-6);
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  const ids: string[] = [];

  test.beforeAll(async () => {
    ctx = await request.newContext();
    const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const churches: { church?: { id?: string }; jwt: string }[] = body.userChurches || [];
    const uc = churches.find((c) => c.church?.id === "CHU00000001") || churches[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    for (const [first, membershipStatus] of [["Zara", "Member"], ["Zacchaeus", "Inactive"], ["Zebedee", "Deceased"]]) {
      const [p] = await (await ctx.post(`${API}/membership/people`, { ...auth, data: [{ name: { first, last }, contactInfo: {}, membershipStatus }] })).json();
      ids.push(p.id);
    }
  });

  test.afterAll(async () => {
    for (const id of ids) await ctx.delete(`${API}/membership/people/${id}`, auth).catch(() => { });
    await ctx?.dispose();
  });

  const rows = (page: Page) => page.locator("table tbody tr");

  async function searchByName(page: Page, term: string) {
    const done = page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 10000 });
    await page.locator('input[name="searchText"]').fill(term);
    await done;
  }

  test("a name search leaves them out by default and says how many also match", async ({ page }) => {
    await expect(page.getByTestId("people-include-inactive").getByRole("switch")).not.toBeChecked();
    await searchByName(page, last);
    await expect(rows(page).filter({ hasText: `Zara ${last}` })).toHaveCount(1, { timeout: 10000 });
    await expect(rows(page).filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(0);
    await expect(rows(page).filter({ hasText: `Zebedee ${last}` })).toHaveCount(0);
    await expect(page.getByTestId("people-hidden-inactive")).toContainText("2 inactive or deceased people also match");
  });

  test("the Everyone list leaves them out too", async ({ page }) => {
    const all = page.waitForResponse((r) => /\/people\/list(\?|$)/.test(r.url()) && !r.url().includes("pageSize") && r.status() === 200, { timeout: 30000 });
    await page.getByRole("button", { name: "Show All" }).click();
    await all;
    await expect(rows(page).filter({ hasText: `Zara ${last}` })).toHaveCount(1, { timeout: 15000 });
    await expect(rows(page).filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(0);
  });

  test("turning the toggle on shows them, and it stays on after a reload", async ({ page }) => {
    await page.getByTestId("people-include-inactive").getByRole("switch").check();
    await searchByName(page, last);
    await expect(rows(page).filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
    await expect(rows(page).filter({ hasText: `Zebedee ${last}` })).toHaveCount(1);
    await expect(page.getByTestId("people-hidden-inactive")).toHaveCount(0);

    await page.reload();
    await expect(page.getByTestId("people-include-inactive").getByRole("switch")).toBeChecked({ timeout: 15000 });
    await searchByName(page, last);
    await expect(rows(page).filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
  });

  test("an advanced search on Membership Status = Inactive shows them with the toggle off", async ({ page }) => {
    await expect(page.getByTestId("people-include-inactive").getByRole("switch")).not.toBeChecked();
    const filterRow = (name: string) => page.locator("label", { has: page.getByText(name, { exact: true }) }).locator("..");
    await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();
    const lastRow = filterRow("Last Name");
    await lastRow.locator('input[type="checkbox"]').click();
    await lastRow.locator('input[placeholder="Enter value..."]').fill(last);
    await page.getByRole("button", { name: "Membership & Groups" }).click();
    const statusRow = filterRow("Membership Status");
    await statusRow.locator('input[type="checkbox"]').click();
    await statusRow.locator('[aria-haspopup="listbox"]').last().click();
    await page.getByRole("listbox").locator('li[data-value="Inactive"]').click();
    await page.keyboard.press("Escape");
    await expect(rows(page).filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
    await expect(rows(page).filter({ hasText: `Zara ${last}` })).toHaveCount(0);
  });
});
