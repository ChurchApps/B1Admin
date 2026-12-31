import fs from "fs";
import { type Browser, type Page, type APIRequestContext, type Locator, request, test as plainTest } from "@playwright/test";
import { donationsTest as test, expect } from "./helpers/test-fixtures";
import { fillFundForm } from "./helpers/donations";
import { login } from "./helpers/auth";
import { navigateToDonations, siblingNav } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";
import { confirmDelete } from "./helpers/fixtures";
import { mockChurchLogo } from "./helpers/print-logo";

// Test names: ZACCHAEUS/ZEBEDEE used throughout; covers Funds + Batches + Donation entry from donation-report.md/manual-input.md (steps 3-27).

const TEST_FUND_INITIAL = "Zacchaeus Fund";
const TEST_FUND_RENAMED = "Zebedee Fund";
const TEST_BATCH_INITIAL = "October 10, 2025 Batch";
const TEST_BATCH_RENAMED = "October 1, 2025 Batch";

// Every describe here edits the same fund and batch lists; a row added by one moves the row another is clicking.
test.describe.configure({ mode: "default" });

// Use getByRole (not data-cy) to avoid clicking the wrapper; MUI Button has inner span.
function fundRowEditButton(page: Page, name: string) {
  return page
    .locator("tr")
    .filter({ has: page.locator("a").getByText(name, { exact: true }) })
    .getByRole("button", { name: /Edit/ });
}

async function selectAnonymous(page: Page) {
  // Recent people loads above Anonymous and moves the button. The search
  // field also takes focus on mount, so use a click after the rows arrive.
  await expect(page.getByRole("row").filter({ has: page.getByRole("button", { name: "Add", exact: true }) }).first()).toBeVisible();
  await page.getByTestId("bulk-donation-anonymous").click();
}

async function openFundsTab(page: Page) {
  const fundsBtn = (await siblingNav(page)).getByText("Funds");
  await fundsBtn.click();
  await expect(page).toHaveURL(/\/donations\/funds/);
}

async function openBatchesTab(page: Page) {
  const batchesBtn = (await siblingNav(page)).getByText("Batches");
  await batchesBtn.click();
  await expect(page).toHaveURL(/\/donations\/batches/);
}

// Entire describe.serial chain — create fund → create batch → add/edit/delete donation →
// delete batch → delete fund. Each step relies on entities created earlier.
test.describe.serial("Donations Management", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
    await navigateToDonations(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
  });

  test.describe("Funds", () => {
    test.describe.configure({ retries: 0 });

    test("should create fund", async () => {
      await openFundsTab(page);
      const addBtn = page.locator('[data-testid="add-fund-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      await fillFundForm(page, { name: TEST_FUND_INITIAL, toggleTaxDeductible: true });

      await expect(page.locator("a").getByText(TEST_FUND_INITIAL, { exact: true })).toHaveCount(1, { timeout: 10000 });
      // Scope to this fund's row: other specs may have their own non-deductible fund in the list at the same time.
      const row = page.locator("tr").filter({ has: page.locator("a").getByText(TEST_FUND_INITIAL, { exact: true }) });
      await expect(row.getByText("Non-Deductible").first()).toBeVisible({ timeout: 10000 });
    });

    test("should edit fund", async () => {
      await openFundsTab(page);

      const editBtn = fundRowEditButton(page, TEST_FUND_INITIAL);
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      await fillFundForm(page, { name: TEST_FUND_RENAMED, toggleTaxDeductible: true });

      await expect(page.locator("a").getByText(TEST_FUND_RENAMED, { exact: true })).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator("a").getByText(TEST_FUND_INITIAL, { exact: true })).toHaveCount(0, { timeout: 10000 });
      const row = page.locator("tr").filter({ has: page.locator("a").getByText(TEST_FUND_RENAMED, { exact: true }) });
      await expect(row.getByText("Tax Deductible").first()).toBeVisible({ timeout: 10000 });
    });

    test("should cancel editing fund", async () => {
      await openFundsTab(page);
      const editBtn = fundRowEditButton(page, TEST_FUND_RENAMED);
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const fundName = page.locator('[name="fundName"]');
      await expect(fundName).toBeVisible({ timeout: 10000 });
      await expect(fundName).toHaveValue(TEST_FUND_RENAMED, { timeout: 10000 });
      await page.locator("button").getByText("Cancel").click({ force: true });
      await expect(fundName).toHaveCount(0, { timeout: 10000 });
    });
  });

  test.describe("Batches", () => {
    test.describe.configure({ retries: 0 });

    test("should create batch", async () => {
      await openBatchesTab(page);

      const addBtn = page.locator('[data-testid="add-batch-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      await page.locator('[name="name"]').fill(TEST_BATCH_INITIAL);
      await page.locator('[name="date"]').fill("2025-10-10");
      const batchPost = page.waitForResponse(r => r.url().includes("/donationbatches") && r.request().method() === "POST", { timeout: 15000 }).catch((): null => null);
      await page.locator("button").getByText("Save", { exact: true }).click();
      await batchPost;

      await expect(page.locator("a").getByText(TEST_BATCH_INITIAL)).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator("p").getByText("Oct 10, 2025")).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit batch", async () => {
      await openBatchesTab(page);
      const batchLink = page.getByRole("link", { name: TEST_BATCH_INITIAL, exact: true });
      await expect(batchLink).toBeVisible({ timeout: 10000 });
      await page.locator("tr", { has: batchLink }).getByRole("button", { name: "Edit" }).click();
      const batchName = page.locator("#batchBox [name=\"name\"]");
      await expect(batchName).toBeVisible({ timeout: 10000 });
      await expect(batchName).toHaveValue(TEST_BATCH_INITIAL, { timeout: 10000 });
      await batchName.fill(TEST_BATCH_RENAMED);
      await page.locator("#batchBox [name=\"date\"]").fill("2025-10-01");
      await page.locator("#batchBox button").getByText("Save").click();
      await expect(page.getByRole("link", { name: TEST_BATCH_RENAMED, exact: true })).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator("p").getByText("Oct 1, 2025")).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel editing batch", async () => {
      await openBatchesTab(page);
      const batchLink = page.getByRole("link", { name: TEST_BATCH_RENAMED, exact: true });
      await expect(batchLink).toBeVisible({ timeout: 10000 });
      await page.locator("tr", { has: batchLink }).getByRole("button", { name: "Edit" }).click();
      const batchName = page.locator("#batchBox [name=\"name\"]");
      await expect(batchName).toBeVisible({ timeout: 10000 });
      await expect(batchName).toHaveValue(TEST_BATCH_RENAMED, { timeout: 10000 });
      await page.locator("#batchBox button").getByText("Cancel").evaluate((el: HTMLElement) => el.click());
      await expect(batchName).toHaveCount(0, { timeout: 10000 });
    });

    test("should add donation to batch", async () => {
      await openBatchesTab(page);

      await page.locator("a").getByText(TEST_BATCH_RENAMED).click();
      await expect(page).toHaveURL(/\/donations\/batches\//);

      await selectAnonymous(page);

      await page.locator('[data-testid="bulk-donation-date"] input').fill("2025-05-02");

      const methodSelect = page.locator('[data-testid="bulk-donation-method"] [role="combobox"]');
      await methodSelect.click();
      await page.locator('[data-value="Cash"]').click();

      const fundSelect = page.locator('[data-testid="bulk-donation-fund"] [role="combobox"]');
      await fundSelect.click();
      await page.locator("li").getByText(TEST_FUND_RENAMED, { exact: true }).click();

      await page.locator('[data-testid="bulk-donation-notes"] input').fill("Test Donation Notes");
      await page.locator('[data-testid="bulk-donation-amount"] input').fill("20.00");
      const submitBtn = page.locator('[data-testid="add-donation-submit"]');
      await expect(submitBtn).toBeVisible({ timeout: 10000 });
      await submitBtn.click();

      await expect(page.locator("table td").getByText("Anonymous")).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator("table td").getByText("May 2, 2025")).toHaveCount(1, { timeout: 10000 });
      await expect(page.locator("table td").getByText("$")).toHaveCount(2, { timeout: 10000 });
      await expect(page.locator("table td").getByText("Test Donation Notes")).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit a batch donation", async () => {
      await openBatchesTab(page);
      await page.locator("a").getByText(TEST_BATCH_RENAMED).click();
      await expect(page).toHaveURL(/\/donations\/batches\//);

      const editBtn = page.locator('[data-cy="edit-link-0"]');
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const amount = page.locator('[name="amount"]').first();
      await expect(amount).toBeVisible({ timeout: 10000 });
      await amount.fill("30.00");
      await page.locator("button").getByText("Save").click();

      await expect(page.locator("table td").filter({ hasText: /30\.00/ })).toHaveCount(2, { timeout: 10000 });
    });

    test("should split a donation across multiple funds", async () => {
      await openBatchesTab(page);
      await page.locator("a").getByText(TEST_BATCH_RENAMED).click();
      await expect(page).toHaveURL(/\/donations\/batches\//);

      const editBtn = page.locator('[data-cy="edit-link-0"]');
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const firstAmount = page.locator('input[name="amount"]').first();
      await expect(firstAmount).toBeVisible({ timeout: 10000 });
      await firstAmount.fill("20.00");

      const addRowBtn = page.locator('[aria-label="add-fund-donation"]');
      await expect(addRowBtn).toBeVisible({ timeout: 10000 });
      await addRowBtn.click();

      await page.locator('input[name="amount"]').nth(1).fill("15.00");

      await page.locator("button").getByText("Save").click();

      await expect(page.locator("table td").filter({ hasText: /35\.00/ })).toHaveCount(2, { timeout: 10000 });
    });

    test("should cancel editing a batch donation", async () => {
      await openBatchesTab(page);
      await page.locator("a").getByText(TEST_BATCH_RENAMED).click();
      await expect(page).toHaveURL(/\/donations\/batches\//);

      const editBtn = page.locator('[data-cy="edit-link-0"]');
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const amount = page.locator('[name="amount"]').first();
      await expect(amount).toBeVisible({ timeout: 10000 });
      await page.locator("button").getByText("Cancel").click();
      await expect(amount).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete a batch donation", async () => {
      await openBatchesTab(page);
      await page.locator("a").getByText(TEST_BATCH_RENAMED).click();
      await expect(page).toHaveURL(/\/donations\/batches\//);

      const editBtn = page.locator('[data-cy="edit-link-0"]');
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const deleteBtn = page.locator('[id="delete"]');
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);

      await expect(page.locator("table td").getByText("Anonymous")).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete batch", async () => {
      await openBatchesTab(page);
      const editBtn = page
        .locator("tr")
        .filter({ has: page.locator("a").getByText(TEST_BATCH_RENAMED) })
        .locator('[data-cy^="edit-"]');
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const deleteBtn = page.locator('[id="delete"]');
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);

      await expect(page.locator("a").getByText(TEST_BATCH_RENAMED)).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete fund", async () => {
      await openFundsTab(page);
      const fundLink = page.getByRole("link", { name: TEST_FUND_RENAMED, exact: true });
      const fundId = (await fundLink.getAttribute("href"))?.split("/").pop();
      expect(fundId).toBeTruthy();
      const editBtn = fundRowEditButton(page, TEST_FUND_RENAMED);
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      await expect(page.locator('[name="fundName"]')).toHaveValue(TEST_FUND_RENAMED);
      const deleteBtn = page.locator('[id="delete"]');
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      // Funds are soft-deleted; the gifts recorded to them stay, so the warning must not say otherwise.
      const dialog = page.locator('div[role="dialog"]').last();
      await expect(dialog).toContainText("Donations already recorded to it are kept");
      await expect(dialog).not.toContainText("all donations within it");
      const [removed] = await Promise.all([
        page.waitForResponse(r => r.request().method() === "DELETE" && new URL(r.url()).pathname.endsWith("/giving/funds/" + fundId)),
        dialog.getByRole("button", { name: "Delete", exact: true }).click()
      ]);
      expect(removed.ok()).toBeTruthy();
      await expect(fundLink).toHaveCount(0, { timeout: 10000 });
    });
  });
});

test.describe("Donations summary and fund detail (read-only)", () => {
  test("summary period toggle switches between Weekly / Monthly / Quarterly reports", async ({ page }) => {
    await expect(page.getByRole("heading", { name: "Filter Report" })).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: "Monthly" }).click();
    await expect(page.getByRole("button", { name: "Monthly" })).toHaveAttribute("aria-pressed", "true");

    await expect(page.getByRole("heading", { name: "Filter Report" })).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: "Quarterly" }).click();
    await expect(page.getByRole("button", { name: "Quarterly" })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("heading", { name: "Filter Report" })).toBeVisible({ timeout: 15000 });
  });

  test("Run Report renders the Giving Dashboard report with KPI cards", async ({ page }) => {
    const startDate = page.locator('[name="startDate"]');
    await expect(startDate).toBeVisible({ timeout: 15000 });
    await startDate.fill("2025-03-01");
    await page.locator('[name="endDate"]').fill("2025-05-01");
    await page.locator("button").getByText("Run Report").click();

    await expect(page.getByText("Giving Dashboard - Weekly")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Total Giving")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Unique Donors")).toBeVisible();
  });

  test("clicking a fund opens its detail page with date filter and donation history", async ({ page }) => {
    const fundsBtn = (await siblingNav(page)).getByText("Funds");
    await fundsBtn.click();
    await expect(page).toHaveURL(/\/donations\/funds/);

    await page.locator("a").getByText("General Fund", { exact: true }).click();
    await expect(page).toHaveURL(/\/donations\/funds\/FUN00000001/);

    await expect(page.locator('[data-cy="start-date"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-cy="end-date"]')).toBeVisible();
    const filterBtn = page.locator("button").filter({ hasText: /^Filter$/ });
    await expect(filterBtn).toBeVisible();

    await page.locator('[data-cy="start-date"] input').fill("2025-01-01");
    await page.locator('[data-cy="end-date"] input').fill("2025-12-31");
    await filterBtn.click();

    await expect(page.locator("table tbody tr").first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator("table tbody tr a").first()).toBeVisible();
  });
});

// Edge-case extensions: gaps from .notes/B1Admin-test-coverage-gaps.md §3 (donations).
test.describe("Donations — navigation and listing extras", () => {
  test("Donations primary page exposes Funds, Batches, Statements, Import Missing Gifts secondary nav", async ({ page }) => {
    await expect((await siblingNav(page)).getByText("Funds").first()).toBeVisible({ timeout: 15000 });
    await expect((await siblingNav(page)).getByText("Batches").first()).toBeVisible();
    await expect((await siblingNav(page)).getByText("Giving Statements").first()).toBeVisible();
    await expect((await siblingNav(page)).getByText("Import Missing Gifts").first()).toBeVisible();
  });

  test("Import Missing Gifts secondary nav item opens the import page", async ({ page }) => {
    await (await siblingNav(page)).getByText("Import Missing Gifts").first().click();
    await page.waitForURL(/\/donations\/stripe-import/, { timeout: 10000 });
    await expect(page.locator("#page-header-title")).toHaveText("Import Missing Gifts", { timeout: 10000 });
  });

  test("Funds list page shows the seed General Fund", async ({ page }) => {
    const fundsBtn = (await siblingNav(page)).getByText("Funds").first();
    await fundsBtn.click();
    await page.waitForURL(/\/donations\/funds/, { timeout: 10000 });
    await expect(page.locator("a").getByText("General Fund", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("Giving Link dialog shows a copyable URL with the fund preselected", async ({ page }) => {
    const fundsBtn = (await siblingNav(page)).getByText("Funds").first();
    await fundsBtn.click();
    await page.waitForURL(/\/donations\/funds/, { timeout: 10000 });

    await page.getByRole("row", { name: /General Fund/ }).getByRole("button", { name: "Giving Link" }).click();
    const urlField = page.getByTestId("giving-link-url");
    await expect(urlField).toBeVisible({ timeout: 10000 });
    await expect(urlField).toHaveValue(/\/donate\?fundId=FUN00000001/);

    // The QR code follows the link, including the amount (ChurchAppsSupport#1426).
    const qr = page.getByTestId("giving-link-qr");
    await expect(qr).toBeVisible({ timeout: 10000 });
    const qrBefore = await qr.evaluate((c: HTMLCanvasElement) => c.toDataURL());

    await page.getByTestId("giving-link-amount").fill("50");
    await expect(urlField).toHaveValue(/\/donate\?fundId=FUN00000001&amount=50/);
    await expect(qr).toBeVisible();
    await expect.poll(() => qr.evaluate((c: HTMLCanvasElement) => c.toDataURL())).not.toBe(qrBefore);

    const download = page.waitForEvent("download");
    await page.getByTestId("giving-link-download").click();
    expect((await download).suggestedFilename()).toBe("giving-qr-general-fund.png");

    await page.getByTestId("copy-giving-link").click();
    await page.getByTestId("close-giving-link").click();
    await expect(urlField).toHaveCount(0);
  });

  test("Batches list page exposes Add Batch and Import missing gifts affordances", async ({ page }) => {
    const batchesBtn = (await siblingNav(page)).getByText("Batches").first();
    await batchesBtn.click();
    await page.waitForURL(/\/donations\/batches/, { timeout: 10000 });
    // Either an "Add" button or "+" icon button on the batches page.
    const addBtn = page.locator("button").getByText(/Add/).first();
    await expect(addBtn).toBeVisible({ timeout: 10000 });
    // The import link is shown on Batches page (see donation-statements.spec for the navigation).
    await expect(page.locator("a").filter({ hasText: /^Import missing gifts$/i }).first())
      .toBeVisible({ timeout: 10000 });
  });

  test("Donation Summary autorun loads default report on landing", async ({ page }) => {
    // No navigation needed — donationsTest fixture lands on /donations which auto-runs the report.
    await expect(page.getByRole("heading", { name: "Filter Report" })).toBeVisible({ timeout: 15000 });
    // Period toggle: Weekly is the default selection.
    await expect(page.getByRole("button", { name: "Weekly" })).toHaveAttribute("aria-pressed", "true");
  });

  // Own batch (not the shared serial-chain fixture) so this doesn't depend on the Batches chain above.
  test("bulk donation entry: styled Anonymous/Change buttons and a split-funds hint that opens the full editor", async ({ page }) => {
    const batchName = "Hint Spec Batch " + Date.now().toString().slice(-6);
    await openBatchesTab(page);
    await page.locator('[data-testid="add-batch-button"]').click();
    await page.locator('[name="name"]').fill(batchName);
    await page.locator("button").getByText("Save", { exact: true }).click();
    await page.locator("a").getByText(batchName, { exact: true }).click();
    await expect(page).toHaveURL(/\/donations\/batches\//);

    await selectAnonymous(page);

    const change = page.getByRole("button", { name: "Change" });
    await expect(change).toBeVisible({ timeout: 10000 });
    await change.click();
    await expect(page.getByRole("button", { name: "Anonymous" })).toBeVisible({ timeout: 10000 });
    await selectAnonymous(page);

    const hintLink = page.locator('[data-testid="bulk-donation-full-editor"]');
    await expect(hintLink).toBeVisible({ timeout: 10000 });
    await hintLink.click();

    await expect(page.locator('[aria-label="add-fund-donation"]')).toBeVisible({ timeout: 10000 });
    await page.locator("button").getByText("Cancel").click();
  });
});

test.describe("Fund visibility", () => {
  test.describe.configure({ retries: 0 });

  test("unchecking Visible to Donors shows a Hidden chip; re-checking it removes the chip", async ({ page }) => {
    const TEST_HIDDEN_FUND = "Zacchaeus Concealed Fund";

    const fundsBtn = (await siblingNav(page)).getByText("Funds").first();
    await fundsBtn.click();
    await expect(page).toHaveURL(/\/donations\/funds/, { timeout: 10000 });

    const addBtn = page.locator('[data-testid="add-fund-button"]');
    await expect(addBtn).toBeVisible({ timeout: 10000 });
    await addBtn.click();

    const fundName = page.locator('[name="fundName"]');
    await expect(fundName).toBeVisible({ timeout: 10000 });
    await fundName.fill(TEST_HIDDEN_FUND);

    const visibleInput = page.locator('[data-testid="fund-visible-checkbox"] input');
    await expect(visibleInput).toBeChecked();
    await visibleInput.click();
    await expect(visibleInput).not.toBeChecked();

    const fundPost1 = page.waitForResponse((r) => r.url().includes("/giving/funds") && r.request().method() === "POST", { timeout: 15000 });
    await page.locator("#fundsBox").getByRole("button", { name: "Save" }).click();
    await fundPost1;

    const row = page.locator("tr").filter({ has: page.locator("a").getByText(TEST_HIDDEN_FUND, { exact: true }) });
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row.getByText("Hidden", { exact: true })).toBeVisible({ timeout: 10000 });

    const editBtn = row.getByRole("button", { name: /Edit/ });
    await editBtn.click();
    const visibleInput2 = page.locator('[data-testid="fund-visible-checkbox"] input');
    await expect(visibleInput2).toBeVisible({ timeout: 10000 });
    await expect(visibleInput2).not.toBeChecked();
    await visibleInput2.click();
    await expect(visibleInput2).toBeChecked();
    const fundPost2 = page.waitForResponse((r) => r.url().includes("/giving/funds") && r.request().method() === "POST", { timeout: 15000 });
    await page.locator("#fundsBox").getByRole("button", { name: "Save" }).click();
    await fundPost2;

    const row2 = page.locator("tr").filter({ has: page.locator("a").getByText(TEST_HIDDEN_FUND, { exact: true }) });
    await expect(row2).toBeVisible({ timeout: 10000 });
    await expect(row2.getByText("Hidden", { exact: true })).toHaveCount(0, { timeout: 10000 });

    await row2.getByRole("button", { name: /Edit/ }).click();
    await page.locator("#fundsBox").getByRole("button", { name: "Delete" }).click();
    await confirmDelete(page);
    await expect(page.locator("a").getByText(TEST_HIDDEN_FUND, { exact: true })).toHaveCount(0, { timeout: 10000 });
  });
});

test.describe("QuickBooks export", () => {
  test.describe.configure({ retries: 0 });

  // Seed batch "March 2, 2025 Batch" (BAT00000001) already splits 7 donations across 6 funds —
  // General 1540 / Building 100 / Missions 50 / Youth 90 / Food Pantry 40 / Benevolence 80, total 1900.
  test("Export for QuickBooks produces a balanced journal entry CSV", async ({ page }) => {
    await page.goto("/donations/batches/BAT00000001");
    await expect(page.locator("#page-header-title")).toHaveText("March 2, 2025 Batch", { timeout: 15000 });

    // ExportLink lazy-loads react-csv; wait for the real <a download> wrapper, not the inert Suspense fallback button.
    const qboLink = page.locator("a").filter({ has: page.getByRole("button", { name: "Export for QuickBooks" }) });
    await expect(qboLink).toBeVisible({ timeout: 15000 });
    const [download] = await Promise.all([page.waitForEvent("download", { timeout: 15000 }), qboLink.click()]);
    const filePath = await download.path();
    const content = fs.readFileSync(filePath!, "utf-8");

    const allLines = content.trim().replace(/^\uFEFF/, "").split("\n").filter((l) => l.length > 0);
    const parseCsvLine = (line: string) => line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
    expect(parseCsvLine(allLines[0])).toEqual(["JournalNo", "JournalDate", "AccountName", "Debits", "Credits", "Description", "Name"]);
    const rows = allLines.slice(1).map(parseCsvLine);
    const debitRow = rows.find((r) => r[2] === "Undeposited Funds");
    const creditRows = rows.filter((r) => r[2] !== "Undeposited Funds");

    expect(debitRow).toBeTruthy();
    const debitTotal = parseFloat(debitRow![3]);
    const creditTotal = creditRows.reduce((sum, r) => sum + parseFloat(r[4]), 0);
    expect(debitTotal).toBeCloseTo(1900, 2);
    expect(creditTotal).toBeCloseTo(debitTotal, 2);
    expect(creditRows.some((r) => r[2] === "General Fund" && parseFloat(r[4]) === 1540)).toBe(true);
    expect(creditRows.some((r) => r[2] === "Building Fund" && parseFloat(r[4]) === 100)).toBe(true);
    expect(creditRows.some((r) => r[2] === "Missions Fund" && parseFloat(r[4]) === 50)).toBe(true);
    expect(creditRows.some((r) => r[2] === "Youth Ministry" && parseFloat(r[4]) === 90)).toBe(true);
    expect(creditRows.some((r) => r[2] === "Food Pantry" && parseFloat(r[4]) === 40)).toBe(true);
    expect(creditRows.some((r) => r[2] === "Benevolence Fund" && parseFloat(r[4]) === 80)).toBe(true);
  });
});

// Notes column: seed the batch directly via API (the BatchEdit date field is a
// known-broken MUI date section input under Playwright, unrelated to this feature)
// so the UI portion only exercises what's actually under test — bulk entry + list display.
const API_BASE = process.env.API_BASE || "http://localhost:8084";
const NOTES_BATCH_NAME = "Habakkuk Notes Batch";
const NOTES_TEXT = "Envelope #42 — pledge campaign gift";
// Longer than the old 200px clipped cell, so a nowrap/ellipsis regression shows as scrollWidth > clientWidth.
const LONG_NOTE = "Envelope #42 for the building fund pledge campaign, given in memory of Donald Clark by the whole family at the fall dinner";

async function apiAuth(ctx: APIRequestContext) {
  const res = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  return { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
}

test.describe("Donations list — notes column", () => {
  test.describe.configure({ retries: 0 });
  const batchIds: string[] = [];

  async function createNotesBatch() {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: NOTES_BATCH_NAME, batchDate: "2025-11-01" }] });
    const batchId: string = (await batchRes.json())[0].id;
    batchIds.push(batchId);
    await ctx.dispose();
    return batchId;
  }

  test.afterAll(async () => {
    if (batchIds.length === 0) return;
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    for (const batchId of batchIds) await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("a donation's notes show in the batch donations list", async ({ page }) => {
    const batchId = await createNotesBatch();

    await page.goto(`/donations/batches/${batchId}`);
    await expect(page).toHaveURL(new RegExp(`/donations/batches/${batchId}`));

    const anon = page.locator("button").getByText("Anonymous");
    await expect(anon).toBeVisible({ timeout: 10000 });
    await anon.click();

    await page.locator('[data-testid="bulk-donation-notes"] input').fill(NOTES_TEXT);
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("15.00");
    await page.locator('[data-testid="add-donation-submit"]').click();

    await expect(page.locator("table td").getByText(NOTES_TEXT)).toHaveCount(1, { timeout: 10000 });
  });

  // ChurchAppsSupport#1511: a long note shows in full instead of being cut off with an ellipsis.
  test("a long note shows in full in the batch donations list, not clipped", async ({ page }) => {
    const batchId = await createNotesBatch();
    await page.goto(`/donations/batches/${batchId}`);
    const anon = page.locator("button").getByText("Anonymous");
    await expect(anon).toBeVisible({ timeout: 10000 });
    await anon.click();

    await page.locator('[data-testid="bulk-donation-notes"] input').fill(LONG_NOTE);
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("15.00");
    await page.locator('[data-testid="add-donation-submit"]').click();

    const note = page.locator("table td").getByText(LONG_NOTE);
    await expect(note).toBeVisible({ timeout: 10000 });
    await expect(note).toHaveText(LONG_NOTE);
    const clipped = await note.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(clipped).toBe(false);
  });
});

// ChurchAppsSupport#1511: the person's giving history (/people/:id → All years) shows a long note in full too.
test.describe("Person giving history — notes column", () => {
  test.describe.configure({ retries: 0 });
  const DONOR_ID = "PER00000080"; // Donald Clark
  let batchId: string;
  let donationId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    // Make sure the church has not hidden giving on person records.
    const settings = await (await ctx.get(`${API_BASE}/membership/settings`, auth)).json();
    const hideSetting = (settings || []).find((s: any) => s.keyName === "hideGivingOnPerson");
    if (hideSetting?.id) await ctx.delete(`${API_BASE}/membership/settings/${hideSetting.id}`, auth);

    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: NOTES_BATCH_NAME, batchDate: new Date().toISOString().split("T")[0] }] });
    batchId = (await batchRes.json())[0].id;
    // Current-year date so pickDefaultYear lands on the year holding this gift.
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, {
      ...auth,
      data: [{ batchId, personId: DONOR_ID, donationDate: new Date().toISOString(), amount: 15, currency: "usd", method: "Check", notes: LONG_NOTE }]
    });
    expect(donationRes.status()).toBe(200);
    donationId = (await donationRes.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    if (donationId) await ctx.delete(`${API_BASE}/giving/donations/${donationId}`, auth);
    if (batchId) await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("a long note shows in full on the person's giving history, not clipped", async ({ page }) => {
    await page.goto(`/people/${DONOR_ID}`);
    const allGiving = page.getByTestId("person-giving-all");
    await expect(allGiving).toBeVisible({ timeout: 15000 });
    await allGiving.click();

    const note = page.locator("table td").getByText(LONG_NOTE);
    await expect(note).toBeVisible({ timeout: 10000 });
    await expect(note).toHaveText(LONG_NOTE);
    const clipped = await note.evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(clipped).toBe(false);
  });
});

// ChurchAppsSupport#1425: a counting team can tell who typed in each gift without a signature sheet.
const ENTERED_BY_BATCH_NAME = "Zacchaeus Entered By Batch";

test.describe("Donations list — entered by", () => {
  test.describe.configure({ retries: 0 });
  let batchId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...(await apiAuth(ctx)), data: [{ name: ENTERED_BY_BATCH_NAME, batchDate: "2025-11-09" }] });
    batchId = (await batchRes.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, await apiAuth(ctx));
    await ctx.dispose();
  });

  test("a hand-entered gift shows who entered it, on the batch page and its printout", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    const anon = page.locator("button").getByText("Anonymous");
    await expect(anon).toBeVisible({ timeout: 10000 });
    await anon.click();
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("15.00");
    await page.locator('[data-testid="add-donation-submit"]').click();

    await expect(page.getByTestId("donation-entered-by")).toHaveText("Entered by Demo User", { timeout: 10000 });

    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches/print-all?start=2025-11-09&end=2025-11-09");
    const doc = page.getByTestId("batch-print-document").filter({ hasText: ENTERED_BY_BATCH_NAME });
    await expect(doc.getByText("Entered by Demo User", { exact: true })).toBeVisible({ timeout: 15000 });
  });

  test("the stamp comes from the server and survives an edit", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const created = await ctx.post(`${API_BASE}/giving/donations`, { ...auth, data: [{ batchId, donationDate: "2025-11-09", amount: 10, method: "Check", enteredBy: "PER00000001" }] });
    const gift = (await created.json())[0];
    const stamped = await (await ctx.get(`${API_BASE}/giving/donations/${gift.id}`, auth)).json();
    expect(stamped.enteredBy).toBeTruthy();
    expect(stamped.enteredBy).not.toBe("PER00000001");

    await ctx.post(`${API_BASE}/giving/donations`, { ...auth, data: [{ ...stamped, amount: 20, enteredBy: "PER00000001" }] });
    const edited = await (await ctx.get(`${API_BASE}/giving/donations/${gift.id}`, auth)).json();
    expect(Number(edited.amount)).toBe(20);
    expect(edited.enteredBy).toBe(stamped.enteredBy);
    await ctx.dispose();
  });

  // ChurchAppsSupport#1725: the moment each gift was keyed in shows under its date, so same-day gifts can be told apart.
  test("a gift shows when it was entered under its date, on the batch page and its printout", async ({ page }) => {
    const ctx = await request.newContext();
    const before = Date.now();
    const created = await ctx.post(`${API_BASE}/giving/donations`, { ...(await apiAuth(ctx)), data: [{ batchId, donationDate: "2025-11-09", amount: 12, method: "Cash" }] });
    const gift = (await created.json())[0];
    await ctx.dispose();

    const enteredWithinTwoMinutes = (text: string) => {
      const entered = new Date(text.replace(/^Entered /, "").replace(/\u202f/g, " ")).getTime();
      return Math.abs(entered - before) < 2 * 60 * 1000;
    };

    await page.goto(`/donations/batches/${batchId}`);
    const caption = page.getByTestId("donation-row-" + gift.id).getByTestId("donation-entered-at");
    await expect(caption).toHaveText(/^Entered .*\d{1,2}:\d{2}/, { timeout: 10000 });
    expect(enteredWithinTwoMinutes((await caption.textContent()) || "")).toBe(true);

    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches/print-all?start=2025-11-09&end=2025-11-09");
    const doc = page.getByTestId("batch-print-document").filter({ hasText: ENTERED_BY_BATCH_NAME });
    await expect(doc.getByTestId("donation-entered-at").first()).toHaveText(/^Entered .*\d{1,2}:\d{2}/, { timeout: 15000 });
  });

  test("gifts with no recorded enterer show no caption", async ({ page }) => {
    await page.goto("/donations/batches/BAT00000001");
    await expect(page.locator('[data-testid^="donation-row-"]').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("donation-entered-by")).toHaveCount(0);
  });
});

// Refunds: the demo church has no Stripe sandbox, so the button/visibility rules and the list
// chip run against API-seeded rows and the refund POST itself is route-mocked.
const REFUND_BATCH_NAME = "Zacchaeus Refund Batch";

test.describe("Donation refunds", () => {
  test.describe.configure({ retries: 0 });
  let batchId: string;
  let gatewayDonationId: string;
  let manualDonationId: string;
  let refundedDonationId: string;
  let mobileDonationId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: REFUND_BATCH_NAME, batchDate: "2025-11-02" }] });
    batchId = (await batchRes.json())[0].id;
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, {
      ...auth,
      data: [
        { batchId, donationDate: "2025-11-02", amount: 25, method: "Card", status: "complete", transactionId: "pi_zacchaeus" },
        { batchId, donationDate: "2025-11-02", amount: 10, method: "Check", status: "complete" },
        { batchId, donationDate: "2025-11-02", amount: 40, method: "Card", status: "refunded", transactionId: "pi_zebedee" },
        { batchId, donationDate: "2025-11-02", amount: 15, method: "Mobile Money", methodDetails: "MTN MOMO ****6789", status: "complete", transactionId: "5f06879e-1506-4c98-a79d-1e93c9dcd17f" }
      ]
    });
    const donations = await donationRes.json();
    [gatewayDonationId, manualDonationId, refundedDonationId, mobileDonationId] = donations.map((d: any) => d.id);
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  const openDonation = async (page: Page, donationId: string) => {
    await page.getByTestId("donation-row-" + donationId).getByRole("button", { name: "Edit" }).click();
  };

  test("Refund is offered on a gateway donation and hidden on a manual one", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.locator("#page-header-title")).toHaveText(REFUND_BATCH_NAME, { timeout: 15000 });

    await openDonation(page, gatewayDonationId);
    await expect(page.getByTestId("refund-donation")).toBeVisible({ timeout: 10000 });
    await page.locator("#donationBox").getByRole("button", { name: "Cancel" }).click();

    await openDonation(page, manualDonationId);
    await expect(page.locator("#donationBox")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("refund-donation")).toHaveCount(0);
  });

  test("an already refunded donation shows a Refunded chip and no Refund button", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    const row = page.getByTestId("donation-row-" + refundedDonationId);
    await expect(row.getByText("Refunded", { exact: true })).toBeVisible({ timeout: 15000 });
    // 25 + 10 + 15 complete, the 40 refunded gift is left out of the batch total.
    await expect(page.getByRole("row", { name: /Total/ })).toContainText("50.00");

    await openDonation(page, refundedDonationId);
    await expect(page.locator("#donationBox")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("refund-donation")).toHaveCount(0);
  });

  test("confirming a refund posts to the gateway and closes the editor", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.locator("#page-header-title")).toHaveText(REFUND_BATCH_NAME, { timeout: 15000 });

    await page.route("**/donate/refund/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, refundId: "re_1" }) }));
    const refundPost = page.waitForRequest((r) => r.url().includes("/donate/refund/" + gatewayDonationId) && r.method() === "POST", { timeout: 15000 });

    await openDonation(page, gatewayDonationId);
    await page.getByTestId("refund-donation").click();
    await confirmDelete(page);

    await refundPost;
    await expect(page.locator("#donationBox")).toHaveCount(0, { timeout: 10000 });
  });

  test("a refund the gateway is still sending says so and is not offered again", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.route("**/donate/refund/**", (route) => route.fulfill({ json: { success: true, pending: true, refundId: "re_2" } }));

    await openDonation(page, mobileDonationId);
    await expect(page.locator("#donationBox").getByRole("combobox", { name: "Method" })).toHaveText("Mobile Money", { timeout: 10000 });
    await page.getByTestId("refund-donation").click();
    await confirmDelete(page);

    await expect(page.getByTestId("refund-pending")).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("refund-donation")).toHaveCount(0);
  });

  test("a failed refund shows the gateway error and leaves the editor open", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.locator("#page-header-title")).toHaveText(REFUND_BATCH_NAME, { timeout: 15000 });

    await page.route("**/donate/refund/**", (route) => route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "Charge has already been refunded." }) }));

    await openDonation(page, gatewayDonationId);
    await page.getByTestId("refund-donation").click();
    await confirmDelete(page);

    await expect(page.getByTestId("refund-error")).toHaveText("Charge has already been refunded.", { timeout: 10000 });
    await expect(page.locator("#donationBox")).toBeVisible();
  });
});

// In-Kind gifts: every donation form offers In-Kind and labels its detail box "Item".
const IN_KIND_BATCH_NAME = "Zacchaeus In-Kind Batch";

test.describe("In-kind donations", () => {
  test.describe.configure({ retries: 0 });
  let batchId: string;
  let donationId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: IN_KIND_BATCH_NAME, batchDate: "2025-11-03" }] });
    batchId = (await batchRes.json())[0].id;
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, {
      ...auth,
      data: [{ batchId, donationDate: "2025-11-03", amount: 5000, method: "In-Kind", methodDetails: "2014 Honda Civic", status: "complete" }]
    });
    donationId = (await donationRes.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("full donation editor keeps an in-kind gift's method and item", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("donation-row-" + donationId).getByRole("button", { name: "Edit" }).click();

    const box = page.locator("#donationBox");
    await expect(box.getByTestId("payment-method-select")).toContainText("In-Kind", { timeout: 10000 });
    await expect(box.getByLabel("Item")).toHaveValue("2014 Honda Civic");
  });

  test("batch quick entry labels the in-kind detail Item", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("bulk-donation-anonymous").click();

    await page.locator('[data-testid="bulk-donation-method"] [role="combobox"]').click();
    await page.locator('[data-value="In-Kind"]').click();

    const details = page.getByTestId("bulk-donation-method-details").getByRole("textbox");
    await expect(details).toBeVisible();
    await expect(details).toHaveAccessibleName("Item");
  });

  test("Log a gift shows an Item box for in-kind and no detail box for cash", async ({ page }) => {
    await page.goto(`/people/${DONALD_CLARK_ID}`);
    await page.getByTestId("person-log-gift").first().click();

    const form = page.getByTestId("log-gift-form");
    await form.getByRole("combobox", { name: "Method" }).click();
    await page.getByRole("option", { name: "In-Kind" }).click();
    await expect(form.getByRole("textbox", { name: "Item" })).toBeVisible();

    await form.getByRole("combobox", { name: "Method" }).click();
    await page.getByRole("option", { name: "Cash" }).click();
    for (const name of ["Item", "Check #", "Last 4 digits"]) {
      await expect(form.getByRole("textbox", { name, exact: true })).toHaveCount(0);
    }
  });
});

// An In-Kind gift may be saved with no amount: the item is required instead, and one zero fund row keeps the gift on statements.
test.describe("In-kind donations with no amount", () => {
  test.describe.configure({ retries: 0 });
  // Not 2025: the statement specs count that year's donors in parallel.
  const BATCH_DATE = "2024-06-11";
  const AMOUNT_ERROR = "Enter an amount greater than zero";
  const ITEM_ERROR = "Describe the item, or enter an amount.";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let batchId: string;

  test.beforeAll(async () => {
    ctx = await request.newContext();
    auth = await apiAuth(ctx);
  });
  test.afterAll(async () => { await ctx.dispose(); });

  test.beforeEach(async () => {
    batchId = (await (await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: "Zacchaeus No Amount Batch", batchDate: BATCH_DATE }] })).json())[0].id;
  });
  test.afterEach(async () => {
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
  });

  const fundRows = async (donationId: string) => (await ctx.get(`${API_BASE}/giving/funddonations?donationId=${donationId}`, auth)).json();
  const isDonationPost = (url: string, method: string) => /\/giving\/donations$/.test(url) && method === "POST";
  const savedGift = async (page: Page, save: () => Promise<void>) => {
    const response = page.waitForResponse((r) => isDonationPost(r.url(), r.request().method()));
    await save();
    const res = await response;
    expect(res.ok()).toBeTruthy();
    return (await res.json())[0];
  };
  const expectNoAmountGift = async (gift: any, item: string) => {
    const saved = await (await ctx.get(`${API_BASE}/giving/donations/${gift.id}`, auth)).json();
    expect(saved).toMatchObject({ method: "In-Kind", methodDetails: item });
    expect(Number(saved.amount)).toBe(0);
    const rows = await fundRows(gift.id);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(0);
    expect(rows[0].fundId).toBeTruthy();
  };
  const pickMethod = async (page: Page, select: Locator, method: string) => {
    await select.getByRole("combobox").click();
    await page.locator(`[data-value="${method}"]`).click();
  };

  test("Log a gift saves an in-kind item with no amount, and still needs an item or an amount", async ({ page }) => {
    const posts: string[] = [];
    page.on("request", (r) => { if (isDonationPost(r.url(), r.method())) posts.push(r.url()); });
    await page.goto(`/people/${DONALD_CLARK_ID}`);
    await page.getByTestId("person-log-gift").first().click();
    const form = page.getByTestId("log-gift-form");
    await form.getByLabel("Date").fill(BATCH_DATE);
    await expect(page.getByTestId("log-gift-save")).toBeEnabled();

    await page.getByTestId("log-gift-save").click();
    await expect(form.getByText(AMOUNT_ERROR)).toBeVisible();

    await form.getByRole("combobox", { name: "Method" }).click();
    await page.getByRole("option", { name: "In-Kind" }).click();
    await page.getByTestId("log-gift-save").click();
    await expect(form.getByText(ITEM_ERROR)).toBeVisible();
    await expect(form.getByText(AMOUNT_ERROR)).toHaveCount(0);
    expect(posts).toHaveLength(0);

    await form.getByRole("textbox", { name: "Item" }).fill("Upright piano");
    const gift = await savedGift(page, () => page.getByTestId("log-gift-save").click());
    try {
      await expectNoAmountGift(gift, "Upright piano");
      await expect(form).toHaveCount(0);
    } finally {
      // The gift lands in whichever batch already has this date, so it is removed on its own.
      await ctx.delete(`${API_BASE}/giving/donations/${gift.id}`, auth);
    }
  });

  test("quick entry saves an in-kind item with no amount, and refuses one with neither or a negative amount", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("bulk-donation-anonymous").click();
    await pickMethod(page, page.getByTestId("bulk-donation-method"), "In-Kind");
    await page.getByTestId("add-donation-submit").click();
    await expect(page.getByText(ITEM_ERROR)).toBeVisible();

    await page.getByTestId("bulk-donation-method-details").getByRole("textbox").fill("Folding tables");
    await page.getByTestId("bulk-donation-amount").locator("input").fill("-5");
    await page.getByTestId("add-donation-submit").click();
    await expect(page.getByText(AMOUNT_ERROR)).toBeVisible();

    await page.getByTestId("bulk-donation-amount").locator("input").fill("");
    const gift = await savedGift(page, () => page.getByTestId("add-donation-submit").click());
    await expectNoAmountGift(gift, "Folding tables");
  });

  test("full editor saves a no-amount in-kind gift, and clearing an amount keeps the gift in its fund", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("bulk-donation-anonymous").click();
    await page.getByTestId("bulk-donation-full-editor").click();
    const box = page.locator("#donationBox");
    await pickMethod(page, box.getByTestId("payment-method-select"), "In-Kind");
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByText(ITEM_ERROR)).toBeVisible();
    await box.getByLabel("Item").fill("2014 Honda Civic");
    const gift = await savedGift(page, () => box.getByRole("button", { name: "Save" }).click());
    await expectNoAmountGift(gift, "2014 Honda Civic");

    // An estimate recorded earlier can be cleared: the split collapses to one zero row instead of losing every fund row.
    const estimated = (await (await ctx.post(`${API_BASE}/giving/donations`, {
      ...auth,
      data: [{ batchId, donationDate: BATCH_DATE, amount: 500, method: "In-Kind", methodDetails: "Sound board", status: "complete", fundDonations: [{ fundId: GENERAL_FUND_ID, amount: 300 }, { fundId: GENERAL_FUND_ID, amount: 200 }] }]
    })).json())[0];
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("donation-row-" + estimated.id).getByRole("button", { name: "Edit" }).click();
    const amounts = box.getByRole("spinbutton");
    await expect(amounts).toHaveCount(2);
    await amounts.nth(0).fill("0");
    await amounts.nth(1).fill("");
    await savedGift(page, () => box.getByRole("button", { name: "Save" }).click());
    await expect(box).toHaveCount(0);
    await expectNoAmountGift(estimated, "Sound board");
  });
});

// Mixed-currency totals: gifts keep their own currency, but every dashboard total is converted into the
// church currency (USD on the demo church) by the Api with its own cached exchange rates. The expected
// figure is rebuilt here from the Api's read-only rate table, so the spec follows the live rate.
const MIXED_BATCH_NAME = "Zacchaeus Euro Batch";
const DONALD_CLARK_ID = "PER00000080";
const GENERAL_FUND_ID = "FUN00000001";
const CONVERTED_NOTE = "Converted at current exchange rates";

test.describe("Mixed-currency giving totals", () => {
  // Serial so beforeAll seeds the euro gift once; parallel workers each ran it and doubled the totals.
  test.describe.configure({ mode: "serial", retries: 0 });
  let batchId: string;
  let expectedTotal: string; // header stats round to whole units: "$215"
  let expectedExact: string; // list rows keep cents: "$214.60"

  // February 2024 holds no seed gifts, so date filters isolate these two: €100 from Donald Clark + $100 anonymous.
  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: MIXED_BATCH_NAME, batchDate: "2024-02-04" }] });
    batchId = (await batchRes.json())[0].id;
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, {
      ...auth,
      data: [
        { batchId, personId: DONALD_CLARK_ID, donationDate: "2024-02-04", amount: 100, currency: "eur", method: "Check", status: "complete" },
        { batchId, donationDate: "2024-02-04", amount: 100, currency: "usd", method: "Cash", status: "complete" }
      ]
    });
    const donations = await donationRes.json();
    await ctx.post(`${API_BASE}/giving/funddonations`, { ...auth, data: donations.map((d: any) => ({ donationId: d.id, fundId: GENERAL_FUND_ID, amount: 100 })) });

    const ratesRes = await ctx.get(`${API_BASE}/giving/donations/exchange-rates`, auth);
    const table = await ratesRes.json();
    expect(table.base).toBe("usd");
    expect(table.rates?.EUR, "Api could not load EUR rates from frankfurter").toBeGreaterThan(0);
    const total = 100 + Number((100 / table.rates.EUR).toFixed(2));
    expect(Math.round(total)).not.toBe(200);
    expectedTotal = "$" + Math.round(total).toLocaleString("en-US");
    expectedExact = "$" + total.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("batch page totals the euro gift in the church currency and labels it", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.getByTestId("batch-total-amount")).toHaveText(expectedTotal, { timeout: 15000 });
    await expect(page.getByText(CONVERTED_NOTE).first()).toBeVisible();
    // The gift itself stays in euros.
    await expect(page.locator('[data-testid^="donation-row-"]').filter({ hasText: "Donald Clark" })).toContainText("€100.00");
  });

  test("batches list shows the converted batch total", async ({ page }) => {
    await page.goto("/donations/batches");
    const row = page.locator("table tbody tr").filter({ hasText: MIXED_BATCH_NAME });
    await expect(row).toBeVisible({ timeout: 15000 });
    await expect(row.getByTestId("batch-row-total")).toHaveText(expectedExact);
    await expect(page.getByText(CONVERTED_NOTE).first()).toBeVisible();
  });

  test("fund page total for the period is converted", async ({ page }) => {
    await page.goto(`/donations/funds/${GENERAL_FUND_ID}`);
    await page.locator('[data-cy="start-date"] input').fill("2024-02-01");
    await page.locator('[data-cy="end-date"] input').fill("2024-02-29");
    await page.locator("button").filter({ hasText: /^Filter$/ }).click();
    await expect(page.getByTestId("fund-total-amount")).toHaveText(expectedTotal, { timeout: 15000 });
    await expect(page.getByText(CONVERTED_NOTE)).toBeVisible();
  });

  test("Giving Dashboard KPI cards report Total Giving in the church currency", async ({ page }) => {
    const startDate = page.locator('[name="startDate"]');
    await expect(startDate).toBeVisible({ timeout: 15000 });
    await startDate.fill("2024-02-01");
    await page.locator('[name="endDate"]').fill("2024-02-29");
    await page.locator("button").getByText("Run Report").click();

    await expect(page.getByTestId("kpi-total-giving")).toHaveText(expectedTotal, { timeout: 20000 });
    await expect(page.getByText(CONVERTED_NOTE)).toBeVisible();
  });
});

// Issue #1141: counters print a batch to check it against the cash and checks.
// Seed batch BAT00000001 (March 2, 2025) has 7 gifts split across six funds.
test.describe("Donation batch print", () => {
  test.beforeEach(async ({ page }) => {
    // react-to-print copies the report into a hidden iframe, calls print() there, then removes it.
    // Capture the iframe's text as it is removed so the spec sees exactly what was sent to the printer.
    await page.addInitScript(() => {
      (window as any).__printedText = null;
      const removeChild = Node.prototype.removeChild;
      Node.prototype.removeChild = function <T extends Node>(this: Node, child: T): T {
        const el = child as unknown as HTMLIFrameElement;
        if (el?.id === "printWindow") (window as any).__printedText = el.contentDocument?.body?.textContent || "";
        return removeChild.call(this, child) as T;
      };
    });
  });

  test("Print sends the batch's gifts, fund subtotals and total to the printer", async ({ page }) => {
    await page.goto("/donations/batches/BAT00000001");
    await expect(page.locator('[data-testid^="donation-row-"]')).toHaveCount(7, { timeout: 15000 });

    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__printedText), { timeout: 15000 }).not.toBeNull();
    const printed: string = await page.evaluate(() => (window as any).__printedText);

    expect(printed).toContain("March 2, 2025 Batch");
    expect(printed).toContain("John Smith");
    expect(printed).toContain("Miguel Hernandez");
    expect(printed).toContain("Fund Subtotals");
    expect(printed).toMatch(/General Fund\s*\$\s*1,540\.00/);
    expect(printed).toMatch(/Building Fund\s*\$\s*100\.00/);
    expect(printed).toMatch(/Youth Ministry\s*\$\s*90\.00/);
    expect(printed).toMatch(/Benevolence Fund\s*\$\s*80\.00/);
    expect(printed).toMatch(/Batch Total\s*\$\s*1,900\.00/);
  });

  // Issue #1203: the printout says which church the batch belongs to.
  test("the printed batch carries the church name", async ({ page }) => {
    await page.goto("/donations/batches/BAT00000001");
    await expect(page.locator('[data-testid^="donation-row-"]')).toHaveCount(7, { timeout: 15000 });

    await page.getByRole("button", { name: "Print", exact: true }).click();
    await expect.poll(() => page.evaluate(() => (window as any).__printedText), { timeout: 15000 }).not.toBeNull();
    const printed: string = await page.evaluate(() => (window as any).__printedText);
    expect(printed).toContain("Grace Community Church");
  });

  // Issue #1203: print every batch in a date range at once, one batch per page.
  test("batches list Print opens a print-all page for a date range", async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches");
    await page.getByTestId("print-batches-button").click();
    await expect(page).toHaveURL(/\/donations\/batches\/print-all/);

    // The five March 2025 seed batches each hold seven gifts.
    // Let the default range (last 30 days) finish loading before changing it.
    await expect(page.getByTestId("batch-print-document").or(page.getByTestId("print-batches-empty")).first()).toBeVisible({ timeout: 15000 });
    // End first: the range is empty until the start date lands, so only the March batches are fetched.
    await page.getByTestId("print-batches-end").locator("input").fill("2025-03-31");
    await page.getByTestId("print-batches-start").locator("input").fill("2025-03-01");
    const documents = page.getByTestId("batch-print-document");
    await expect(documents).toHaveCount(5, { timeout: 15000 });
    await expect(documents.first()).toContainText("Grace Community Church");
    await expect(documents.first()).toContainText("March 2, 2025 Batch");
    await expect(documents.last()).toContainText("March 30, 2025 Batch");
    await expect(documents.first()).toContainText(/Batch Total\s*\$\s*1,900\.00/);
    await expect(page.getByText("April 6, 2025 Batch")).toHaveCount(0);
  });

  // Issue #1385: with All selected, Print covers every batch on screen, not just the last 30 days.
  test("batches Print with All selected includes the older batches", async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches");
    await page.getByTestId("print-batches-button").click();
    await expect(page).toHaveURL(/\/donations\/batches\/print-all/);
    const params = new URL(page.url()).searchParams;
    const start = params.get("start") || "";
    const end = params.get("end") || "";
    expect(start).not.toBe("");
    expect(end).not.toBe("");
    expect(start <= "2025-03-02").toBe(true);
    expect(end >= "2025-03-02").toBe(true);
    await expect(page.getByTestId("batch-print-document").filter({ hasText: "March 2, 2025 Batch" })).toHaveCount(1, { timeout: 15000 });
  });

  // Issue #1385: a selected year prints that calendar year only.
  test("batches Print with a year selected prints that calendar year", async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches");
    await page.getByTestId("year-pill-2025").click();
    await page.getByTestId("print-batches-button").click();
    await expect(page).toHaveURL(/start=2025-01-01&end=2025-12-31/);
    await expect(page.getByTestId("batch-print-document").filter({ hasText: "March 2, 2025 Batch" })).toHaveCount(1, { timeout: 15000 });

    await page.goto("/donations/batches");
    await page.getByTestId("year-pill-2026").click();
    await page.getByTestId("print-batches-button").click();
    await expect(page).toHaveURL(/start=2026-01-01&end=2026-12-31/);
    await expect(page.getByTestId("batch-print-document").or(page.getByTestId("print-batches-empty")).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("March 2, 2025 Batch")).toHaveCount(0);
  });

  // Issue #1385: the printout carries the church letterhead.
  test("batch printout shows the church logo above the church name", async ({ page }) => {
    await mockChurchLogo(page);
    await page.addInitScript(() => { window.print = () => {}; });
    await page.goto("/donations/batches/print-all?start=2025-03-01&end=2025-03-31");
    const doc = page.getByTestId("batch-print-document").first();
    await expect(doc).toBeVisible({ timeout: 15000 });
    await expect(doc.getByTestId("print-church-logo")).toBeVisible();
    await expect(doc.getByTestId("batch-print-church")).toHaveText("Grace Community Church");
  });
});

// ChurchAppsSupport#1252: labeling donors is one names-and-photos call, not a full profile fetch.
test("fund page loads every donor name in one call", async ({ page }) => {
  await page.goto("/donations/funds/FUN00000001");
  await page.locator('[data-cy="start-date"] input').fill("2025-03-01");
  await page.locator('[data-cy="end-date"] input').fill("2025-03-31");
  const namesCall = page.waitForRequest((req) => req.method() === "POST" && req.url().includes("/people/names"), { timeout: 15000 });
  await page.locator("button").filter({ hasText: /^Filter$/ }).click();
  const req = await namesCall;
  const body = req.postDataJSON() as { peopleIds?: string[] };
  expect(body.peopleIds?.length).toBeGreaterThan(1);
  await expect(page.getByRole("link", { name: "John Smith" }).first()).toBeVisible();
});

const printLuminanceOf = async (el: Locator) => {
  const color = await el.evaluate((node) => getComputedStyle(node).color);
  const [r, g, b] = (color.match(/\d+/g) || []).map(Number);
  return { color, luminance: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
};

// Issue 1266: in dark mode the batch printout inherits the dark theme's light text,
// and the browser drops the dark background on paper, so the page prints near-white.
plainTest.describe("Print colors in dark mode", () => {
  plainTest.describe.configure({ retries: 0 });

  plainTest("prints batch text in a dark color", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("b1admin-theme-mode", "dark"));
    await login(page);
    await page.emulateMedia({ media: "print" });
    await page.goto("/donations/batches/print-all?start=2000-01-01&end=2100-01-01");

    const total = page.locator('[data-testid="batch-print-document"]').first().getByText("Batch Total", { exact: true });
    await expect(total).toBeVisible({ timeout: 15000 });

    const { color, luminance } = await printLuminanceOf(total);
    expect(luminance, "text color " + color).toBeLessThan(0.4);
  });
});

// ChurchAppsSupport#1279, #1703: Edit Donations closes a counted batch; the seeded Donation Counter
// (counter@b1.church, Donald Clark: Enter Donations only) opens and works in open batches and never sees closed ones.
const LOCK_BATCH_NAME = "Zebedee Counting Batch";
const COUNTER_EMAIL = "counter@b1.church";

async function apiAuthAs(ctx: APIRequestContext, email: string) {
  const res = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email, password: "password" } });
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  return { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
}

async function signInAs(page: Page, email: string) {
  await page.goto("/");
  await page.locator('input[type="email"]').fill(email);
  await page.fill('input[type="password"]', "password");
  await page.click('button[type="submit"]');
  const churchDialog = page.locator('[role="dialog"]').filter({ hasText: "Select a Church" });
  await Promise.race([
    churchDialog.waitFor({ state: "visible", timeout: 15000 }).catch(() => {}),
    page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 }).catch(() => {})
  ]);
  if (await churchDialog.isVisible().catch(() => false)) {
    await page.locator('[role="dialog"] h3:has-text("Grace Community Church")').first().click();
  }
  await page.getByTestId("command-palette-open").waitFor({ state: "visible", timeout: 30000 });
}

test.describe.serial("Batch close and reopen", () => {
  test.describe.configure({ retries: 0 });
  let batchId: string;
  let donationId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: LOCK_BATCH_NAME, batchDate: "2025-11-09" }] });
    batchId = (await batchRes.json())[0].id;
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, { ...auth, data: [{ batchId, personId: "PER00000080", donationDate: "2025-11-09", amount: 50, method: "Check", status: "complete" }] });
    donationId = (await donationRes.json())[0].id;
    await ctx.post(`${API_BASE}/giving/funddonations`, { ...auth, data: [{ donationId, fundId: "FUN00000001", amount: 50 }] });
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  const counterPage = async (browser: Browser) => {
    const context = await browser.newContext({ storageState: undefined });
    const page = await context.newPage();
    await signInAs(page, COUNTER_EMAIL);
    return page;
  };

  test("Edit Donations closes a batch and the batch list shows it Closed", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.locator("#page-header-title")).toHaveText(LOCK_BATCH_NAME, { timeout: 15000 });
    await expect(page.getByTestId("batch-status")).toHaveText("Open");

    await page.getByTestId("close-batch-button").click();
    await expect(page.getByTestId("batch-status")).toHaveText("Closed", { timeout: 10000 });
    await expect(page.getByTestId("batch-closed-notice")).toBeVisible();
    await expect(page.getByTestId("reopen-batch-button")).toBeVisible();
    // Edit Donations can still correct a closed batch.
    await expect(page.getByTestId("donation-row-" + donationId).getByRole("button", { name: "Edit" })).toBeVisible();

    await page.goto("/donations/batches");
    await page.getByTestId("batch-status-pill-closed").click({ timeout: 15000 });
    const row = page.locator("tr").filter({ has: page.getByRole("link", { name: LOCK_BATCH_NAME }) });
    await expect(row.getByTestId("batch-row-status")).toHaveText("Closed", { timeout: 15000 });
  });

  test("Enter Donations does not see or change a closed batch", async ({ browser }) => {
    const page = await counterPage(browser);
    await page.goto("/donations/batches");
    await expect(page.getByTestId("add-batch-button")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(LOCK_BATCH_NAME)).toHaveCount(0);
    await expect(page.getByTestId("batch-status-pills")).toHaveCount(0);
    await expect(page.getByTestId("print-batches-button")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Export/ })).toHaveCount(0);

    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.getByTestId("permission-denied")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("donation-row-" + donationId)).toHaveCount(0);
    await expect(page.getByTestId("batch-add-donation-button")).toHaveCount(0);
    await expect(page.getByTestId("reopen-batch-button")).toHaveCount(0);

    const ctx = await request.newContext();
    const auth = await apiAuthAs(ctx, COUNTER_EMAIL);
    const res = await ctx.post(`${API_BASE}/giving/donations`, { ...auth, data: [{ id: donationId, batchId, donationDate: "2025-11-09", amount: 5, method: "Check" }] });
    expect(res.status()).toBe(403);
    expect((await ctx.get(`${API_BASE}/giving/donations?batchId=${batchId}`, auth)).status()).toBe(401);
    expect((await ctx.get(`${API_BASE}/giving/donationbatches/${batchId}`, auth)).status()).toBe(404);
    await ctx.dispose();
    await page.context().close();
  });

  test("Edit Donations reopens the batch", async ({ page }) => {
    await page.goto(`/donations/batches/${batchId}`);
    await expect(page.getByTestId("batch-status")).toHaveText("Closed", { timeout: 15000 });
    await page.getByTestId("reopen-batch-button").click();
    await expect(page.getByTestId("batch-status")).toHaveText("Open", { timeout: 10000 });
    await expect(page.getByTestId("batch-closed-notice")).toHaveCount(0);
    await expect(page.getByTestId("close-batch-button")).toBeVisible();
  });

  test("Enter Donations opens an open batch, adds and fixes donations, but cannot close it", async ({ browser }) => {
    const page = await counterPage(browser);
    await page.goto("/donations/batches");
    await page.getByRole("link", { name: LOCK_BATCH_NAME }).click({ timeout: 15000 });
    await expect(page.locator("#page-header-title")).toHaveText(LOCK_BATCH_NAME, { timeout: 15000 });
    await expect(page.getByTestId("batch-add-donation-button")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("donation-row-" + donationId).getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(page.getByTestId("close-batch-button")).toHaveCount(0);

    // The edit form loads the gift and its fund split.
    await page.getByTestId("donation-row-" + donationId).getByRole("button", { name: "Edit" }).click();
    await expect(page.locator('input[name="amount"]').first()).toHaveValue("50", { timeout: 15000 });
    await page.getByRole("button", { name: "Cancel" }).click();

    await page.locator("button").getByText("Anonymous").click();
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("12.00");
    const saved = page.waitForResponse((r) => /\/giving\/donations$/.test(r.url()) && r.request().method() === "POST", { timeout: 15000 });
    await page.locator('[data-testid="add-donation-submit"]').click();
    expect((await saved).status()).toBe(200);
    await expect(page.locator('[data-testid^="donation-row-"]')).toHaveCount(2, { timeout: 10000 });
    await page.context().close();
  });
});

// Import Missing Gifts follows the church's gateway: Grace (CHU00000001) uses Stripe, so the tools above stay;
// here /gateways answers with a Paystack gateway, which cannot list its past transactions.
test.describe("Donations — Import Missing Gifts hidden for gateways that cannot import", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/giving\/gateways$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ json: [{ id: "GAT00000002", provider: "Paystack", publicKey: "pk_test", currency: "GHS" }] });
    });
    await page.goto("/donations/batches");
    await expect(page.locator("button").getByText(/Add/).first()).toBeVisible({ timeout: 15000 });
  });

  test("Batches page hides the Import missing gifts button", async ({ page }) => {
    await expect(page.getByTestId("print-batches-button")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("a").filter({ hasText: /Import missing/i })).toHaveCount(0);
  });

  test("Donations secondary nav hides Import Missing Gifts but keeps the other items", async ({ page }) => {
    const nav = await siblingNav(page);
    await expect(nav.getByText("Batches").first()).toBeVisible({ timeout: 10000 });
    await expect(nav.getByText("Giving Statements").first()).toBeVisible();
    await expect(nav.getByText("Import Missing Gifts")).toHaveCount(0);
  });
});

// ChurchAppsSupport#1764: a Kingdom Funding church can pull in gifts the gateway took but B1 never recorded.
// /gateways answers with a Kingdom Funding gateway in the page only; the demo gateway is not changed.
test.describe("Donations — Import Missing Gifts for Kingdom Funding", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(/\/giving\/gateways$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ json: [{ id: "GAT00000003", provider: "kingdomfunding", publicKey: "tok_test", currency: "USD" }] });
    });
    await page.goto("/donations/batches");
    await expect(page.locator("button").getByText(/Add/).first()).toBeVisible({ timeout: 15000 });
  });

  test("Batches page links to Import missing gifts", async ({ page }) => {
    await expect(page.locator("a").filter({ hasText: /^Import missing gifts$/i })).toBeVisible({ timeout: 10000 });
  });

  test("secondary nav opens the Import Missing Gifts page", async ({ page }) => {
    await (await siblingNav(page)).getByText("Import Missing Gifts").first().click();
    await page.waitForURL(/\/donations\/stripe-import/, { timeout: 10000 });
    await expect(page.locator("#page-header-title")).toHaveText("Import Missing Gifts", { timeout: 10000 });
    await expect(page.getByText(/Stripe/)).toHaveCount(0);
  });
});

// ChurchAppsSupport#1450: both manual entry forms show the church currency beside Amount and stamp it on the gift.
// The gateway's currency is swapped to PHP in the page to stand in for a Philippine church; the demo gateway is not changed.
const CURRENCY_BATCH_NAME = "Zacchaeus Peso Batch";

test.describe("Manual entry records the church currency", () => {
  test.describe.configure({ retries: 0 });
  let batchId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...(await apiAuth(ctx)), data: [{ name: CURRENCY_BATCH_NAME, batchDate: "2025-11-10" }] });
    batchId = (await batchRes.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    if (!batchId) return;
    const ctx = await request.newContext();
    await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, await apiAuth(ctx));
    await ctx.dispose();
  });

  const openPesoBatch = async (page: Page) => {
    await page.route(/\/giving\/gateways$/, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const res = await route.fetch();
      const rows = await res.json();
      await route.fulfill({ response: res, json: Array.isArray(rows) ? rows.map((g: any) => ({ ...g, currency: "php" })) : rows });
    });
    await page.goto(`/donations/batches/${batchId}`);
    await page.getByTestId("bulk-donation-anonymous").click();
  };
  const postedDonation = (page: Page) => page.waitForRequest((r) => /\/giving\/donations$/.test(r.url()) && r.method() === "POST");

  test("quick Add Donation shows PHP beside Amount and saves the gift in PHP", async ({ page }) => {
    await openPesoBatch(page);
    await expect(page.getByTestId("bulk-donation-currency")).toHaveText("PHP", { timeout: 10000 });
    await page.locator('[data-testid="bulk-donation-amount"] input').fill("500");
    const donationReq = postedDonation(page);
    await page.getByTestId("add-donation-submit").click();
    const posted = (await donationReq).postDataJSON()[0];
    expect(posted.currency).toBe("php");
    expect(posted.fundDonations[0].currency).toBe("php");
  });

  test("full donation editor saves a new gift in the church currency", async ({ page }) => {
    await openPesoBatch(page);
    await page.getByTestId("bulk-donation-full-editor").click();
    const box = page.locator("#donationBox");
    await box.locator('input[name="amount"]').fill("250");
    const donationReq = postedDonation(page);
    await box.locator("button").getByText("Save").click();
    const posted = (await donationReq).postDataJSON()[0];
    expect(posted.currency).toBe("php");
    expect(posted.fundDonations[0].currency).toBe("php");
  });
});

// "Recent people" under the Person search box lists the people the admin just picked first.
test.describe("Bulk donation entry — recent people", () => {
  test.describe.configure({ retries: 0 });
  const DEMO_BATCH = "/donations/batches/BAT00000001";
  const JENNIFER_WILLIAMS = "PER00000011";

  test("a person just picked is listed first under Recent people", async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    const page = await context.newPage();
    try {
      await login(page);
      await page.goto(DEMO_BATCH);
      const search = page.getByTestId("person-search-input").locator("input");
      await expect(search).toBeVisible({ timeout: 15000 });
      await search.fill("Jennifer Williams");
      await page.getByTestId(`add-person-button-${JENNIFER_WILLIAMS}`).click();

      await page.getByTestId("bulk-donation-change-person").click();
      await expect(page.getByText("Recent people")).toBeVisible({ timeout: 15000 });
      const firstRow = page.locator("#householdMemberAddTable tr").first();
      await expect(firstRow).toContainText("Jennifer Williams", { timeout: 15000 });
    } finally {
      await context.close();
    }
  });
});

// Deleting a batch from its own page (Edit Batch → Delete) returns to the Batches list instead of a dead page.
test.describe("Batch delete from the batch page", () => {
  test.describe.configure({ retries: 0 });

  test("Edit Batch → Delete goes back to the Batches list", async ({ page }) => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const name = "Zebedee Doomed Batch " + Date.now();
    const batchId = (await (await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name, batchDate: "2025-09-14" }] })).json())[0].id;
    try {
      await page.goto("/donations/batches/" + batchId);
      await page.getByTestId("edit-batch-button").click();
      const deleted = page.waitForResponse((r) => r.url().includes("/giving/donationbatches/" + batchId) && r.request().method() === "DELETE");
      await page.locator("#batchBox").getByRole("button", { name: "Delete" }).click();
      await confirmDelete(page);
      await deleted;
      await expect(page).toHaveURL(/\/donations\/batches$/);
      await expect(page.getByTestId("add-batch-button")).toBeVisible();
      await expect(page.locator("a").getByText(name)).toHaveCount(0);
    } finally {
      await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth).catch(() => {});
      await ctx.dispose();
    }
  });
});

// An empty or zero amount is refused with a message instead of silently doing nothing (quick entry)
// or saving a $0 gift with no fund (full editor). The full editor starts a new gift on the batch date.
test.describe("Donation entry validation", () => {
  test.describe.configure({ retries: 0 });
  const BATCH_DATE = "2025-08-17";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let batchId: string;

  test.beforeAll(async () => {
    ctx = await request.newContext();
    auth = await apiAuth(ctx);
    batchId = (await (await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: "Zebedee Validation Batch", batchDate: BATCH_DATE }] })).json())[0].id;
  });

  test.afterAll(async () => {
    if (batchId) await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  const donationPosts = (page: Page) => {
    const posts: string[] = [];
    page.on("request", (r) => { if (/\/giving\/donations$/.test(r.url()) && r.method() === "POST") posts.push(r.url()); });
    return posts;
  };

  test("quick entry explains an empty amount instead of ignoring the click", async ({ page }) => {
    const posts = donationPosts(page);
    await page.goto("/donations/batches/" + batchId);
    await page.getByTestId("bulk-donation-anonymous").click();
    await page.getByTestId("add-donation-submit").click();
    await expect(page.getByText("Enter an amount greater than zero")).toBeVisible();
    await page.getByTestId("bulk-donation-amount").locator("input").fill("0");
    await page.getByTestId("bulk-donation-amount").locator("input").press("Enter");
    await expect(page.getByText("Enter an amount greater than zero")).toBeVisible();
    expect(posts).toHaveLength(0);
  });

  test("full donation editor starts on the batch date and refuses a gift with no amount", async ({ page }) => {
    const posts = donationPosts(page);
    await page.goto("/donations/batches/" + batchId);
    await page.getByTestId("bulk-donation-anonymous").click();
    await page.getByTestId("bulk-donation-full-editor").click();
    const box = page.locator("#donationBox");
    await expect(box.getByTestId("donation-date-input").locator("input")).toHaveValue(BATCH_DATE);
    await box.getByRole("button", { name: "Save" }).click();
    await expect(box.getByText("Enter an amount greater than zero")).toBeVisible();
    expect(posts).toHaveLength(0);
    const saved = await (await ctx.get(`${API_BASE}/giving/donations?batchId=${batchId}`, auth)).json();
    expect(saved).toHaveLength(0);
  });
});

// ChurchAppsSupport#1551: a gift entered into the wrong batch can be moved from the gift editor, without deleting and re-entering it.
test.describe("Donations — move a gift to another batch", () => {
  test.describe.configure({ retries: 0 });
  const FROM_BATCH_NAME = "Obadiah Wrong Batch";
  const TO_BATCH_NAME = "Obadiah Right Batch";
  const batchIds: string[] = [];
  let donationId: string;

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const batchRes = await ctx.post(`${API_BASE}/giving/donationbatches`, { ...auth, data: [{ name: FROM_BATCH_NAME, batchDate: "2025-11-02" }, { name: TO_BATCH_NAME, batchDate: "2025-11-09" }] });
    for (const b of await batchRes.json()) batchIds.push(b.id);
    const donationRes = await ctx.post(`${API_BASE}/giving/donations`, { ...auth, data: [{ batchId: batchIds[0], personId: "PER00000080", donationDate: "2025-11-02", method: "Cash", amount: 10, status: "complete", fundDonations: [{ fundId: "FUN00000001", amount: 10 }] }] });
    donationId = (await donationRes.json())[0].id;
    await ctx.dispose();
  });

  test.afterAll(async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    // Deleting a batch also deletes its gifts.
    for (const batchId of batchIds) await ctx.delete(`${API_BASE}/giving/donationbatches/${batchId}`, auth);
    await ctx.dispose();
  });

  test("a gift can be moved to another batch from the gift editor", async ({ page }) => {
    await page.goto(`/donations/batches/${batchIds[0]}`);
    await expect(page.getByTestId(`donation-row-${donationId}`)).toBeVisible({ timeout: 10000 });
    await page.locator('[data-cy="edit-link-0"]').click();

    const batchSelect = page.locator('[data-testid="donation-batch-select"] [role="combobox"]');
    await expect(batchSelect).toContainText(FROM_BATCH_NAME, { timeout: 10000 });
    await batchSelect.click();
    await page.locator('li[role="option"]').filter({ hasText: TO_BATCH_NAME }).click();
    await expect(batchSelect).toContainText(TO_BATCH_NAME);
    await page.locator("#donationBox").getByRole("button", { name: "Save" }).click();

    await expect(page.getByTestId(`donation-row-${donationId}`)).toHaveCount(0, { timeout: 10000 });

    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const moved = await (await ctx.get(`${API_BASE}/giving/donations?batchId=${batchIds[1]}`, auth)).json();
    await ctx.dispose();
    expect(moved.map((d: any) => d.id)).toContain(donationId);
  });
});
