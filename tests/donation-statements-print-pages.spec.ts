import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { calendarYearTest as test, expect } from "./helpers/calendar-year-statements";

// Printed giving statements used screen-sized type and spacing with no page-break rules, so a statement
// spilled onto extra sheets and the closing note could land alone on a nearly blank page.
// Demo giving data is 2025: ten donors, five of them (John Smith among them) with 26 split-fund rows.
const countPdfPages = (pdf: Buffer) => (pdf.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) || []).length;

test.describe("Giving statement printed page count", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  // The heading renders before the gift queries and logo settle; a PDF taken then is short a page.
  const waitForStatementData = async (page: import("@playwright/test").Page) => {
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
  };

  test("a year of split gifts prints on two Letter pages, not three", async ({ page }) => {
    await page.goto("/donations/print/PER00000001?year=2025");
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await waitForStatementData(page);
    const pdf = await page.pdf({ format: "Letter", preferCSSPageSize: true, printBackground: true });
    expect(countPdfPages(pdf)).toBe(2);
  });

  test("Print All gives the five long statements two sheets and every other donor one", async ({ page }) => {
    await page.goto("/donations/print-all?year=2025");
    await expect(page.getByText("2025 Annual Giving Statement")).toHaveCount(10, { timeout: 15000 });
    await waitForStatementData(page);
    const pdf = await page.pdf({ format: "Letter", preferCSSPageSize: true, printBackground: true });
    expect(countPdfPages(pdf)).toBe(15);
  });
});

// Issue #1639: the Donor Information card prints the person's donor number when one is set, and no line when it is not.
// Uses a person outside the page-count tests above, since this one adds a line to the card.
test.describe.serial("Giving statement donor number", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const PERSON_ID = "PER00000006";
  const DONOR_NUMBER = "D-1639";
  let auth: { headers: { Authorization: string } };
  let originalDonorNumber: string | undefined;

  const savePerson = async (ctx: APIRequestContext, donorNumber: string | null) => {
    const person = await (await ctx.get(`${API}/membership/people/${PERSON_ID}`, auth)).json();
    const res = await ctx.post(`${API}/membership/people`, { ...auth, data: [{ ...person, donorNumber }] });
    expect(res.ok()).toBeTruthy();
  };

  const withApi = async (fn: (ctx: APIRequestContext) => Promise<void>) => {
    const ctx = await pwRequest.newContext();
    try {
      if (!auth) {
        const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
        const uc = (login.userChurches || []).find((c: any) => c.church?.id === "CHU00000001");
        auth = { headers: { Authorization: `Bearer ${uc.jwt}` } };
      }
      await fn(ctx);
    } finally { await ctx.dispose(); }
  };

  test.beforeAll(async () => {
    await withApi(async (ctx) => {
      originalDonorNumber = (await (await ctx.get(`${API}/membership/people/${PERSON_ID}`, auth)).json()).donorNumber;
    });
  });

  test.afterAll(async () => { await withApi((ctx) => savePerson(ctx, originalDonorNumber || null)); });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  test("shows the donor number in Donor Information when the person has one", async ({ page }) => {
    await withApi((ctx) => savePerson(ctx, DONOR_NUMBER));
    await page.goto(`/donations/print/${PERSON_ID}?year=2025`);
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    const donorCard = page.locator(".info-card").first();
    await expect(donorCard).toContainText(`Donor Number: ${DONOR_NUMBER}`);
  });

  test("leaves the donor number line out when the person has none", async ({ page }) => {
    await withApi((ctx) => savePerson(ctx, null));
    await page.goto(`/donations/print/${PERSON_ID}?year=2025`);
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".info-name").first()).not.toBeEmpty();
    await expect(page.getByText("Donor Number", { exact: false })).toHaveCount(0);
  });
});

// An In-Kind gift saved with no amount prints as the item with an empty amount, and adds nothing to the totals or the fund breakdown.
// It is dated 2023, a year with no seeded gifts, so the other statement specs keep their counts.
test.describe("Giving statement in-kind gift with no amount", () => {
  test.describe.configure({ mode: "serial", retries: 0 });
  const API = process.env.API_BASE || "http://localhost:8084";
  const PERSON_ID = "PER00000080"; // Donald Clark
  const FUND_NAME = "Zebedee In-Kind Fund";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let batchId: string;
  let fundId: string;
  let noAmountId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = (login.userChurches || []).find((c: any) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: `Bearer ${uc.jwt}` } };
    const post = async (path: string, data: unknown[]) => (await (await ctx.post(`${API}/giving/${path}`, { ...auth, data })).json())[0].id;
    fundId = await post("funds", [{ name: FUND_NAME, taxDeductible: true }]);
    batchId = await post("donationbatches", [{ name: "Zebedee In-Kind Statement", batchDate: "2023-05-07" }]);
    const gift = { batchId, personId: PERSON_ID, method: "In-Kind", currency: "usd", status: "complete" };
    noAmountId = await post("donations", [{ ...gift, donationDate: "2023-05-07", amount: 0, methodDetails: "Upright piano", fundDonations: [{ fundId, amount: 0 }] }]);
    await post("donations", [{ ...gift, donationDate: "2023-05-14", amount: 75, methodDetails: "Office chair", fundDonations: [{ fundId: "FUN00000001", amount: 75 }] }]);
  });

  test.afterAll(async () => {
    if (batchId) await ctx.delete(`${API}/giving/donationbatches/${batchId}`, auth);
    if (fundId) await ctx.delete(`${API}/giving/funds/${fundId}`, auth);
    await ctx.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  for (const [name, url] of [["the donor's statement", `/donations/print/${PERSON_ID}?year=2023`], ["Print All", "/donations/print-all?year=2023"]]) {
    test(`${name} prints the item with an empty amount`, async ({ page }) => {
      await page.goto(url);
      const row = page.getByRole("row").filter({ hasText: "Upright piano" });
      await expect(row.getByRole("cell")).toHaveText([/2023/, "In-Kind - Upright piano", FUND_NAME, ""], { timeout: 15000 });
      // A gift with an amount prints as before.
      await expect(page.getByRole("row").filter({ hasText: "$75.00" }).filter({ hasText: "In-Kind" }).getByRole("cell").nth(1)).toHaveText("In-Kind");
      await expect(page.locator(".total-amount")).toHaveText("$75.00");
      // Only the contribution row names the fund: the breakdown leaves a zero fund out.
      await expect(page.getByRole("cell", { name: FUND_NAME })).toHaveCount(1);
      await expect(page.getByText("$0.00")).toHaveCount(0);
    });
  }

  test("the single-gift receipt names the item once with an empty amount", async ({ page }) => {
    await page.goto(`/donations/receipt/${noAmountId}`);
    const row = page.getByRole("row").filter({ hasText: "Upright piano" });
    await expect(row.getByRole("cell")).toHaveText([/2023/, "In-Kind - Upright piano", FUND_NAME, ""], { timeout: 15000 });
  });
});

// A check's number prints beside the method, as on the receipt; card digits stay off the statement.
// The gifts are dated 2022, a year with no seeded gifts and one no other block here uses.
test.describe("Giving statement check number", () => {
  test.describe.configure({ mode: "serial", retries: 0 });
  const API = process.env.API_BASE || "http://localhost:8084";
  const PERSON_ID = "PER00000080"; // Donald Clark
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let batchId: string;
  let checkId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = (login.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: `Bearer ${uc.jwt}` } };
    const post = async (path: string, data: unknown[]) => (await (await ctx.post(`${API}/giving/${path}`, { ...auth, data })).json())[0].id;
    batchId = await post("donationbatches", [{ name: "Zebedee Check Number Statement", batchDate: "2022-05-08" }]);
    const gift = (method: string, amount: number, methodDetails?: string) => ({ batchId, personId: PERSON_ID, method, methodDetails, currency: "usd", status: "complete", donationDate: "2022-05-08", amount, fundDonations: [{ fundId: "FUN00000001", amount }] });
    checkId = await post("donations", [gift("Check", 61, "1042")]);
    await post("donations", [gift("Check", 62)]);
    await post("donations", [gift("Card", 63, "4242")]);
  });

  test.afterAll(async () => {
    if (batchId) await ctx.delete(`${API}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  for (const [name, url] of [["the donor's statement", `/donations/print/${PERSON_ID}?year=2022`], ["Print All", "/donations/print-all?year=2022"]]) {
    test(`${name} prints the check number beside the method`, async ({ page }) => {
      await page.goto(url);
      const method = (amount: string) => page.getByRole("row").filter({ hasText: amount }).getByRole("cell").nth(1);
      await expect(method("$62.00")).toHaveText("Check", { timeout: 15000 });
      await expect(method("$63.00")).toHaveText("Card");
      await expect(method("$61.00")).toHaveText("Check - 1042");
    });
  }

  test("the single-gift receipt still prints the check number once", async ({ page }) => {
    await page.goto(`/donations/receipt/${checkId}`);
    await expect(page.getByRole("row").filter({ hasText: "Check" }).getByRole("cell").nth(1)).toHaveText("Check - 1042", { timeout: 15000 });
  });
});
