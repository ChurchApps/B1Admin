import { request as pwRequest, type APIRequestContext, type Page } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Admins can reorder the answer choices of a Multiple Choice or Checkbox question:
// each choice has Move up / Move down arrows and the table has a Sort A–Z action.
// The order is saved with the question; each choice keeps its value.
const API = process.env.API_BASE || "http://localhost:8084";
const FORM_NAME = "Song Use Report";
const QUESTION = "Which song did you use?";
const choices = [
  { value: "WM", text: "Way Maker" },
  { value: "TTR", text: "10,000 Reasons" },
  { value: "AG", text: "Amazing Grace" }
];

const choiceRows = (page: Page) => page.locator("#questionBox table tbody tr").filter({ has: page.getByRole("button", { name: "Remove" }) });

test.describe.serial("Reordering form question choices", () => {
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let formId = "";
  let questionId = "";

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };

    const formRes = await ctx.post(`${API}/membership/forms`, { ...auth, data: [{ name: FORM_NAME, contentType: "person" }] });
    expect(formRes.ok()).toBeTruthy();
    formId = (await formRes.json())?.[0]?.id;
    expect(formId).toBeTruthy();

    const qRes = await ctx.post(`${API}/membership/questions`, {
      ...auth,
      data: [{ formId, title: QUESTION, fieldType: "Multiple Choice", sort: 1, choices }]
    });
    expect(qRes.ok()).toBeTruthy();
    questionId = (await qRes.json())?.[0]?.id;
    expect(questionId).toBeTruthy();
  });

  test.afterAll(async () => {
    if (formId) await ctx.delete(`${API}/membership/forms/${formId}`, auth);
    await ctx?.dispose();
  });

  test("moves a choice up and sorts the choices A–Z, and the order is saved", async ({ page }) => {
    await page.goto(`/forms/${formId}`);
    await page.getByRole("button", { name: QUESTION }).click();
    await page.locator("#questionBox").waitFor({ state: "visible", timeout: 15000 });

    const rows = choiceRows(page);
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText("Way Maker");

    // The first row cannot move up and the last row cannot move down.
    await expect(rows.nth(0).getByTestId("choice-move-up")).toHaveCount(0);
    await expect(rows.nth(0).getByTestId("choice-move-down")).toHaveCount(1);
    await expect(rows.nth(2).getByTestId("choice-move-up")).toHaveCount(1);
    await expect(rows.nth(2).getByTestId("choice-move-down")).toHaveCount(0);

    await rows.nth(1).getByTestId("choice-move-up").click();
    await expect(rows.nth(0)).toContainText("10,000 Reasons");
    await expect(rows.nth(1)).toContainText("Way Maker");

    await rows.nth(0).getByTestId("choice-move-down").click();
    await expect(rows.nth(0)).toContainText("Way Maker");
    await expect(rows.nth(1)).toContainText("10,000 Reasons");

    await page.getByTestId("choice-sort-az").click();
    await expect(rows.nth(0)).toContainText("10,000 Reasons");
    await expect(rows.nth(1)).toContainText("Amazing Grace");
    await expect(rows.nth(2)).toContainText("Way Maker");

    await page.locator("#questionBox button", { hasText: /^Save$/ }).click();
    await page.locator("#questionBox").waitFor({ state: "hidden", timeout: 15000 });

    await expect.poll(async () => {
      const res = await ctx.get(`${API}/membership/questions/${questionId}`, auth);
      const q = await res.json();
      return (q.choices || []).map((c: { value: string; text: string }) => `${c.value}:${c.text}`);
    }, { timeout: 10000 }).toEqual(["TTR:10,000 Reasons", "AG:Amazing Grace", "WM:Way Maker"]);
  });
});
