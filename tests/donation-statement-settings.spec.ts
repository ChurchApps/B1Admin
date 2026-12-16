import { type APIRequestContext, type Page, request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { navigateTo } from "./helpers/navigation";

// Giving saves fees and statement settings in separate requests to the same endpoint.
const waitForStatementSave = (page: Page) => page.waitForResponse((response) => {
  const req = response.request();
  return response.url().endsWith("/membership/settings") && req.method() === "POST"
    && req.postDataJSON().some((setting: { keyName: string }) => setting.keyName === "statementFormat");
}, { timeout: 15000 });

// All groups edit the same church settings. Run them consecutively.
test.describe.configure({ mode: "default" });

// Settings > Giving: a custom tax disclaimer and the month the statement year starts in.
// Demo data: John Smith (PER00000001) gave March-May 2025, so with a July start those gifts are in the July 2024 - June 2025 statement.
test.describe.serial("Statement disclaimer and statement year", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const JOHN_SMITH = "PER00000001";
  const DISCLAIMER = "Gifts to {churchName} are tax deductible as allowed by law.";
  const RENDERED = "Gifts to Grace Community Church are tax deductible as allowed by law.";
  type SettingRow = { id?: string; churchId?: string; keyName: string; value?: string; public?: number };
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };

  // /membership/settings inserts a new row when no id is sent, so reuse existing ids.
  const saveSettings = async (values: Record<string, string>) => {
    const existing: SettingRow[] = await (await ctx.get(`${API}/membership/settings`, auth)).json();
    const rows = Object.entries(values).map(([keyName, value]) => ({ ...(existing.find((s) => s.keyName === keyName) || { churchId: "CHU00000001", keyName }), public: 1, value }));
    expect((await ctx.post(`${API}/membership/settings`, { ...auth, data: rows })).ok()).toBeTruthy();
  };

  test.beforeAll(async () => {
    ctx = await request.newContext();
    const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = body.userChurches.find((c: { church?: { id?: string }; jwt: string }) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
  });

  test.afterAll(async () => {
    await saveSettings({ statementDisclaimer: "", statementYearStartMonth: "" });
    await ctx.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  test("blank settings keep the standard disclaimer and the calendar year", async ({ page }) => {
    await saveSettings({ statementDisclaimer: "", statementYearStartMonth: "" });
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2025`);
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("statement-period")).toHaveText("Period: Jan 1 - Dec 31, 2025");
    await expect(page.getByTestId("statement-disclaimer")).toContainText("No goods or services were provided");
  });

  test("the Giving settings form saves the disclaimer and the start month", async ({ page }) => {
    await navigateTo(page, "settings");
    await page.locator('[data-testid="settings-section-giving"]').click();
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="settings-giving"] [data-testid="small-button-edit"]').dispatchEvent("click");
    const startSelect = section.locator('[data-testid="statement-year-start-select"]');
    await expect(startSelect).toContainText("January", { timeout: 10000 });
    await startSelect.click();
    await page.getByRole("option", { name: "July", exact: true }).click();
    await section.locator('[data-testid="statement-disclaimer-input"] textarea').first().fill(DISCLAIMER);
    const settingsPost = waitForStatementSave(page);
    await section.getByRole("button", { name: "Save" }).click();
    const response = await settingsPost;
    expect(response.ok()).toBe(true);
    const saved: SettingRow[] = response.request().postDataJSON();
    expect(saved.find((s) => s.keyName === "statementYearStartMonth")?.value).toBe("7");
    expect(saved.find((s) => s.keyName === "statementDisclaimer")?.value).toBe(DISCLAIMER);
  });

  test("the donor's statement covers July to June and prints the custom disclaimer as plain text", async ({ page }) => {
    await saveSettings({ statementDisclaimer: DISCLAIMER + " <b>bold</b>", statementYearStartMonth: "7" });
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2024`);
    await expect(page.getByText("2024–2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("statement-period")).toHaveText("Period: Jul 1, 2024 - Jun 30, 2025");
    const gift = page.getByRole("row", { name: /Mar 2, 2025.*General Fund.*400\.00/ });
    await expect(gift).toBeVisible();
    // The seed stores "Monthly tithe" as a private note, not the printable memo.
    await expect(page.getByText("Monthly tithe")).toHaveCount(0);
    const disclaimer = page.getByTestId("statement-disclaimer");
    await expect(disclaimer).toHaveText(RENDERED + " <b>bold</b>");
    await expect(disclaimer.locator("b")).toHaveCount(0);

    // March-May 2025 belongs to the year that started in July 2024, not the one starting July 2025.
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2025`);
    await expect(page.getByText("2025–2026 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(gift).toHaveCount(0);
  });

  test("the receipt prints the custom disclaimer", async ({ page }) => {
    await saveSettings({ statementDisclaimer: DISCLAIMER, statementYearStartMonth: "7" });
    await page.goto("/donations/receipt/DON00000001");
    await expect(page.getByTestId("statement-disclaimer")).toHaveText(RENDERED, { timeout: 15000 });
  });

  test("Giving Statements asks for the July-June range and Print All uses it", async ({ page }) => {
    await saveSettings({ statementDisclaimer: DISCLAIMER, statementYearStartMonth: "7" });
    const requests: string[] = [];
    page.on("request", (r) => { if (/\/giving\/(donations|fundDonations)\?/.test(r.url())) requests.push(r.url()); });
    await page.goto("/donations/statements");
    await page.locator('[role="combobox"]').first().click();
    const option = page.locator('[data-value="2024"]');
    await expect(option).toHaveText("July 2024 – June 2025");
    await option.click();
    await expect(page.getByRole("heading", { name: "Summary (2024–2025)" })).toBeVisible({ timeout: 15000 });
    expect(requests.some((url) => url.includes("startDate=2024-07-01&endDate=2025-06-30"))).toBe(true);
    for (const url of requests) expect(url).not.toMatch(/startDate=\d{4}-01-01/);

    await page.goto("/donations/print-all?year=2024");
    await expect(page.getByText("2024–2025 Annual Giving Statement").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("statement-disclaimer").first()).toHaveText(RENDERED);
  });

  test("the person's Giving pills are statement years and link to the matching statement", async ({ page }) => {
    await saveSettings({ statementDisclaimer: "", statementYearStartMonth: "7" });
    await page.goto(`/people/${JOHN_SMITH}`);
    await page.getByTestId("person-giving-all").click();
    const pill = page.getByTestId("year-pill-2024");
    await expect(pill).toHaveText("2024–2025", { timeout: 15000 });
    await pill.click();
    await expect(page.getByTestId("giving-statement")).toHaveAttribute("href", new RegExp(`/donations/print/${JOHN_SMITH}\\?year=2024$`));
  });
});

// Settings > Giving: the Tax ID and organization address print on the standard statement when filled in.
test.describe.serial("Statement Tax ID and organization address", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const JOHN_SMITH = "PER00000001";
  const TAX_ID = "12-3456789";
  const ADDRESS = "PO Box 100, Springfield, IL 62701";
  type SettingRow = { id?: string; churchId?: string; keyName: string; value?: string; public?: number };
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };

  const saveSettings = async (values: Record<string, string>) => {
    const existing: SettingRow[] = await (await ctx.get(`${API}/membership/settings`, auth)).json();
    const rows = Object.entries(values).map(([keyName, value]) => ({ ...(existing.find((s) => s.keyName === keyName) || { churchId: "CHU00000001", keyName }), public: 1, value }));
    expect((await ctx.post(`${API}/membership/settings`, { ...auth, data: rows })).ok()).toBeTruthy();
  };
  const clear = { statementFormat: "", statementRegistrationNumber: "", statementOrgAddress: "" };

  test.beforeAll(async () => {
    ctx = await request.newContext();
    const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = body.userChurches.find((c: { church?: { id?: string }; jwt: string }) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
  });

  test.afterAll(async () => {
    await saveSettings(clear);
    await ctx.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
  });

  test("the standard format shows and saves the Tax ID and organization address", async ({ page }) => {
    await saveSettings(clear);
    await navigateTo(page, "settings");
    await page.locator('[data-testid="settings-section-giving"]').click();
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="settings-giving"] [data-testid="small-button-edit"]').dispatchEvent("click");
    await expect(section.locator('[data-testid="statement-format-select"]')).toContainText("Standard", { timeout: 10000 });
    await expect(section.getByLabel("Tax ID")).toBeVisible();
    await section.locator('[data-testid="statement-registration-input"] input').fill(TAX_ID);
    await section.locator('[data-testid="statement-org-address-input"] input').fill(ADDRESS);
    const settingsPost = waitForStatementSave(page);
    await section.getByRole("button", { name: "Save" }).click();
    const response = await settingsPost;
    expect(response.ok()).toBe(true);
    const saved: SettingRow[] = response.request().postDataJSON();
    expect(saved.find((s) => s.keyName === "statementRegistrationNumber")?.value).toBe(TAX_ID);
    expect(saved.find((s) => s.keyName === "statementOrgAddress")?.value).toBe(ADDRESS);
  });

  test("blank settings print neither line on the standard statement", async ({ page }) => {
    await saveSettings(clear);
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2025`);
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("statement-tax-id")).toHaveCount(0);
    await expect(page.getByTestId("statement-org-address")).toHaveCount(0);
  });

  test("the standard statement, Print All and the receipt print the Tax ID and address", async ({ page }) => {
    await saveSettings({ statementFormat: "", statementRegistrationNumber: TAX_ID, statementOrgAddress: ADDRESS });
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2025`);
    await expect(page.getByTestId("statement-tax-id")).toHaveText("Tax ID: " + TAX_ID, { timeout: 15000 });
    await expect(page.getByTestId("statement-org-address")).toHaveText(ADDRESS);
    await expect(page.getByTestId("statement-legal-block")).toHaveCount(0);

    await page.goto("/donations/print-all?year=2025");
    await expect(page.getByTestId("statement-tax-id").first()).toHaveText("Tax ID: " + TAX_ID, { timeout: 15000 });

    await page.goto("/donations/receipt/DON00000001");
    await expect(page.getByTestId("statement-tax-id")).toHaveText("Tax ID: " + TAX_ID, { timeout: 15000 });
  });

  test("a country format prints them only in its legal block", async ({ page }) => {
    await saveSettings({ statementFormat: "canada", statementRegistrationNumber: TAX_ID, statementOrgAddress: ADDRESS });
    await page.goto(`/donations/print/${JOHN_SMITH}?year=2025`);
    const block = page.getByTestId("statement-legal-block");
    await expect(block).toContainText(TAX_ID, { timeout: 15000 });
    await expect(block).toContainText(ADDRESS);
    await expect(page.getByTestId("statement-tax-id")).toHaveCount(0);
    await expect(page.getByTestId("statement-org-address")).toHaveCount(0);
  });
});

// Country receipt formats: the CRA/AU/NZ legal block is driven by church settings and
// rendered on the printed statement. Demo giving data is 2025; John Smith is PER00000001.
test.describe.serial("Country statement formats", () => {
  const REG_NUMBER = "119288945RR0001";
  const original = new Map<string, string>();

  const setFormat = async (page: Page, formatLabel: string) => {
    await navigateTo(page, "settings");
    await page.locator('[data-testid="settings-section-giving"]').click();
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="settings-giving"] [data-testid="small-button-edit"]').dispatchEvent("click");
    const formatSelect = section.locator('[data-testid="statement-format-select"]');
    await expect(formatSelect).toBeVisible({ timeout: 10000 });
    if (formatLabel === "Standard" && original.size) {
      // Restore the original values while the Canadian fields are still mounted.
      await expect(formatSelect).toContainText("Canada");
      for (const [label, value] of original) await section.getByLabel(label).fill(value);
    }
    await formatSelect.click();
    await page.getByRole("option", { name: formatLabel, exact: true }).click();
    if (formatLabel !== "Standard") {
      for (const label of ["CRA Registration Number", "Authorized Signatory Name", "City of Issue"]) {
        original.set(label, await section.getByLabel(label).inputValue());
      }
      await section.getByLabel("CRA Registration Number").fill(REG_NUMBER);
      await section.getByLabel("Authorized Signatory Name").fill("Pastor Grace Miller");
      await section.getByLabel("City of Issue").fill("Toronto");
    }
    const settingsPost = waitForStatementSave(page);
    await section.getByRole("button", { name: "Save" }).click();
    expect((await settingsPost).ok()).toBeTruthy();
  };

  test.beforeEach(async ({ page }) => {
    // Without ?autoprint=1 the page never calls window.print(); stub it defensively.
    await page.addInitScript(() => {
      window.print = () => {};
      window.history.go = () => {};
    });
  });

  test("Canada format prints the CRA official receipt block with a receipt number", async ({ page }) => {
    await setFormat(page, "Canada - CRA official receipt");
    await page.goto("/donations/print/PER00000001?year=2025");

    const block = page.locator('[data-testid="statement-legal-block"]');
    await expect(block).toBeVisible({ timeout: 15000 });
    await expect(block.getByText("Official Receipt for Income Tax Purposes")).toBeVisible();
    await expect(block.getByText("Receipt number: 2025-PER00000001")).toBeVisible();
    await expect(block.getByText("Charity registration number: " + REG_NUMBER)).toBeVisible();
    await expect(block.getByText("Place of issue: Toronto")).toBeVisible();
    await expect(block.getByText(/Eligible amount of gift for income tax purposes: \$/)).toBeVisible();
    await expect(block.getByText("Pastor Grace Miller — Authorized signature")).toBeVisible();
    await expect(block.getByText("Canada Revenue Agency: canada.ca/charities-giving")).toBeVisible();
  });

  test("switching back to Standard drops the legal block", async ({ page }) => {
    await setFormat(page, "Standard");
    await page.goto("/donations/print/PER00000001?year=2025");
    await expect(page.getByText("2025 Annual Giving Statement")).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="statement-legal-block"]')).toHaveCount(0);
  });

  test("the Giving editor shows the default Standard format and All years instead of blank boxes", async ({ page }) => {
    await navigateTo(page, "settings");
    await page.locator('[data-testid="settings-section-giving"]').click();
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="settings-giving"] [data-testid="small-button-edit"]').dispatchEvent("click");
    await expect(section.locator('[data-testid="statement-format-select"]')).toContainText("Standard", { timeout: 10000 });
    await expect(section.locator('[data-testid="member-giving-years-select"]')).toContainText("All years");
  });
});
