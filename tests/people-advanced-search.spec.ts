import type { Page } from "@playwright/test";
import { peopleTest as test, expect } from "./helpers/test-fixtures";

test("canceling an attendance edit keeps the saved group and date range", async ({ page }) => {
  await page.route(/\/membership\/groups$/, route => route.fulfill({ json: [{ id: "G1", name: "Thursday Choir" }] }));
  await page.route(/\/attendancerecords\/search\?/, route => route.fulfill({ json: [{ personId: "P1" }, { personId: "P2" }] }));
  await page.route("**/people/advancedSearch", route => route.fulfill({ json: [] }));
  const search = page.locator("#peopleSearch");
  await search.getByRole("button", { name: "Advanced", exact: true }).click();
  await search.getByText("Activity", { exact: true }).click();
  await search.getByText("Member Attendance", { exact: true }).locator('xpath=preceding-sibling::span//input[@type="checkbox"]').click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Member Attendance" });
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "has attended (group)" }).click();
  await dialog.getByRole("combobox", { name: "Group" }).click();
  await page.getByRole("option", { name: "Thursday Choir" }).click();
  await dialog.getByLabel("From").fill("2025-04-01");
  await dialog.getByLabel("To").fill("2025-04-30");

  const attendees = page.waitForRequest(/\/attendancerecords\/search\?/);
  const submitted = page.waitForRequest(request => request.url().endsWith("/people/advancedSearch") && request.method() === "POST");
  await dialog.getByRole("button", { name: "Save" }).click();
  const params = new URL((await attendees).url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({ groupId: "G1", startDate: "2025-04-01", endDate: "2025-04-30" });
  expect((await submitted).postDataJSON()).toEqual([{ field: "id", operator: "in", value: "P1,P2" }]);

  const edit = search.getByRole("button", { name: "Thursday Choir" });
  await edit.click();
  await dialog.getByLabel("From").fill("2024-01-01");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await edit.click();
  await expect(dialog.getByLabel("From")).toHaveValue("2025-04-01");
  await expect(dialog.getByLabel("To")).toHaveValue("2025-04-30");
  await expect(dialog.getByRole("combobox", { name: "Group" })).toHaveText("Thursday Choir");
});

// Demo seed: Donald Clark signed up with counter@b1.church in January 2024; Brian Harris has no login.
test.describe("People with a login", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("people.view", "table"));
    await page.goto("/people");
    await expect(page.locator("#peopleTable tbody tr").first()).toBeVisible({ timeout: 30000 });
  });

  const row = (page: Page, name: string) => page.locator("#peopleTable tbody tr").filter({ hasText: name });
  const cell = async (page: Page, name: string, header: string) => {
    const headers = await page.locator("#peopleTable thead th").allInnerTexts();
    return row(page, name).locator("td").nth(headers.findIndex((h) => h.trim().startsWith(header)));
  };

  test("Select Columns shows who has a login, its email and when it was created", async ({ page }) => {
    let loginRequests = 0;
    page.on("request", (r) => { if (r.url().endsWith("/userchurch/logins")) loginRequests++; });
    await page.getByRole("button", { name: "Show All Members" }).click();
    await expect(row(page, "Donald Clark")).toBeVisible({ timeout: 15000 });
    await expect(row(page, "Brian Harris")).toBeVisible();
    expect(loginRequests).toBe(0);

    await page.getByTestId("columns-button").click();
    const dialog = page.getByRole("dialog");
    for (const key of ["hasLogin", "loginEmail", "loginCreated"]) await dialog.getByTestId(`column-checkbox-${key}`).click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("columnheader", { name: "Login Created" })).toBeVisible();

    await expect(await cell(page, "Donald Clark", "Has Login")).toHaveText("Yes");
    await expect(await cell(page, "Donald Clark", "Login Email")).toHaveText("counter@b1.church");
    await expect(await cell(page, "Donald Clark", "Login Created")).toHaveText(/2024|2023/);
    await expect(await cell(page, "Brian Harris", "Has Login")).toHaveText("No");
    await expect(await cell(page, "Brian Harris", "Login Email")).toHaveText("");
    await expect(await cell(page, "Brian Harris", "Login Created")).toHaveText("");

    // People without a login sort last, whichever way the email column is sorted.
    const emailSort = page.locator("#peopleTable thead .MuiTableSortLabel-root", { hasText: "Login Email" });
    await emailSort.click();
    await expect(page.locator("#peopleTable tbody tr").first()).toContainText("counter@b1.church");
    await emailSort.click();
    await expect(page.locator("#peopleTable tbody tr").first()).toContainText("@");
  });

  test("the Has Login filter finds people without a login, and works in a saved list", async ({ page }) => {
    const listName = `E2E No Login ${Date.now()}`;
    await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();
    const advanced = page.locator("#peopleSearch-advanced");
    await advanced.getByText("Membership & Groups", { exact: true }).click();
    await advanced.getByText("Has Login", { exact: true }).click();
    await expect(row(page, "Donald Clark")).toBeVisible({ timeout: 10000 });
    await expect(row(page, "Brian Harris")).toHaveCount(0);

    await advanced.getByRole("combobox", { name: "Has Login" }).click();
    await page.getByRole("option", { name: "No", exact: true }).click();
    await expect(row(page, "Brian Harris")).toBeVisible({ timeout: 10000 });
    await expect(row(page, "Donald Clark")).toHaveCount(0);

    // A match-any list is evaluated by the server's list rules rather than by the search.
    await page.getByRole("button", { name: "Save as List" }).click();
    const dialog = page.getByRole("dialog").filter({ hasText: "Save as List" });
    await dialog.getByRole("textbox", { name: "List Name" }).fill(listName);
    await dialog.getByTestId("save-list-match").click();
    await page.getByRole("option", { name: "Any filter" }).click();
    await page.getByTestId("save-list-confirm").click();
    const saved = page.getByTestId("saved-list-row").filter({ hasText: listName });
    await expect(saved).toBeVisible({ timeout: 10000 });

    await page.goto("/people");
    await expect(page.locator("#peopleTable tbody tr").first()).toBeVisible({ timeout: 30000 });
    const evaluated = page.waitForResponse((r) => /\/lists\/[^/]+\/people$/.test(r.url()) && r.status() === 200, { timeout: 15000 });
    await saved.locator("button").first().click();
    await evaluated;
    await expect(row(page, "Brian Harris")).toBeVisible({ timeout: 10000 });
    await expect(row(page, "Donald Clark")).toHaveCount(0);
  });
});
