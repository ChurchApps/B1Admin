import type { Page } from "@playwright/test";
import { servingTest as test, expect } from "./helpers/test-fixtures";
import { login } from "./helpers/auth";
import { confirmDelete } from "./helpers/fixtures";
import { navigateToServing } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";

const MINISTRY = "Worship";
const PLAN_TYPE = "Sunday Service";
const SOURCE_PLAN = "Upcoming Worship Schedule";
const PAST_PLAN = "Last Week Worship Schedule"; // seeded a week before today
const TEMPLATE_NAME = "Zephaniah Template";
const NEW_PLAN = "Zephaniah Plan";
const CAPTURED_HEADER = "Scripture and Sermon"; // a header from the source plan's order

test.describe.serial("Serving Management - Plan Templates", () => {
  // Shared data across the chain — a retry would duplicate the template/plan.
  test.describe.configure({ retries: 0 });

  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
  });

  // Click ministry tab only if present.
  async function gotoPlanList() {
    await navigateToServing(page);
    await page.goto("/serving/plans");
    await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    const minTab = page.locator('[role="tab"]').getByText(MINISTRY).first();
    if (await minTab.count() > 0) await minTab.click();
    const typeLink = page.locator("a").getByText(PLAN_TYPE, { exact: true }).first();
    await expect(typeLink).toBeVisible({ timeout: 10000 });
    await typeLink.click();
    await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
  }

  async function openOrderTab(planName: string) {
    const planLink = page.locator("a").getByText(planName, { exact: true }).first();
    await expect(planLink).toBeVisible({ timeout: 10000 });
    await planLink.click();
    await page.waitForURL(/\/serving\/plans\/[^/]+/, { timeout: 15000 });
    // The overview expands as the order items arrive, moving the link.
    const order = page.getByTestId("plan-order-link");
    await expect(order).toHaveAttribute("href", /\/order$/);
    await order.press("Enter");
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 15000 });
  }

  test("saves a plan as a template", async () => {
    await gotoPlanList();
    await openOrderTab(SOURCE_PLAN);

    const saveTemplateBtn = page.getByRole("button", { name: "Save as Template" });
    await expect(saveTemplateBtn).toBeVisible({ timeout: 15000 });
    await saveTemplateBtn.click();

    const dialog = page.getByRole("dialog");
    await dialog.getByRole("textbox").fill(TEMPLATE_NAME);
    const saved = page.waitForResponse(
      (r) => r.url().includes("/plantemplates/fromPlan/") && r.request().method() === "POST" && r.status() === 200,
      { timeout: 15000 }
    );
    await dialog.getByRole("button", { name: "Save" }).click();
    await saved;
    await expect(dialog).toBeHidden({ timeout: 10000 });
  });

  test("template appears in the manager", async () => {
    await gotoPlanList();
    await page.locator("button").getByText("Templates").first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText(TEMPLATE_NAME)).toBeVisible({ timeout: 10000 });
    await dialog.getByRole("button", { name: "Close" }).click();
  });

  test("creates a new plan from the template and copies the order of service", async () => {
    await gotoPlanList();
    await page.locator('[data-testid="add-plan-button"]').click();

    // MUI v7 Select exposes an unnamed combobox — reach it via its FormControl label.
    await page.locator(".MuiFormControl-root", { hasText: "Start from template" }).getByRole("combobox").click();
    await page.getByRole("option", { name: TEMPLATE_NAME }).click();

    await page.locator('[name="name"]').fill(NEW_PLAN);
    await page.locator('[id="serviceDate"]').fill("2031-05-04");

    const applied = page.waitForResponse(
      (r) => r.url().includes("/plantemplates/apply/") && r.request().method() === "POST" && r.status() === 200,
      { timeout: 20000 }
    );
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await applied;

    await openOrderTab(NEW_PLAN);
    await expect(page.getByText(CAPTURED_HEADER).first()).toBeVisible({ timeout: 15000 });
  });

  test("Apply offers upcoming plans and Update from plan offers past ones, whichever list tab is open", async () => {
    await gotoPlanList();
    await page.getByTestId("plans-past-pill").click();
    await expect(page.getByRole("link", { name: PAST_PLAN, exact: true })).toBeVisible({ timeout: 10000 });
    await page.locator("button").getByText("Templates").first().click();
    const manager = page.getByRole("dialog");
    const row = manager.locator("tr").filter({ hasText: TEMPLATE_NAME });

    await row.getByRole("button", { name: "Apply" }).click();
    const apply = page.getByRole("dialog").filter({ hasText: "Apply Template" });
    await expect(apply.getByText(SOURCE_PLAN, { exact: false })).toBeVisible({ timeout: 10000 });
    await expect(apply.getByText(PAST_PLAN, { exact: false })).toHaveCount(0);
    await apply.getByRole("button", { name: "Cancel" }).click();

    await row.getByRole("button", { name: "Update from plan" }).click();
    const update = page.getByRole("dialog").filter({ hasText: "Replace this template" });
    await update.getByRole("combobox").click();
    await expect(page.getByRole("option").filter({ hasText: PAST_PLAN })).toBeVisible({ timeout: 10000 });
    await page.keyboard.press("Escape");
    await update.getByRole("button", { name: "Cancel" }).click();
    await manager.getByRole("button", { name: "Close" }).click();
  });

  test("cleanup: deletes the new plan and the template", async () => {
    await gotoPlanList();
    const card = page.locator("tr").filter({ has: page.getByRole("link", { name: NEW_PLAN, exact: true }) });
    await card.getByRole("button", { name: "Edit" }).click();
    // FormCard's delete carries id="delete"; scope to it.
    await page.locator("#delete").click();
    await confirmDelete(page);
    await expect(page.getByRole("link", { name: NEW_PLAN, exact: true })).toHaveCount(0, { timeout: 10000 });

    await gotoPlanList();
    await page.locator("button").getByText("Templates").first().click();
    const dialog = page.getByRole("dialog");
    const row = dialog.locator("tr").filter({ hasText: TEMPLATE_NAME });
    page.once("dialog", (d) => d.accept());
    await row.getByRole("button", { name: "Delete" }).click();
    await expect(dialog.getByText(TEMPLATE_NAME)).toHaveCount(0, { timeout: 10000 });
  });
});
