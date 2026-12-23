import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// A partial refund made at the gateway lowers the gift and adds a negative fund row. Seeded through the Api,
// since the gateway event can't be fired locally.
const API = process.env.API_BASE || "http://localhost:8084";

test.describe.configure({ mode: "serial" });

test.describe("Refunded and failed gifts in a batch", () => {
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let batchId: string;
  let fundId: string;
  let giftId: string;

  const post = async (path: string, data: unknown) => {
    const res = await ctx.post(API + path, { ...auth, data });
    expect(res.status()).toBe(200);
    return (await res.json())[0].id as string;
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    auth = { headers: { Authorization: "Bearer " + login.userChurches.find((c: { church?: { id: string } }) => c.church?.id === "CHU00000001").jwt } };
    fundId = (await (await ctx.get(`${API}/giving/funds`, auth)).json())[0].id;
    batchId = await post("/giving/donationbatches", [{ name: "Refund display", batchDate: "2026-03-01" }]);
    const gift = { batchId, donationDate: "2026-03-01", currency: "usd", method: "Card" };
    giftId = await post("/giving/donations", [{ ...gift, amount: 60, status: "complete" }]);
    await post("/giving/funddonations", [{ donationId: giftId, fundId, amount: 100, currency: "usd" }, { donationId: giftId, fundId, amount: -40, currency: "usd" }]);
    const failedId = await post("/giving/donations", [{ ...gift, amount: 25, status: "failed" }]);
    await post("/giving/funddonations", [{ donationId: failedId, fundId, amount: 25, currency: "usd" }]);
  });

  test.afterAll(async () => {
    if (batchId) await ctx.delete(`${API}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("marks both gifts and counts only the money that stayed", async ({ page }) => {
    await page.goto("/donations/batches/" + batchId);
    const row = page.getByTestId("donation-row-" + giftId);
    await expect(row).toContainText("Partly refunded", { timeout: 15000 });
    await expect(row).toContainText("$60.00");
    await expect(page.getByText("Failed", { exact: true })).toBeVisible();
    await expect(page.getByRole("row", { name: /^Total/ })).toContainText("$60.00");
  });

  test("editing the gift keeps the refund", async ({ page }) => {
    await page.goto("/donations/batches/" + batchId);
    await page.getByTestId("donation-row-" + giftId).getByRole("button", { name: "Edit" }).click();
    await expect(page.getByTestId("donation-refunded-amount")).toContainText("$40.00 was refunded online. $60.00 remains", { timeout: 15000 });
    await page.getByTestId("donation-memo-input").locator("input").fill("Kept");
    await page.locator("#donationBox").getByRole("button", { name: "Save" }).click();
    await expect(page.locator("#donationBox")).toHaveCount(0);
    const gift = await (await ctx.get(`${API}/giving/donations/${giftId}`, auth)).json();
    const rows = await (await ctx.get(`${API}/giving/funddonations?donationId=${giftId}`, auth)).json();
    expect([gift.amount, gift.memo]).toEqual([60, "Kept"]);
    expect(rows.map((r: { amount: number }) => r.amount).sort()).toEqual([-40, 100]);
  });

  test("a new gift opened after a partly refunded one keeps its own amount", async ({ page }) => {
    await page.goto("/donations/batches/" + batchId);
    await page.getByTestId("donation-row-" + giftId).getByRole("button", { name: "Edit" }).click();
    await expect(page.getByTestId("donation-refunded-amount")).toBeVisible({ timeout: 15000 });

    await page.getByTestId("batch-add-donation-button").click();
    const box = page.locator("#donationBox");
    await box.getByRole("button", { name: "Anonymous" }).click();
    await box.locator('input[name="amount"]').fill("100");
    await expect(page.getByTestId("donation-refunded-amount")).toHaveCount(0);
    const saved = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/giving/donations"));
    await box.getByRole("button", { name: "Save" }).click();
    const posted = (await saved).postDataJSON()[0];
    expect(posted.amount).toBe(100);
    expect(posted.fundDonations.map((f: { amount: number }) => f.amount)).toEqual([100]);
    await expect(box).toHaveCount(0);
  });
});
