import { request, type Page } from "@playwright/test";
import { donationsTest as test, expect } from "./helpers/test-fixtures";

// Splitting a gift across funds means leaving quick entry for the full editor. The donor and the values
// already keyed must come along: a split gift that saves as Anonymous starts no Donation workflow.
const API_BASE = process.env.API_BASE || "http://localhost:8084";
const BATCH_NAME = "Split Gift Batch";
const CAROL_CLARK = "PER00000081";

const adminAuth = async (ctx: Awaited<ReturnType<typeof request.newContext>>) => {
  const login = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  const jwt = (await login.json()).userChurches?.find((uc: { church?: { id?: string }; jwt?: string }) => uc.church?.id === "CHU00000001")?.jwt as string;
  return { headers: { Authorization: "Bearer " + jwt } };
};

let batchId = "";
const donationIds: string[] = [];

const postedDonation = (page: Page) => page.waitForResponse((r) => r.request().method() === "POST" && /\/giving\/donations$/.test(new URL(r.url()).pathname));

// The second fund row starts on the first fund; point it at another one.
const setSecondFund = async (page: Page, name: string) => {
  await page.locator("#donationBox").locator('[aria-label="fund"]').nth(1).locator("xpath=..").click();
  await page.getByRole("option", { name }).click();
};

test.describe.serial("Batch entry: quick entry to the full editor", () => {
  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...(await adminAuth(ctx)), data: [{ name: BATCH_NAME, batchDate: "2025-04-06" }] });
    batchId = (await res.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    const ctx = await request.newContext();
    const auth = await adminAuth(ctx);
    for (const id of donationIds) await ctx.delete(`${API_BASE}/giving/donations/${id}`, auth);
    if (batchId) await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("the full editor keeps the donor and the gift keyed in quick entry", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    const search = page.getByTestId("person-search-input").locator("input");
    await expect(search).toBeVisible({ timeout: 15000 });
    await search.fill("Carol Clark");
    await page.getByTestId(`add-person-button-${CAROL_CLARK}`).click();
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("100");
    await page.locator('[data-testid="bulk-donation-method-details"] input').fill("4521");
    await page.locator('[data-testid="bulk-donation-memo"] input').fill("Split offering");

    await page.getByTestId("bulk-donation-full-editor").click();
    const box = page.locator("#donationBox");
    await expect(box.locator('[data-cy="donating-person"]')).toHaveText("Carol Clark", { timeout: 10000 });
    await expect(box.locator('input[name="amount"]').first()).toHaveValue("100");
    await expect(box.locator('input[name="methodDetails"]')).toHaveValue("4521");
    await expect(box.locator('[data-testid="donation-memo-input"] input')).toHaveValue("Split offering");

    await box.locator('input[name="amount"]').first().fill("60");
    await box.locator('[aria-label="add-fund-donation"]').click();
    await box.locator('input[name="amount"]').nth(1).fill("40");
    await setSecondFund(page, "Building Fund");
    const donationRes = postedDonation(page);
    await box.locator("button").getByText("Save").click();
    const res = await donationRes;
    const posted = res.request().postDataJSON()[0];
    donationIds.push((await res.json())[0].id);
    expect(posted.personId).toBe(CAROL_CLARK);
    expect(posted.amount).toBe(100);
    expect(posted.fundDonations.map((f: { amount: number }) => f.amount)).toEqual([60, 40]);
    expect(posted.methodDetails).toBe("4521");
    expect(posted.memo).toBe("Split offering");
  });

  test("Anonymous chosen in quick entry stays Anonymous, and a split total is kept to the cent", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    const anon = page.getByTestId("bulk-donation-anonymous");
    await expect(anon).toBeVisible({ timeout: 15000 });
    await anon.click();
    await page.getByTestId("bulk-donation-full-editor").click();
    const box = page.locator("#donationBox");
    await expect(box.locator('[data-cy="donating-person"]')).toHaveText("Anonymous", { timeout: 10000 });

    await box.locator('input[name="amount"]').first().fill("10.10");
    await box.locator('[aria-label="add-fund-donation"]').click();
    await box.locator('input[name="amount"]').nth(1).fill("20.20");
    await setSecondFund(page, "Building Fund");
    const donationRes = postedDonation(page);
    await box.locator("button").getByText("Save").click();
    const res = await donationRes;
    const posted = res.request().postDataJSON()[0];
    donationIds.push((await res.json())[0].id);
    expect(posted.personId || "").toBe("");
    expect(posted.amount).toBe(30.3);
  });

  test("a new gift opened beside a saved one asks for the donor first", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.locator('[data-cy="edit-link-0"]').click({ timeout: 15000 });
    const box = page.locator("#donationBox");
    await expect(box.locator('[data-cy="donating-person"]')).toBeVisible({ timeout: 10000 });

    await page.getByTestId("batch-add-donation-button").click();
    await expect(box.getByTestId("person-search-input")).toBeVisible({ timeout: 10000 });
    await expect(box.getByText("Anonymous", { exact: true })).toBeVisible();
  });
});
