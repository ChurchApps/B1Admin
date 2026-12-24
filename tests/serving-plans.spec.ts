import { request as pwRequest, type APIRequestContext, type Page } from "@playwright/test";
import { servingTest as test, loggedInTest, expect } from "./helpers/test-fixtures";
import { dismissSendInviteIfPresent, confirmDelete, personAddButton } from "./helpers/fixtures";
import { login } from "./helpers/auth";
import { navigateToServing, siblingNav } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";

// ZACCHAEUS/ZEBEDEE are test marker names; the file is one serial chain to avoid state conflicts.
test.describe.serial("Serving Management - Plans", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
    await navigateToServing(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
  });

  // Edit/Plan Type flows navigate off-page; re-enter /serving/plans before each test.
  test.beforeEach(async () => {
    await dismissSendInviteIfPresent(page, 500);
    if (!/\/serving\/plans/.test(page.url())) {
      await page.goto("/serving/plans");
      await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    }
  });

  test.describe("Ministry CRUD", () => {
    // Retries would create duplicate tabs and break downstream lookups.
    test.describe.configure({ retries: 0 });

    test("should add ministry", async () => {
      const addBtn = page.locator("button").getByText("Add Ministry");
      await addBtn.click();
      const minName = page.locator('[name="name"]');
      await minName.fill("Zacchaeus Ministry");
      const saveBtn = page.locator("button").getByText("Add").first();
      await saveBtn.click();
      const verifiedMin = page.locator('[role="tab"]').getByText("Zacchaeus Ministry");
      await expect(verifiedMin).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel adding ministry", async () => {
      const addBtn = page.locator("button").getByText("Add Ministry");
      await addBtn.click();
      const minName = page.locator('[name="name"]');
      await expect(minName).toHaveCount(1, { timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("cancel");
      await cancelBtn.click();
      await expect(minName).toHaveCount(0, { timeout: 10000 });
    });

    test("should edit ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zacchaeus Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const minName = page.getByTestId("group-name-input").locator("input");
      await expect(minName).toBeVisible({ timeout: 10000 });
      await minName.fill("Zebedee Ministry");
      const saveBtn = page.locator("#groupDetailsBox button").getByText("Save");
      // Wait for cache invalidation before asserting on the banner.
      const groupPost = page.waitForResponse(
        r => r.url().includes("/membership/groups") && r.request().method() === "POST",
        { timeout: 15000 }
      ).catch((): null => null);
      await saveBtn.click();
      await groupPost;
      await expect(page.locator("#page-header-title")).toHaveText("Zebedee Ministry", { timeout: 15000 });
    });

    test("should cancel editing ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const minName = page.locator('[name="name"]');
      await expect(minName).toHaveCount(1, { timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(minName).toHaveCount(0, { timeout: 10000 });
    });

    test("should add person to ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();

      const personSearch = page.locator('[name="personAddText"]');
      await expect(personSearch).toBeVisible({ timeout: 10000 });
      await personSearch.fill("Dorothy");
      const searchBtn = page.locator('[data-testid="search-button"]');
      await searchBtn.click();
      // Icon-only buttons; text "Add" would substring-match "Add a New Person".
      const addBtn = personAddButton(page, "Dorothy Jackson");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      const memberPost = page.waitForResponse(r => r.url().includes("/groupmembers") && r.request().method() === "POST", { timeout: 15000 }).catch((): null => null);
      await addBtn.click();
      await memberPost;
      const verifiedPerson = page.locator('[id="groupMemberTable"] a').getByText("Dorothy Jackson");
      await expect(verifiedPerson).toHaveCount(1, { timeout: 10000 });
    });

    test("should advanced add person to ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();

      const advBtn = page.locator("button").getByText("Advanced");
      await expect(advBtn).toBeVisible({ timeout: 10000 });
      await advBtn.click();
      const firstCheck = page.locator('div input[type="checkbox"]').first();
      await firstCheck.click();
      const condition = page.locator('div[aria-haspopup="listbox"]');
      await condition.click();
      const equalsCondition = page.locator('li[data-value="equals"]');
      await equalsCondition.click();
      const firstName = page.locator('input[type="text"]');
      // Auto-search on condition change; no Search button.
      const searched = page.waitForResponse(r => r.url().includes("/people") && r.status() === 200, { timeout: 10000 }).catch((): null => null);
      await firstName.fill("Grace");
      await searched;
      const addBtn = personAddButton(page, "Grace Jackson");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const verifiedPerson = page.locator('[id="groupMemberTable"] a').getByText("Grace Jackson");
      await expect(verifiedPerson).toHaveCount(1, { timeout: 10000 });
    });

    test("should promote person to ministry leader", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();

      const promoteBtn = page.locator('[data-testid^="promote-leader-button-"]').first();
      await expect(promoteBtn).toBeVisible({ timeout: 10000 });
      await promoteBtn.click();
      await page.reload();
      const verifiedPromoted = page.locator('[data-testid^="remove-leader-button-"]');
      await expect(verifiedPromoted).toHaveCount(1, { timeout: 10000 });
    });

    test("should remove person from ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();

      const removeBtn = page.locator('[data-testid^="remove-member-button-"]').first();
      await expect(removeBtn).toBeVisible({ timeout: 10000 });
      await removeBtn.click();
      await confirmDelete(page);
      const verifiedRemoved = page.locator('[id="groupMembersBox"] a').getByText("Dorothy Jackson");
      await expect(verifiedRemoved).toHaveCount(0, { timeout: 10000 });
    });
  });

  test.describe("Plan Types", () => {
    // Retries would create duplicate rows and break downstream assertions.
    test.describe.configure({ retries: 0 });

    test("should create plan type", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();

      const addBtn = page.locator("button").getByText("Create Plan Type");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const typeName = page.locator('[name="name"]');
      await typeName.fill("Zacchaeus Plans");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedType = page.locator("a").getByText("Zacchaeus Plans");
      await expect(verifiedType).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit plan type", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();

      const editBtn = page.locator("tr", { hasText: "Zacchaeus Plans" }).getByRole("button", { name: "Edit", exact: true });
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const typeName = page.locator('[name="name"]');
      await typeName.fill("Zebedee Plans");
      // Reminder editor inside dialog has its own "Save Reminder" button.
      const saveBtn = page.getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      const verifiedType = page.locator("a").getByText("Zebedee Plans");
      await expect(verifiedType).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel editing plan type", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();

      const editBtn = page.locator("tr", { hasText: "Zebedee Plans" }).getByRole("button", { name: "Edit", exact: true });
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const typeName = page.locator('[name="name"]');
      await expect(typeName).toHaveCount(1, { timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("cancel");
      await cancelBtn.click();
      await expect(typeName).toHaveCount(0, { timeout: 10000 });
    });

    test("should add service plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Zebedee Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const addBtn = page.locator('[data-testid="add-plan-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const planName = page.locator('[name="name"]');
      await planName.fill("Mar 10, 2030");
      const date = page.locator('[id="serviceDate"]');
      await page.getByRole("spinbutton", { name: "Month" }).click();
      await page.keyboard.type("03102030");
      await expect(date).toHaveValue("03/10/2030");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedPlan = page.locator("a").getByText("Mar 10, 2030");
      await expect(verifiedPlan).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit service plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Zebedee Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      // Icon-only Edit button; use aria-label.
      const editBtn = page.locator('button[aria-label="Edit"]').first();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const planName = page.locator('[name="name"]');
      await planName.fill("Mar 1, 2030");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedPlan = page.locator("a").getByText("Mar 1, 2030");
      await expect(verifiedPlan).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel editing service plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Zebedee Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const editBtn = page.locator('button[aria-label="Edit"]').first();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const planName = page.locator('[name="name"]');
      await expect(planName).toHaveCount(1, { timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(planName).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete service plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Zebedee Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const editBtn = page.locator('button[aria-label="Edit"]').first();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);
      const verifiedPlan = page.locator("a").getByText("Mar 1, 2030");
      await expect(verifiedPlan).toHaveCount(0, { timeout: 10000 });
    });
  });

  test.describe("Teams", () => {
    test("should add team", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();

      const addBtn = page.locator('[data-testid="add-team-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const teamName = page.locator('[name="name"]');
      await teamName.fill("Zacchaeus Team");
      const saveBtn = page.getByRole("button", { name: "Add", exact: true });
      await saveBtn.click();
      const verifiedTeam = page.locator("a").getByText("Zacchaeus Team");
      await expect(verifiedTeam).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit team", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zacchaeus Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const teamName = page.locator('[name="name"]');
      await teamName.fill("Zebedee Team");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedHeader = page.getByRole("heading", { level: 1, name: "Zebedee Team" });
      await expect(verifiedHeader).toHaveCount(1, { timeout: 10000 });
    });

    test("should add person to team", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zebedee Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);

      const personSearch = page.locator('[name="personAddText"]');
      await expect(personSearch).toBeVisible({ timeout: 10000 });
      await personSearch.fill("Dorothy");
      const searchBtn = page.locator('[data-testid="search-button"]');
      await searchBtn.click();
      const addBtn = personAddButton(page, "Dorothy Jackson");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const verifiedPerson = page.locator('[id="groupMembersBox"] a').getByText("Dorothy Jackson");
      await expect(verifiedPerson).toHaveCount(1, { timeout: 10000 });
    });

    test("should advanced add person to team", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zebedee Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);

      const advBtn = page.locator("button").getByText("Advanced");
      await expect(advBtn).toBeVisible({ timeout: 10000 });
      await advBtn.click();
      const firstCheck = page.locator('div input[type="checkbox"]').first();
      await firstCheck.click();
      const condition = page.locator('div[aria-haspopup="listbox"]');
      await condition.click();
      const equalsCondition = page.locator('li[data-value="equals"]');
      await equalsCondition.click();
      const firstName = page.locator('input[type="text"]');
      // Auto-search on condition change; no Search button.
      const searched = page.waitForResponse(r => r.url().includes("/people") && r.status() === 200, { timeout: 10000 }).catch((): null => null);
      await firstName.fill("Grace");
      await searched;
      const addBtn = personAddButton(page, "Grace Jackson");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const verifiedPerson = page.locator('[id="groupMembersBox"] a').getByText("Grace Jackson");
      await expect(verifiedPerson).toHaveCount(1, { timeout: 10000 });
    });

    test("should promote person to team leader", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zebedee Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);

      const promoteBtn = page.locator('[data-testid^="promote-leader-button-"]').first();
      await expect(promoteBtn).toBeVisible({ timeout: 10000 });
      await promoteBtn.click();
      await page.reload();
      const verifiedPromoted = page.locator('[data-testid^="remove-leader-button-"]');
      await expect(verifiedPromoted).toHaveCount(1, { timeout: 10000 });
    });

    test("should remove person from team", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zebedee Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);

      const removeBtn = page.locator('[data-testid^="remove-member-button-"]').last();
      await expect(removeBtn).toBeVisible({ timeout: 10000 });
      await removeBtn.click();
      await confirmDelete(page);
      const verifiedRemoved = page.locator('[id="groupMembersBox"] a').getByText("Grace Jackson");
      await expect(verifiedRemoved).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete team", async () => {
      page.once("dialog", async dialog => {
        expect(dialog.type()).toBe("confirm");
        expect(dialog.message()).toContain("Are you sure");
        await dialog.accept();
      });

      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const teamBtn = page.locator("a").getByText("Zebedee Team");
      await expect(teamBtn).toBeVisible({ timeout: 10000 });
      await teamBtn.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      // Group deletes ask in a styled confirm dialog and then land on /groups; until confirmed nothing is deleted.
      await page.locator("#groupDetailsBox").getByRole("button", { name: "Delete", exact: true }).click();
      await confirmDelete(page);
      await page.waitForURL(/\/groups(\?|$)/, { timeout: 15000 });
      await page.goto("/serving/plans");
      await page.locator('[role="tab"]').getByText("Zebedee Ministry").first().click();
      await expect(page.locator("a").getByText("Zebedee Team")).toHaveCount(0, { timeout: 10000 });
    });
  });

  test.describe("Cleanup", () => {
    test("should delete ministry", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Zebedee Ministry").first();
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();

      const deleteBtn = page.locator("#groupDetailsBox").getByRole("button", { name: "Delete", exact: true });
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await expect(page.getByRole("textbox", { name: "Group Name", exact: true })).toHaveValue("Zebedee Ministry");
      await deleteBtn.press("Enter");
      await confirmDelete(page);
      await page.waitForURL(/\/groups(\?|$)/, { timeout: 15000 });
      await page.goto("/serving/plans");
      await expect(page.locator('[role="tab"]').getByText("Zebedee Ministry")).toHaveCount(0, { timeout: 10000 });
    });
  });
});

// Holds matching API requests until release() is called, so the page stays in its loading state.
const holdRequests = async (page: Page, pattern: RegExp) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => { await gate; await route.continue().catch(() => {}); });
  return () => release();
};

// ChurchAppsSupport#1341: the plan page said "No items in service order" and "Plan is valid." while still loading.
loggedInTest.describe("Plan page loading states", () => {
  loggedInTest("plan subpages show loading, not empty, while their lists load", async ({ page }) => {
    let release = await holdRequests(page, /\/planItems\/plan\//);
    await page.goto("/serving/plans/PLA00000001/order");
    await expect(page.getByTestId("plan-identity").getByRole("link", { name: "Plans", exact: true })).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("service-order-loading")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("No items in service order")).toHaveCount(0);
    release();
    await expect(page.getByTestId("service-order-loading")).toHaveCount(0, { timeout: 15000 });

    release = await holdRequests(page, /\/(positions|assignments)\/plan\//);
    await page.goto("/serving/plans/PLA00000001/team");
    await expect(page.getByTestId("assignment-loading")).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("Plan is valid.")).toHaveCount(0);
    release();
    await expect(page.getByTestId("assignment-loading")).toHaveCount(0, { timeout: 15000 });
  });

  loggedInTest("a failed serving team load stops loading and shows the error", async ({ page }) => {
    await page.route(/\/positions\/plan\//, (route) => route.fulfill({ status: 500, body: "{}" }));
    await page.goto("/serving/plans/PLA00000001/team");
    await expect(page.getByTestId("plan-identity").getByRole("link", { name: "Plans", exact: true })).toBeVisible({ timeout: 15000 });

    await expect(page.getByText("Couldn't load the serving team. Refresh to try again.")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("assignment-loading")).toHaveCount(0, { timeout: 15000 });
  });
});

// The plan page is an overview; order of service and serving team are full-width subpages.
loggedInTest.describe("Plan overview and subpages", () => {
  loggedInTest("overview summarizes the plan and links to each subpage", async ({ page }) => {
    await page.goto("/serving/plans/PLA00000001");
    await expect(page.getByTestId("plan-overview")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("plan-order-summary")).toBeVisible();
    await expect(page.getByTestId("plan-team-summary")).toBeVisible();
    await expect(page.getByTestId("plan-times")).toBeVisible();
    await expect(page.getByTestId("plan-notes")).toBeVisible();
    await expect(page.getByTestId("service-order")).toHaveCount(0);

    await page.getByTestId("plan-order-link").click();
    await expect(page).toHaveURL(/\/serving\/plans\/PLA00000001\/order$/);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 15000 });

    await page.getByTestId("plan-back-link").click();
    await page.getByTestId("plan-team-link").click();
    await expect(page).toHaveURL(/\/serving\/plans\/PLA00000001\/team$/);
    await expect(page.locator(".positionsTable")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("edit-plan-button")).toHaveCount(0);
  });
});

// ChurchAppsSupport#1183: a new plan copied from the previous plan lost that plan's notes.
test.describe("Copy plan from previous plan", () => {
  test("a plan copied from the previous plan keeps its notes", async ({ page }) => {
    await page.goto("/serving/planTypes/PLT00000001");
    const addBtn = page.getByTestId("add-plan-button").first();
    await expect(addBtn).toBeVisible({ timeout: 15000 });
    await addBtn.click();
    await expect(page.getByTestId("copy-mode-select")).toBeVisible({ timeout: 10000 });

    const copyPost = page.waitForResponse(r => r.url().includes("/plans/copy/") && r.request().method() === "POST", { timeout: 15000 });
    await page.locator("button").getByText("Save").click();
    const newPlan = await (await copyPost).json();

    await page.goto("/serving/plans/" + newPlan.id);
    await expect(page.getByTestId("plan-notes-text")).toHaveText("Upcoming worship services including special seasonal service", { timeout: 15000 });
  });
});

// ChurchAppsSupport#1183: a weekly plan can be copied forward for several weeks in one step,
// and "Copy from Previous" inside an empty plan fills that plan instead of adding a duplicate.
test.describe("Copy plan forward", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  const createdPlanIds: string[] = [];

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
  });

  test.afterAll(async () => {
    for (const id of createdPlanIds) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    await ctx.dispose();
  });

  const openAddPlan = async (page: Page) => {
    await page.goto("/serving/planTypes/PLT00000001");
    const addBtn = page.getByTestId("add-plan-button").first();
    await expect(addBtn).toBeVisible({ timeout: 15000 });
    await addBtn.click();
    await expect(page.getByTestId("copy-mode-select")).toBeVisible({ timeout: 10000 });
  };

  // A date far ahead of any other spec's, so a previous plan to copy from always exists.
  const setServiceDate = async (page: Page, digits: string) => {
    await page.getByRole("spinbutton", { name: "Month" }).click();
    await page.keyboard.type(digits);
  };

  const selectOption = async (page: Page, testId: string, option: string) => {
    await page.getByTestId(testId).locator('[role="combobox"]').click();
    await page.getByRole("option", { name: option }).click();
  };

  const saveAndCollectCopies = (page: Page) => {
    const copies: any[] = [];
    page.on("response", async (r) => {
      if (r.url().includes("/plans/copy/") && r.request().method() === "POST" && r.ok()) copies.push(await r.json());
    });
    return copies;
  };

  test("repeat weekly creates one copied plan per week", async ({ page }) => {
    await page.goto("/serving/planTypes/PLT00000001");
    const addBtn = page.getByTestId("add-plan-button").first();
    await expect(addBtn).toBeVisible({ timeout: 15000 });
    await addBtn.click();
    await expect(page.getByTestId("copy-mode-select")).toBeVisible({ timeout: 10000 });
    await expect(page.locator("#signupDeadlineHours")).toBeVisible();
    await page.getByTestId("repeat-count-input").locator("input").fill("3");

    const copies = saveAndCollectCopies(page);
    await page.locator("button").getByText("Save").click();
    await expect.poll(() => copies.length, { timeout: 20000 }).toBe(3);
    createdPlanIds.push(...copies.map((c) => c.id));

    const days = copies.map((c) => new Date(c.serviceDate).getTime() / 86400000);
    expect(Math.round(days[1] - days[0])).toBe(7);
    expect(Math.round(days[2] - days[1])).toBe(7);
    expect(new Set(copies.map((c) => c.name)).size).toBe(3);
  });

  test("repeat every 2 weeks creates plans 14 days apart", async ({ page }) => {
    await openAddPlan(page);
    await page.getByTestId("repeat-interval-input").locator("input").fill("2");
    await page.getByTestId("repeat-count-input").locator("input").fill("3");

    const copies = saveAndCollectCopies(page);
    await page.locator("button").getByText("Save").click();
    await expect.poll(() => copies.length, { timeout: 20000 }).toBe(3);
    createdPlanIds.push(...copies.map((c) => c.id));

    const days = copies.map((c) => new Date(c.serviceDate).getTime() / 86400000);
    expect(Math.round(days[1] - days[0])).toBe(14);
    expect(Math.round(days[2] - days[1])).toBe(14);
  });

  test("repeat monthly on the nth weekday keeps the weekday and lists the dates before saving", async ({ page }) => {
    await openAddPlan(page);
    await setServiceDate(page, "11122033");
    await selectOption(page, "repeat-frequency-select", "Month");
    await selectOption(page, "repeat-month-mode-select", "Monthly on the second Saturday");
    await page.getByTestId("repeat-count-input").locator("input").fill("6");
    await expect(page.getByText("Nov 12, Dec 10, Jan 14, Feb 11, Mar 11, Apr 8")).toBeVisible();

    const copies = saveAndCollectCopies(page);
    await page.locator("button").getByText("Save").click();
    await expect.poll(() => copies.length, { timeout: 30000 }).toBe(6);
    createdPlanIds.push(...copies.map((c) => c.id));

    const dates = copies.map((c) => new Date(c.serviceDate));
    expect(dates.map((d) => d.getDay())).toEqual([6, 6, 6, 6, 6, 6]);
    expect(dates.map((d) => Math.floor((d.getDate() - 1) / 7))).toEqual([1, 1, 1, 1, 1, 1]);
    expect(dates.map((d) => d.getMonth())).toEqual([10, 11, 0, 1, 2, 3]);
  });

  test("copy from previous inside an empty plan fills that plan", async ({ page }) => {
    // Own source and target plans, later than any other spec's, so "previous" is always our source.
    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [
        { name: "Copy Source", serviceDate: "2032-01-04", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true },
        { name: "Copy Into Existing", serviceDate: "2032-01-11", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }
      ]
    });
    expect(planRes.ok()).toBeTruthy();
    const [sourceId, planId] = (await planRes.json()).map((p: any) => p.id);
    createdPlanIds.push(sourceId, planId);
    const posRes = await ctx.post(`${API}/doing/positions`, { ...auth, data: [{ planId: sourceId, categoryName: "Band", name: "Copy Source Vocals", count: 1 }] });
    expect(posRes.ok()).toBeTruthy();

    await page.goto(`/serving/plans/${planId}/team`);
    await page.getByRole("button", { name: "Copy from Previous" }).click({ timeout: 20000 });
    const copyPost = page.waitForResponse(r => r.url().includes("/plans/copy/") && r.request().method() === "POST", { timeout: 15000 });
    await page.getByRole("menuitem", { name: "Positions Only" }).click();
    const copied = await (await copyPost).json();
    if (copied?.id && copied.id !== planId) createdPlanIds.push(copied.id);

    expect(copied.id).toBe(planId);
    const positions = await (await ctx.get(`${API}/doing/positions/plan/${planId}`, auth)).json();
    expect(positions.map((p: any) => p.name)).toEqual(["Copy Source Vocals"]);
  });
});

test.describe("Plans page navigation", () => {
  test("Add Ministry button is visible on the Serving Plans page", async ({ page }) => {
    await page.goto("/serving/plans");
    await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    await expect(page.locator("button").getByText("Add Ministry").first()).toBeVisible({ timeout: 15000 });
  });

  test("Plans subnavigation reveals secondary entries (Songs, My Work)", async ({ page }) => {
    await expect((await siblingNav(page)).getByText("Songs").first()).toBeVisible({ timeout: 15000 });
    await expect((await siblingNav(page)).getByText("My Work").first()).toBeVisible({ timeout: 15000 });
  });

  test("My Work secondary item navigates to /serving/tasks", async ({ page }) => {
    await (await siblingNav(page)).getByText("My Work").first().click();
    await page.waitForURL(/\/serving\/tasks/, { timeout: 10000 });
    await expect(page).toHaveURL(/\/serving\/tasks/);
  });

  test("/serving redirects a user with plan access to /serving/plans", async ({ page }) => {
    await page.goto("/serving");
    await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    await expect(page).toHaveURL(/\/serving\/plans/);
  });
});

// ChurchAppsSupport#1084: a slow or failing /songs/search left the Service Order song
// picker spinning forever, recoverable only by closing and reopening the dialog.
test.describe("Service Order song search error handling", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    jwt = uc.jwt as string;
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Song Search Failure Repro", serviceDate: "2030-06-01", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const headerRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort: 1, itemType: "header", label: "Song Search Section" }] });
    expect(headerRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("a failed song search clears the spinner and reports the failure", async ({ page }) => {
    const failure = { status: 500, contentType: "application/json", body: JSON.stringify({ errors: ["Search timed out"] }) };
    await page.route("**/songs/search**", (route) => route.fulfill(failure));
    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("Song Search Section")).toBeVisible({ timeout: 20000 });

    await page.getByRole("button", { name: "Add Item" }).first().click();
    await page.getByRole("menuitem").filter({ hasText: "Song" }).click();

    const dialog = page.getByRole("dialog");
    await dialog.getByTestId("song-search-input").locator("input").fill("Issue1084");
    await dialog.getByTestId("song-search-button").click();

    // The spinner has to stop; leaving it up is the reported "stuck" state.
    await expect(dialog.locator(".MuiCircularProgress-root")).toHaveCount(0, { timeout: 15000 });
    await expect(dialog.getByTestId("song-search-error")).toBeVisible({ timeout: 15000 });

    // And the search box stays usable so a retry does not need the dialog reopened.
    await expect(dialog.getByTestId("song-search-button")).toBeEnabled();
  });
});

// Issue #1082: label keys built from a prefix plus a variable were never harvested by
// /locale-sync, so Locale.label() returned the key itself. The Edit Plan Type dialog
// rendered its reminders accordion header as "plans.planTypeReminders.title".
test.describe("Edit Plan Type locale", () => {
  test("the reminders section of the Edit Plan Type dialog is localized", async ({ page }) => {
    await page.goto("/serving/plans");
    await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });

    const row = page.locator("tr", { hasText: "Sunday Service" }).first();
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.locator('button[aria-label="Edit"]').click();

    const dialog = page.locator('[role="dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await expect(dialog.getByText("Plan Type Details")).toBeVisible({ timeout: 10000 });

    await expect(dialog).not.toContainText("plans.planTypeReminders.");
    await expect(dialog.getByText("Reminders", { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("deleting a plan type asks a real question, not \"Confirm Delete\"", async ({ page }) => {
    await page.goto("/serving/plans");
    const row = page.locator("tr", { hasText: "Sunday Service" }).first();
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.locator('button[aria-label="Edit"]').click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
    const confirm = page.getByRole("dialog").filter({ hasText: "Are you sure you want to delete this plan type?" });
    await expect(confirm).toBeVisible({ timeout: 10000 });
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByRole("dialog").filter({ hasText: "Plan Type Details" })).toBeVisible();
  });
});

// The schedule matrix used to be reachable only from the Plan Type header button;
// the plan-type row on the Plans list now links to it too.
test.describe("Plan type row links to the schedule matrix overview", () => {
  const WORSHIP_MINISTRY_ID = "GRP0000000a";
  // Unique per run: a retry re-executes beforeAll in a fresh worker, and a fixed name would duplicate rows.
  const PLAN_TYPE_NAME = "Overview Row Link Spec " + Date.now().toString().slice(-6);
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let planTypeId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post((process.env.API_BASE || "http://localhost:8084") + "/membership/users/login", { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const typeRes = await ctx.post((process.env.API_BASE || "http://localhost:8084") + "/doing/planTypes", { ...auth, data: [{ ministryId: WORSHIP_MINISTRY_ID, name: PLAN_TYPE_NAME }] });
    expect(typeRes.ok()).toBeTruthy();
    planTypeId = (await typeRes.json())[0].id;
  });

  test.afterAll(async () => {
    if (planTypeId) await ctx.delete(`${process.env.API_BASE || "http://localhost:8084"}/doing/planTypes/${planTypeId}`, auth);
    await ctx.dispose();
  });

  test("Overview icon on the plan-type row opens the schedule matrix for that plan type", async ({ page }) => {
    await page.goto("/serving/plans");
    await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    const worshipTab = page.locator('[role="tab"]').getByText("Worship").first();
    if (await worshipTab.count() > 0) await worshipTab.click();
    const row = page.locator("tr", { hasText: PLAN_TYPE_NAME });
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.getByRole("link", { name: "Overview", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/serving/overview\\?planTypeId=${planTypeId}&ministryId=${WORSHIP_MINISTRY_ID}`), { timeout: 10000 });
  });
});

// ChurchAppsSupport#1049: the plan service-date and service-time pickers always started the
// week on Sunday, ignoring the church's First Day of Week setting.
test.describe.serial("Plan pickers honor First Day of Week", () => {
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

  const setFirstDayOfWeek = async (day: "Sunday" | "Monday") => {
    await page.goto("/settings");
    await expect(page.locator('[data-testid="settings-section-church-info"]')).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="small-button-edit"]').first().dispatchEvent("click");
    const select = page.locator("#firstDayOfWeek");
    await expect(select).toBeVisible({ timeout: 10000 });
    await select.click();
    await page.getByRole("option", { name: day, exact: true }).click();
    const churchPost = page.waitForResponse(
      r => r.url().includes("/churches") && r.request().method() === "POST",
      { timeout: 15000 }
    ).catch((): null => null);
    await page.locator("button").getByText("Save").first().click();
    await churchPost;
    // ChurchInfoSection only leaves edit mode when the save came back clean.
    await expect(select).toHaveCount(0, { timeout: 10000 });
  };

  // Full page loads only: useFirstDayOfWeek re-reads the church record on boot. The picker remounts when that
  // arrives, which would close a calendar opened before it.
  const churchRecord = () => page.waitForResponse((r) => r.url().includes("/churches/") && r.url().includes("include=permissions"), { timeout: 30000 });
  const openTimePicker = async () => {
    const church = churchRecord();
    await page.goto("/serving/plans/PLA00000001");
    const addTime = page.locator('[data-testid="add-time-button"]');
    await expect(addTime).toBeVisible({ timeout: 15000 });
    await addTime.click();
    await expect(page.locator("input#startTime")).toBeVisible({ timeout: 10000 });
    await church;
    await page.locator(".MuiFormControl-root:has(input#startTime) button").first().click();
  };

  const openServiceDatePicker = async () => {
    const church = churchRecord();
    await page.goto("/serving/planTypes/PLT00000001");
    const addPlan = page.locator('[data-testid="add-plan-button"]').first();
    await expect(addPlan).toBeVisible({ timeout: 15000 });
    await addPlan.click();
    await expect(page.locator("input#serviceDate")).toBeVisible({ timeout: 10000 });
    await church;
    await page.locator(".MuiFormControl-root:has(input#serviceDate) button").first().click();
  };

  const expectFirstWeekDayLabel = async (expected: RegExp) => {
    const firstHeader = page.locator(".MuiDayCalendar-weekDayLabel").first();
    await expect(firstHeader).toBeVisible({ timeout: 10000 });
    await expect(firstHeader).toHaveAttribute("aria-label", expected);
    await page.keyboard.press("Escape");
  };

  test("service-time and service-date calendars start on the configured day", async () => {
    try {
      await setFirstDayOfWeek("Monday");

      await openTimePicker();
      await expectFirstWeekDayLabel(/Monday/i);
      await page.locator("button").getByText("Cancel").first().click();

      await openServiceDatePicker();
      await expectFirstWeekDayLabel(/Monday/i);
    } finally {
      await setFirstDayOfWeek("Sunday");
    }

    await openServiceDatePicker();
    await expectFirstWeekDayLabel(/Sunday/i);
  });
});

// ChurchAppsSupport#1060: operators had to delete nested Service Order items one at a time, or wipe a
// whole section via its cascade delete. A section can now enter select mode, tick items (or all of
// them) and delete just those. The plan is seeded through DoingApi and removed afterwards.
test.describe.serial("Service Order bulk delete inside a section", () => {
  test.describe.configure({ retries: 0 });

  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    jwt = uc.jwt as string;
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Bulk Delete Repro Plan", serviceDate: "2030-06-02", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const headerRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort: 1, itemType: "header", label: "Bulk Delete Section" }] });
    expect(headerRes.ok()).toBeTruthy();
    const headerId = (await headerRes.json())[0].id;

    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        { planId, parentId: headerId, sort: 1, itemType: "item", label: "Bulk Item One", seconds: 60 },
        { planId, parentId: headerId, sort: 2, itemType: "item", label: "Bulk Item Two", seconds: 60 },
        { planId, parentId: headerId, sort: 3, itemType: "item", label: "Bulk Item Three", seconds: 60 }
      ]
    });
    expect(itemsRes.ok()).toBeTruthy();

    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
  });

  test.afterAll(async () => {
    await page?.context().close();
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  const sectionHeader = () => page.locator(".planItemHeader").filter({ hasText: "Bulk Delete Section" });
  const itemRow = (label: string) => page.locator(".planItem").filter({ hasText: label });
  const confirmBulkDelete = async () => {
    const dialog = page.locator('[data-testid="confirm-delete-selected-dialog"]');
    await expect(dialog).toBeVisible({ timeout: 10000 });
    const reload = page.waitForResponse((r) => r.url().includes("/doing/planItems/plan/") && r.status() === 200, { timeout: 15000 });
    await dialog.getByRole("button", { name: "Delete" }).click();
    await reload;
  };

  test("select mode deletes only the ticked items", async () => {
    await expect(itemRow("Bulk Item One")).toHaveCount(1, { timeout: 15000 });
    await expect(itemRow("Bulk Item Three")).toHaveCount(1);

    // The feature: a select-mode toggle on the section header.
    await sectionHeader().locator('[data-testid="select-items-button"]').click();

    const deleteSelected = sectionHeader().locator('[data-testid="delete-selected-button"]');
    await expect(deleteSelected).toBeDisabled();

    await itemRow("Bulk Item One").locator('[data-testid="planItem-select-checkbox"]').click();
    await itemRow("Bulk Item Two").locator('[data-testid="planItem-select-checkbox"]').click();
    await expect(deleteSelected).toBeEnabled();
    await expect(deleteSelected).toContainText("2");

    await deleteSelected.click();
    await confirmBulkDelete();

    await expect(itemRow("Bulk Item One")).toHaveCount(0, { timeout: 10000 });
    await expect(itemRow("Bulk Item Two")).toHaveCount(0);
    await expect(itemRow("Bulk Item Three")).toHaveCount(1);
    await expect(sectionHeader()).toHaveCount(1);
  });

  test("select all in section deletes the remaining items but keeps the section", async () => {
    await sectionHeader().locator('[data-testid="section-select-all"]').click();
    const deleteSelected = sectionHeader().locator('[data-testid="delete-selected-button"]');
    await expect(deleteSelected).toContainText("1");
    await deleteSelected.click();
    await confirmBulkDelete();

    await expect(itemRow("Bulk Item Three")).toHaveCount(0, { timeout: 10000 });
    // Section-cascade delete is untouched: the header itself survives an empty-selection cleanup.
    await expect(sectionHeader()).toHaveCount(1);
    // With nothing left to select, the section leaves select mode and shows its normal controls.
    await expect(sectionHeader().locator('[data-testid="select-items-button"]')).toHaveCount(0);
    await expect(sectionHeader().getByRole("button", { name: /add item/i })).toBeVisible();
  });
});

// ChurchAppsSupport#1061: the External Item picker closed after every single Add, so importing several
// cues from a provider meant re-opening and re-navigating the picker for each one. The picker now lets
// the user tick sections, actions and add-on files, then imports them all with one Import click (a
// single POST /planItems batch). The provider is mocked at the API proxy: Go Curriculum requires auth,
// so both browsing and instructions route through DoingApi's providerProxy and no network is needed.
test.describe.serial("Service Order multi-select import from the External Item picker", () => {
  test.describe.configure({ retries: 0 });

  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;
  let page: Page;

  const INSTRUCTIONS = {
    name: "Multi Import Lesson",
    items: [
      {
        id: "MIHEAD1",
        itemType: "header",
        relatedId: "MIHEAD1",
        label: "Multi Import Header",
        children: [
          {
            id: "MISEC1",
            itemType: "section",
            relatedId: "MISEC1",
            label: "Multi Import Section",
            seconds: 300,
            children: [
              { id: "MIACT1", itemType: "action", relatedId: "MIACT1", label: "Multi Import Action One", seconds: 60 },
              { id: "MIACT2", itemType: "action", relatedId: "MIACT2", label: "Multi Import Action Two", seconds: 120 },
              { id: "MIACT3", itemType: "action", relatedId: "MIACT3", label: "Multi Import Action Three", seconds: 120 }
            ]
          }
        ]
      }
    ]
  };

  const BROWSE_ROOT = [
    { type: "folder", id: "MILESSON1", title: "Multi Import Lesson", path: "/MILESSON1", isLeaf: true },
    { type: "file", id: "MIFILE1", title: "Multi Import Video", mediaType: "video", url: "https://example.com/multi-import.mp4", downloadUrl: "https://example.com/multi-import.mp4", seconds: 90 }
  ];

  test.beforeAll(async ({ browser }) => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    jwt = uc.jwt as string;
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Multi Import Repro Plan", serviceDate: "2030-06-03", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const headerRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort: 1, itemType: "header", label: "Multi Import Target" }] });
    expect(headerRes.ok()).toBeTruthy();

    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);

    // No provider is linked in the local stack; pretend Go Curriculum is, and serve its content from the proxy.
    await page.route("**/contentProviderAuths/ministry/**", (route) => route.fulfill({ json: [{ id: "MIAUTH1", ministryId: "GRP0000000a", providerId: "gocurriculum" }] }));
    await page.route("**/providerProxy/browse", (route) => {
      const body = route.request().postDataJSON() || {};
      route.fulfill({ json: body.providerId === "gocurriculum" && !body.path ? BROWSE_ROOT : [] });
    });
    await page.route("**/providerProxy/getInstructions", (route) => route.fulfill({ json: INSTRUCTIONS }));
    await page.route("**/lessons.church/**", (route) => route.abort());

    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
  });

  test.afterAll(async () => {
    await page?.context().close();
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  const sectionHeader = () => page.locator(".planItemHeader").filter({ hasText: "Multi Import Target" });
  const itemRow = (label: string) => page.locator(".planItem").filter({ hasText: label });
  const picker = () => page.getByRole("dialog").filter({ hasText: "Select External Item" });

  test("ticks several provider items and imports them in one batch", async () => {
    await expect(sectionHeader()).toHaveCount(1, { timeout: 15000 });
    await sectionHeader().getByRole("button", { name: /add item/i }).click();
    await page.getByRole("menuitem", { name: "External Item" }).click();
    await expect(picker()).toBeVisible({ timeout: 10000 });

    await picker().getByText(/^(Go|GO!) Curriculum$/).click();
    await picker().getByText("Multi Import Lesson", { exact: true }).click();

    const sectionRow = picker().locator("div").filter({ hasText: /^Multi Import Section/ }).first();
    await expect(sectionRow).toBeVisible({ timeout: 10000 });
    await picker().getByRole("button", { name: "Expand" }).first().click();

    // The feature: rows carry checkboxes and the dialog keeps a running Import count.
    const importBtn = picker().locator('[data-testid="import-selected-button"]');
    await expect(importBtn).toBeVisible({ timeout: 10000 });
    await expect(importBtn).toBeDisabled();

    const checkbox = (label: string) => picker().getByRole("checkbox", { name: `Select ${label}` });
    await checkbox("Multi Import Action One").click();
    await checkbox("Multi Import Action Three").click();
    await expect(importBtn).toContainText("2");

    // Selection survives navigating back to the grid, where add-on files can be ticked too.
    await picker().getByRole("button", { name: "Back" }).click();
    const fileCard = picker().locator('[data-testid="browse-file-card"]').filter({ hasText: "Multi Import Video" });
    await expect(fileCard).toBeVisible({ timeout: 10000 });
    await fileCard.click();
    await expect(importBtn).toContainText("3");

    // One request creates all three items under the target section.
    const postReq = page.waitForRequest((r) => r.url().includes("/doing/planItems") && r.method() === "POST", { timeout: 15000 });
    const reload = page.waitForResponse((r) => r.url().includes("/doing/planItems/plan/") && r.status() === 200, { timeout: 15000 });
    await importBtn.click();
    const posted = (await postReq).postDataJSON() as Array<{ label: string; itemType: string; parentId?: string; sort: number }>;
    await reload;
    expect(posted.map((p) => p.label)).toEqual(["Multi Import Action One", "Multi Import Action Three", "Multi Import Video"]);
    expect(posted.map((p) => p.itemType)).toEqual(["providerPresentation", "providerPresentation", "providerFile"]);
    expect(posted.map((p) => p.sort)).toEqual([1, 2, 3]);
    expect(new Set(posted.map((p) => p.parentId)).size).toBe(1);

    await expect(picker()).toHaveCount(0);
    await expect(itemRow("Multi Import Action One")).toHaveCount(1, { timeout: 10000 });
    await expect(itemRow("Multi Import Action Three")).toHaveCount(1);
    await expect(itemRow("Multi Import Video")).toHaveCount(1);
    await expect(itemRow("Multi Import Action Two")).toHaveCount(0);
  });
});

// ChurchAppsSupport#1045: a Service Order heading carried one position for the whole plan, so a plan
// that runs two services from one order showed the same volunteer beside the heading in both views.
// Churches split the role per service ("Worship Leader AM" / "Worship Leader PM"), so the heading now
// resolves a position per service time — the one the "Viewing as" picker selects.
test.describe.serial("Service Order heading position per service time", () => {
  test.describe.configure({ retries: 0 });

  const API = process.env.API_BASE || "http://localhost:8084";
  const DEMO_PLAN = "/serving/plans/PLA00000001";

  // Demo seed: POS00000001 "Worship Leader" is filled by Michael Davis, POS00000002
  // "Acoustic Guitar" by David Lopez. Two positions, two people, one shared "Worship" heading.
  const DEFAULT_POSITION = "Worship - Worship Leader";
  const DEFAULT_VOLUNTEER = "Michael Davis";
  const PER_SERVICE_POSITION = "Worship - Acoustic Guitar";
  const PER_SERVICE_VOLUNTEER = "David Lopez";

  let ctx: APIRequestContext;
  let jwt: string;
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    jwt = uc.jwt as string;

    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
  });

  // This runs against the shared demo plan, so the extra service time has to go back out or the
  // next run would add a second one and the "Second Service" lookups would be ambiguous.
  test.afterAll(async () => {
    await page?.context().close();
    const auth = { headers: { Authorization: "Bearer " + jwt } };
    const timesRes = await ctx.get(`${API}/doing/times/plan/PLA00000001`, auth);
    if (timesRes.ok()) {
      const times = await timesRes.json();
      for (const t of times.filter((t: any) => t.displayName === "Second Service")) {
        await ctx.delete(`${API}/doing/times/${t.id}`, auth);
      }
    }
    await ctx.dispose();
  });

  test("the heading shows each service's own volunteer as Viewing as changes", async () => {
    await page.goto(DEMO_PLAN);

    // The demo plan ships with one service time; a second one is what makes the
    // per-service choice meaningful (and is what the "Include in services" list needs).
    const addTime = page.locator('[data-testid="add-time-button"]');
    await expect(addTime).toBeVisible({ timeout: 15000 });
    await addTime.click();
    await page.locator('[name="displayName"]').fill("Second Service");
    await page.locator("button").getByText("Save").last().click();
    await expect(page.locator("td button").getByText("Second Service")).toHaveCount(1, { timeout: 15000 });

    await page.getByTestId("plan-order-link").click();
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 15000 });

    const worshipHeader = page.locator(".planItemHeader").filter({ hasText: "Worship" }).first();
    await expect(worshipHeader).toBeVisible({ timeout: 15000 });
    await worshipHeader.getByLabel("Edit section").click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Include in services")).toBeVisible({ timeout: 15000 });

    // Default position for the heading, used by any service without its own override.
    await dialog.locator('[data-testid="plan-item-position-select"]').click();
    await page.getByRole("option", { name: DEFAULT_POSITION, exact: true }).click();

    // Override just the second service's position.
    const secondServiceRow = dialog.locator(".serviceTimeSettingRow").filter({ hasText: "Second Service" });
    await expect(secondServiceRow).toHaveCount(1, { timeout: 15000 });
    await secondServiceRow.getByRole("combobox").click();
    await page.getByRole("option", { name: PER_SERVICE_POSITION, exact: true }).click();

    await dialog.getByRole("button", { name: /^Save$/ }).click();
    await expect(dialog).toHaveCount(0, { timeout: 15000 });

    // Role-scoped: a closed MUI menu stays mounted, so the label alone also matches its listbox.
    const viewingAs = page.getByRole("combobox", { name: /Viewing as/ });

    await viewingAs.click();
    await page.getByRole("option", { name: /Second Service/ }).click();
    await expect(worshipHeader.locator(".planItemPosition")).toHaveText(PER_SERVICE_VOLUNTEER, { timeout: 15000 });

    await viewingAs.click();
    await page.getByRole("option", { name: /Sunday Service/ }).click();
    await expect(worshipHeader.locator(".planItemPosition")).toHaveText(DEFAULT_VOLUNTEER, { timeout: 15000 });
  });
});

// ChurchAppsSupport#1312: the Set up FreePlay wizard's Create & Continue opened the Plans page on
// the first ministry, not the new one. Kept outside the serial chain: its /planTypes route would
// empty classrooms for every later test on the shared page.
loggedInTest("FreePlay wizard opens the Plans page on the ministry it created", async ({ page }) => {
  // Demo data already has classrooms; with none listed the palette offers the wizard.
  await page.route(/\/planTypes(\?.*)?$/, (route) => (route.request().method() === "GET" ? route.fulfill({ json: [] }) : route.fallback()));
  const ministryName = "Issue1312 Ministry " + Date.now();

  await page.getByTestId("command-palette-open").click();
  const palette = page.getByTestId("command-palette");
  await palette.getByRole("textbox").fill("FreePlay");
  await palette.getByRole("button", { name: /FreePlay/ }).first().click();

  const dialog = page.getByRole("dialog", { name: "Set Up Your FreePlay Classroom" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Ministry Name").fill(ministryName);
  await dialog.getByLabel("Classroom Name").fill("Room 1");
  await dialog.getByRole("button", { name: "Create & Continue" }).click();

  await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
  await expect(page.getByRole("tab", { name: ministryName })).toHaveAttribute("aria-selected", "true", { timeout: 15000 });
  await expect(page.locator("#page-header-title")).toHaveText(ministryName);
});

// ChurchAppsSupport#1128: a position with no Volunteer Group left the assignment panel on
// "No group members found." with no way forward, so one-person roles (preacher, host) needed a
// single-member team first. Groupless positions now get a whole-church person search, and a
// linked Volunteer Group can be cleared back to None.
test.describe.serial("Assign a position directly to a person", () => {
  test.describe.configure({ retries: 0 });

  const API = process.env.API_BASE || "http://localhost:8084";
  const DEMO_PLAN = "/serving/plans/PLA00000001";
  const CATEGORY = "Zephaniah";
  const GROUPLESS = "Zephaniah Preacher";
  const GROUPED = "Zephaniah Host";
  // Demo seed "Band Members" team.
  const TEAM_ID = "GRP0000000b";
  const TEAM_NAME = "Band Members";

  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let page: Page;
  const positionIds: string[] = [];

  test.beforeAll(async ({ browser }) => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };

    const res = await ctx.post(`${API}/doing/positions`, {
      ...auth,
      data: [
        { planId: "PLA00000001", categoryName: CATEGORY, name: GROUPLESS, count: 1, groupId: "" },
        { planId: "PLA00000001", categoryName: CATEGORY, name: GROUPED, count: 1, groupId: TEAM_ID }
      ]
    });
    expect(res.ok()).toBeTruthy();
    for (const p of await res.json()) positionIds.push(p.id);

    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
    for (const id of positionIds) await ctx.delete(`${API}/doing/positions/${id}`, auth);
    await ctx.dispose();
  });

  const positionRow = (name: string) => page.locator("tr:not(:has(tr))").filter({ has: page.locator("button", { hasText: name }) });

  test("a position with no Volunteer Group can be assigned to anyone in the church", async () => {
    await page.goto(DEMO_PLAN + "/team");
    const row = positionRow(GROUPLESS);
    await expect(row).toHaveCount(1, { timeout: 15000 });
    await row.getByRole("button", { name: /1 person needed/i }).click();

    const search = page.locator('[data-testid="person-search-input"] input');
    await expect(search).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("No group members found.")).toHaveCount(0);
    await search.fill("Donald");
    await page.locator('[data-testid="search-button"]').click();
    await page.getByRole("button", { name: /Donald Clark/ }).click();

    await expect(row.getByRole("button", { name: /Donald Clark/ })).toBeVisible({ timeout: 15000 });
    await expect(row.getByText("1/1")).toBeVisible();
  });

  test("a linked Volunteer Group can be cleared back to None", async () => {
    await page.goto(DEMO_PLAN + "/team");
    const row = positionRow(GROUPED);
    await expect(row).toHaveCount(1, { timeout: 15000 });
    await row.getByRole("button", { name: GROUPED }).click();

    const groupSelect = page.locator(".MuiFormControl-root").filter({ has: page.locator("label", { hasText: "Volunteer Group" }) }).getByRole("combobox");
    await expect(groupSelect).toHaveText(TEAM_NAME, { timeout: 15000 });
    await groupSelect.click();
    await page.getByRole("option", { name: "None", exact: true }).click();
    await page.locator("button").getByText("Save").last().click();
    // The save callback closes the edit panel; clicking a row before then gets that panel closed too.
    await expect(groupSelect).toHaveCount(0, { timeout: 15000 });

    // Back to direct assignment: the panel offers the whole-church search, not the team roster.
    await positionRow(GROUPED).getByRole("button", { name: /1 person needed/i }).click();
    await expect(page.locator('[data-testid="person-search-input"] input')).toBeVisible({ timeout: 15000 });
    const res = await ctx.get(`${API}/doing/positions/${positionIds[1]}`, auth);
    expect(res.ok()).toBeTruthy();
    expect((await res.json()).groupId || "").toBe("");
  });
});

// ChurchAppsSupport#1241: the Upcoming list puts the next week on top; Past stays newest-first.
test.describe("Plan list order", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const PLAN_TYPE_NAME = "Plan Order Spec " + Date.now().toString().slice(-6);
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let planTypeId: string;
  const planIds: string[] = [];

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const typeRes = await ctx.post(`${API}/doing/planTypes`, { ...auth, data: [{ ministryId: "GRP0000000a", name: PLAN_TYPE_NAME }] });
    planTypeId = (await typeRes.json())[0].id;
    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [
        { name: "Order Week Two", serviceDate: "2033-03-13", ministryId: "GRP0000000a", planTypeId },
        { name: "Order Week One", serviceDate: "2033-03-06", ministryId: "GRP0000000a", planTypeId },
        { name: "Order Week Three", serviceDate: "2033-03-20", ministryId: "GRP0000000a", planTypeId },
        { name: "Order Last Year", serviceDate: "2020-01-05", ministryId: "GRP0000000a", planTypeId },
        { name: "Order Last Month", serviceDate: "2020-02-02", ministryId: "GRP0000000a", planTypeId }
      ]
    });
    planIds.push(...(await planRes.json()).map((p: any) => p.id));
  });

  test.afterAll(async () => {
    for (const id of planIds) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    if (planTypeId) await ctx.delete(`${API}/doing/planTypes/${planTypeId}`, auth);
    await ctx.dispose();
  });

  test("upcoming plans are listed soonest first and past plans newest first", async ({ page }) => {
    await page.goto(`/serving/planTypes/${planTypeId}`);
    const names = page.locator("tbody tr td:first-child a");
    const table = page.getByRole("region", { name: "Plans" });
    await expect(names).toHaveText(["Order Week One", "Order Week Two", "Order Week Three"], { timeout: 15000 });
    await expect(table.getByText("Order Last Month")).toHaveCount(0);
    await expect(table.getByText("Order Last Year")).toHaveCount(0);
    await page.getByTestId("plans-past-pill").click();
    await expect(names).toHaveText(["Order Last Month", "Order Last Year"], { timeout: 15000 });
    for (const name of ["Order Week One", "Order Week Two", "Order Week Three"]) await expect(table.getByText(name)).toHaveCount(0);
  });
});

// ChurchAppsSupport#1242: a plan type with only upcoming plans shows an empty Past tab, pills intact.
test.describe("Plan list empty Past tab", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const PLAN_TYPE_NAME = "Plan Past Empty Spec " + Date.now().toString().slice(-6);
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let planTypeId: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const typeRes = await ctx.post(`${API}/doing/planTypes`, { ...auth, data: [{ ministryId: "GRP0000000a", name: PLAN_TYPE_NAME }] });
    planTypeId = (await typeRes.json())[0].id;
    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Empty Past Week One", serviceDate: "2033-03-06", ministryId: "GRP0000000a", planTypeId }]
    });
    planId = (await planRes.json())[0].id;
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, auth);
    if (planTypeId) await ctx.delete(`${API}/doing/planTypes/${planTypeId}`, auth);
    await ctx.dispose();
  });

  test("Past tab is empty when every plan is upcoming", async ({ page }) => {
    await page.goto(`/serving/planTypes/${planTypeId}`);
    await expect(page.getByRole("link", { name: "Empty Past Week One" })).toBeVisible({ timeout: 15000 });
    await page.getByTestId("plans-past-pill").click();
    await expect(page.getByText("No past plans yet.")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("plans-upcoming-pill")).toBeVisible();
    await expect(page.getByTestId("plans-past-pill")).toBeVisible();
    await page.getByTestId("plans-upcoming-pill").click();
    await expect(page.getByRole("link", { name: "Empty Past Week One" })).toBeVisible({ timeout: 15000 });
  });
});

// GO! Curriculum (and every provider built on filesToInstructions) returns a flat list of play actions, so
// Customize must wrap them in a lesson section bar; Add From Lesson must list a provider folder's files.
// Providers are mocked at the API proxy, since no content provider is linked in the local stack.
test.describe("Service Order customized flat lessons and Add From Lesson files", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const MINISTRY_ID = "GRP0000000a";
  const FLAT_INSTRUCTIONS = {
    name: "Angels Big Announcement",
    items: [
      { id: "GOACT1", itemType: "action", relatedId: "GOACT1", label: "House Title Slide", actionType: "play", children: [{ id: "GOFILE1", itemType: "file", label: "House Title Slide", downloadUrl: "https://example.com/title.jpg", thumbnail: "https://example.com/title.jpg" }] },
      { id: "GOACT2", itemType: "action", relatedId: "GOACT2", label: "Tophers Big Idea", actionType: "play", children: [{ id: "GOFILE2", itemType: "file", label: "Tophers Big Idea", downloadUrl: "https://example.com/idea.mp4" }] }
    ]
  };
  const BROWSE_ITEMS = [
    { type: "folder", id: "DBXSUB1", title: "Archive", path: "/worship/archive", isLeaf: false, thumbnail: "https://example.com/archive.jpg" },
    { type: "file", id: "DBXFILE1", title: "This Weeks Song.mp4", mediaType: "video", url: "https://example.com/song.mp4", downloadUrl: "https://example.com/song.mp4", thumbnail: "https://example.com/song.jpg" }
  ];
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeEach(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    expect(uc?.jwt).toBeTruthy();
    jwt = uc.jwt as string;
    const planRes = await ctx.post(`${API}/doing/plans`, {
      headers: { Authorization: "Bearer " + jwt },
      data: [
        {
          name: "GO Lesson Repro Plan",
          serviceDate: "2030-07-01",
          ministryId: MINISTRY_ID,
          planTypeId: "PLT00000001",
          serviceOrder: true,
          providerId: "gocurriculum",
          providerPlanId: "/go/angels-big-announcement",
          providerPlanName: "Angels Big Announcement"
        }
      ]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;
  });

  test.afterEach(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("customizing a flat lesson puts its items under a lesson section bar", async ({ page }) => {
    await page.route("**/providerProxy/getInstructions", (route) => route.fulfill({ json: FLAT_INSTRUCTIONS }));

    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "Customize" }).click();

    await expect(page.locator(".planItem").filter({ hasText: "House Title Slide" })).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator(".planItemHeader").filter({ hasText: "Angels Big Announcement" })).toHaveCount(1);
  });

  test("Add From Lesson lists the files in a provider folder and adds a clicked one", async ({ page }) => {
    await page.route("**/providerProxy/getInstructions", (route) => route.fulfill({ json: FLAT_INSTRUCTIONS }));
    await page.route("**/providerProxy/browse", (route) => route.fulfill({ json: BROWSE_ITEMS }));
    await page.route(`**/contentProviderAuths/ministry/${MINISTRY_ID}`, (route) => route.fulfill({ json: [{ id: "CPA1", ministryId: MINISTRY_ID, providerId: "gocurriculum" }] }));

    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
    await page.getByRole("button", { name: "More ways to add" }).click();
    await page.getByRole("menuitem", { name: /Add from Lesson/i }).click();
    // Provider thumbnails are letterboxed (contain), never cropped (cover).
    await expect(page.getByRole("button", { name: "Browse Other Providers" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("House Title Slide").first().locator("xpath=ancestor::*[.//img][1]").locator("img").first()).toHaveCSS("object-fit", "contain", { timeout: 15000 });
    await page.getByRole("button", { name: "Browse Other Providers" }).click();

    const fileCard = page.getByTestId("browse-file-card").filter({ hasText: "This Weeks Song.mp4" });
    await expect(fileCard).toBeVisible({ timeout: 15000 });
    await expect(fileCard.locator("img")).toHaveCSS("object-fit", "contain");
    const folderCard = page.locator(".MuiCard-root").filter({ hasText: "Archive" }).filter({ has: page.locator("img") });
    await expect(folderCard.locator("img")).toHaveCSS("object-fit", "contain");
    await fileCard.click();
    const addedRow = page.locator(".planItem").filter({ hasText: "This Weeks Song.mp4" });
    await expect(addedRow).toHaveCount(1, { timeout: 15000 });
    await expect(addedRow.locator("img, video").first()).toHaveCSS("object-fit", "contain");
  });
});

test.describe("Clear a plan's signup deadline", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let planId = "";

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Signup Deadline Clear", serviceDate: "2033-03-06", ministryId: "GRP0000000a", planTypeId: "PLT00000001", signupDeadlineHours: 24 }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, auth);
    await ctx.dispose();
  });

  test("blanking the deadline saves null and stays blank", async ({ page }) => {
    await page.goto(`/serving/plans/${planId}?view=edit`);
    const deadline = page.locator("#signupDeadlineHours");
    await expect(deadline).toHaveValue("24", { timeout: 15000 });
    await deadline.fill("");

    const savePost = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith("/doing/plans"), { timeout: 15000 });
    await page.locator("button").getByText("Save").click();
    const body = (await savePost).postDataJSON();
    expect(Array.isArray(body)).toBeTruthy();
    expect(body[0]).toHaveProperty("signupDeadlineHours", null);

    await expect.poll(async () => (await (await ctx.get(`${API}/doing/plans/${planId}`, auth)).json()).signupDeadlineHours ?? null, { timeout: 15000 }).toBeNull();
    await page.goto(`/serving/plans/${planId}?view=edit`);
    await expect(page.getByTestId("plan-name-input").locator("input")).toHaveValue("Signup Deadline Clear", { timeout: 15000 });
    await expect(page.locator("#signupDeadlineHours")).toHaveValue("");
  });
});

// #1401: customize one lesson, then save what was kept as the plan type's lesson trim so every lesson
// scheduled into it comes out trimmed. The browser's lesson read is mocked; the Api has no GO! login on the
// local stack, so lessons it trims itself report that it couldn't read them, which exercises the warning path.
test.describe.serial("Lesson trim reused for every lesson in a plan type", () => {
  test.describe.configure({ retries: 0 });
  const API = process.env.API_BASE || "http://localhost:8084";
  const MINISTRY_ID = "GRP0000000a";
  const PLAN_TYPE_NAME = "Elementary Trim " + Date.now().toString().slice(-6);
  const GO_LESSON = {
    name: "Every Good Gift",
    items: [
      { id: "lg-0", itemType: "section", label: "Opening", children: [{ id: "lg-0-0", itemType: "action", actionType: "play", label: "Play the countdown", children: [{ id: "f0", itemType: "file", label: "Countdown", downloadUrl: "https://example.com/countdown.mp4" }] }] },
      { id: "lg-1", itemType: "section", label: "The Fab Five Intro", children: [{ id: "lg-1-0", itemType: "action", actionType: "say", label: "Read this aloud" }] },
      { id: "lg-2", itemType: "section", label: "Journey Today Show", children: [{ id: "lg-2-0", itemType: "action", actionType: "play", label: "Watch", children: [{ id: "f2", itemType: "file", label: "Journey Today", downloadUrl: "https://example.com/journey.mp4" }] }] },
      { id: "lg-3", itemType: "section", label: "Big Bible Story Questions", children: [{ id: "lg-3-0", itemType: "action", actionType: "play", label: "Show", children: [{ id: "f3", itemType: "file", label: "Questions", downloadUrl: "https://example.com/q.png" }] }] },
      { id: "lg-4", itemType: "section", label: "Giving God the Glory", children: [{ id: "lg-4-0", itemType: "action", actionType: "say", label: "Pray together" }] }
    ]
  };
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let planTypeId = "";
  const planIds: string[] = [];

  const createLesson = async (name: string, serviceDate: string, path: string) => {
    const res = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name, serviceDate, ministryId: MINISTRY_ID, planTypeId, serviceOrder: true, providerId: "gocurriculum", providerPlanId: path, providerPlanName: name }]
    });
    expect(res.ok()).toBeTruthy();
    const plan = (await res.json())[0];
    planIds.push(plan.id);
    return plan;
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const typeRes = await ctx.post(`${API}/doing/planTypes`, { ...auth, data: [{ ministryId: MINISTRY_ID, name: PLAN_TYPE_NAME }] });
    expect(typeRes.ok()).toBeTruthy();
    planTypeId = (await typeRes.json())[0].id;
    await createLesson("GO Trim Nov 1", "2030-11-03", "/elementary/series/nov-1");
    await createLesson("GO Trim Nov 8", "2030-11-10", "/elementary/series/nov-8");
  });

  test.afterAll(async () => {
    for (const id of planIds) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    if (planTypeId) await ctx.delete(`${API}/doing/planTypes/${planTypeId}`, auth);
    await ctx.dispose();
  });

  test("a customized lesson's kept parts become the plan type's trim", async ({ page }) => {
    await page.route("**/providerProxy/getInstructions", (route) => route.fulfill({ json: GO_LESSON }));
    await page.goto(`/serving/plans/${planIds[0]}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("lesson-trim-link")).toHaveCount(0);
    await page.getByRole("button", { name: "Customize" }).click();
    const loadRows = async () => (await (await ctx.get(`${API}/doing/planItems/plan/${planIds[0]}`, auth)).json()) as any[];
    await expect.poll(async () => (await loadRows())[0]?.children?.length || 0, { timeout: 15000 }).toBe(5);

    // Delete the read-aloud sections, as the church does by hand every week today.
    const rows = await loadRows();
    for (const s of rows[0].children.filter((r: any) => ["The Fab Five Intro", "Giving God the Glory"].includes(r.label))) {
      expect((await ctx.delete(`${API}/doing/planItems/${s.id}`, auth)).ok()).toBeTruthy();
    }
    await page.reload();

    const link = page.getByTestId("lesson-trim-link");
    await expect(link).toHaveText(`Use this for every lesson in ${PLAN_TYPE_NAME}`, { timeout: 20000 });
    await link.click();
    const dialog = page.getByTestId("lesson-trim-dialog");
    await expect(dialog.getByTestId("lesson-trim-keeps").getByRole("listitem")).toHaveText(["Opening", "Journey Today Show", "Big Bible Story Questions"], { timeout: 15000 });
    await expect(dialog.getByLabel("Also trim the upcoming lesson already scheduled")).toBeChecked();
    await dialog.getByRole("button", { name: "Save" }).click();

    // The other lesson was re-trimmed on the Api, which can't read GO! locally, so it is flagged rather than trimmed silently.
    await expect(page.getByTestId("lesson-trim-saved")).toContainText("Check these plans before Sunday: GO Trim Nov 8", { timeout: 20000 });
    await expect(page.getByTestId("lesson-trim-link")).toHaveText(`Replace the saved trim for ${PLAN_TYPE_NAME}`);

    const planType = await (await ctx.get(`${API}/doing/planTypes/${planTypeId}`, auth)).json();
    expect(JSON.parse(planType.lessonTrim).keep.map((k: any) => k.section)).toEqual(["Opening", "Journey Today Show", "Big Bible Story Questions"]);
  });

  test("a lesson scheduled into the plan type is trimmed on save and a miss is flagged in the plan list", async ({ page }) => {
    const plan = await createLesson("GO Trim Nov 15", "2030-11-17", "/elementary/series/nov-15");
    expect(plan.lessonTrimWarning).toBe("Couldn't read the lesson to apply the saved trim");

    await page.goto(`/serving/planTypes/${planTypeId}`);
    const row = page.locator("tr", { hasText: "GO Trim Nov 15" });
    await expect(row.getByTestId("plan-lesson-trim-warning")).toContainText("Couldn't read the lesson to apply the saved trim", { timeout: 20000 });
    const savedFrom = page.locator("tr").filter({ has: page.getByRole("link", { name: "GO Trim Nov 1", exact: true }) });
    await expect(savedFrom.getByTestId("plan-lesson-trim-warning")).toHaveCount(0);
  });

  test("the plan page warns about a flagged lesson until dismissed", async ({ page }) => {
    await page.route("**/providerProxy/getInstructions", (route) => route.fulfill({ json: GO_LESSON }));
    await page.goto(`/serving/plans/${planIds[1]}`);
    const banner = page.getByTestId("lesson-trim-warning");
    await expect(banner).toContainText("Couldn't read the lesson to apply the saved trim. Check the order of service before Sunday.", { timeout: 20000 });
    await banner.getByRole("button", { name: "Dismiss" }).click();
    await expect(banner).toHaveCount(0);
    const plan = await (await ctx.get(`${API}/doing/plans/${planIds[1]}`, auth)).json();
    expect(plan.lessonTrimWarning).toBeNull();
  });

  test("the plan type dialog shows the saved trim and clears it", async ({ page }) => {
    await page.goto("/serving/plans");
    const worshipTab = page.locator('[role="tab"]').getByText("Worship").first();
    if (await worshipTab.count() > 0) await worshipTab.click();
    const row = page.locator("tr", { hasText: PLAN_TYPE_NAME });
    await expect(row).toBeVisible({ timeout: 15000 });
    await row.getByRole("button", { name: "Edit", exact: true }).click();
    const status = page.getByTestId("lesson-trim-status");
    await expect(status).toContainText("Lesson trim: 3 parts kept, saved from GO Trim Nov 1", { timeout: 10000 });
    await status.getByText("Clear").click();
    await expect(status).toHaveCount(0);
    const planType = await (await ctx.get(`${API}/doing/planTypes/${planTypeId}`, auth)).json();
    expect(planType.lessonTrim).toBeNull();
  });
});

// ChurchAppsSupport#1678: items and sections delete straight from their row, and an earlier
// plan's order of service can be pulled into a plan that already exists.
loggedInTest.describe("Order of Service management", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  const createdPlanIds: string[] = [];

  loggedInTest.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
  });

  loggedInTest.afterAll(async () => {
    for (const id of createdPlanIds) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    await ctx.dispose();
  });

  const createPlan = async (name: string, serviceDate: string) => {
    const res = await ctx.post(`${API}/doing/plans`, { ...auth, data: [{ name, serviceDate, ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }] });
    expect(res.ok()).toBeTruthy();
    const id = (await res.json())[0].id as string;
    createdPlanIds.push(id);
    return id;
  };

  const addSection = async (planId: string, sort: number, label: string, children: string[]) => {
    const headerRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort, itemType: "header", label }] });
    expect(headerRes.ok()).toBeTruthy();
    const parentId = (await headerRes.json())[0].id;
    const childRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: children.map((c, i) => ({ planId, parentId, sort: i + 1, itemType: "item", label: c, seconds: 60 })) });
    expect(childRes.ok()).toBeTruthy();
  };

  const labelsFor = async (planId: string) => {
    const items = await (await ctx.get(`${API}/doing/planItems/plan/${planId}`, auth)).json();
    return (items as any[]).map((h) => [h.label, ...(h.children || []).map((c: any) => c.label)]);
  };

  loggedInTest("an item row deletes after confirming", async ({ page }) => {
    const planId = await createPlan("Row Delete Plan", "2035-02-04");
    await addSection(planId, 1, "Row Delete Section", ["Row Delete Keep", "Row Delete Remove"]);

    await page.goto(`/serving/plans/${planId}/order`);
    const row = page.locator(".planItem").filter({ hasText: "Row Delete Remove" });
    await expect(row).toHaveCount(1, { timeout: 20000 });
    await row.getByRole("button", { name: "Delete Item" }).click();
    const dialog = page.getByTestId("confirm-delete-item-dialog");
    await expect(dialog).toContainText("Row Delete Remove");
    await dialog.getByRole("button", { name: "Delete" }).click();

    await expect(row).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator(".planItem").filter({ hasText: "Row Delete Keep" })).toHaveCount(1);
    expect(await labelsFor(planId)).toEqual([["Row Delete Section", "Row Delete Keep"]]);
  });

  loggedInTest("a section header deletes with its items", async ({ page }) => {
    const planId = await createPlan("Section Delete Plan", "2035-02-11");
    await addSection(planId, 1, "Section Delete Keep", ["Kept Item"]);
    await addSection(planId, 2, "Section Delete Remove", ["Removed Item One", "Removed Item Two"]);

    await page.goto(`/serving/plans/${planId}/order`);
    const header = page.locator(".planItemHeader").filter({ hasText: "Section Delete Remove" });
    await expect(header).toHaveCount(1, { timeout: 20000 });
    await header.getByRole("button", { name: "Delete Section" }).click();
    const dialog = page.getByTestId("confirm-delete-item-dialog");
    await expect(dialog).toContainText("items in it");
    await dialog.getByRole("button", { name: "Delete" }).click();

    await expect(header).toHaveCount(0, { timeout: 15000 });
    await expect(page.locator(".planItem").filter({ hasText: "Removed Item One" })).toHaveCount(0);
    expect(await labelsFor(planId)).toEqual([["Section Delete Keep", "Kept Item"]]);
  });

  loggedInTest("copy from previous plan adds an earlier plan's order after the current items", async ({ page }) => {
    const sourceId = await createPlan("Order Copy Source", "2035-03-04");
    await addSection(sourceId, 1, "Copied Worship", ["Copied Opening Song", "Copied Prayer"]);
    const planId = await createPlan("Order Copy Target", "2035-03-11");
    await addSection(planId, 1, "Existing Welcome", ["Existing Announcements"]);

    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.locator(".planItemHeader").filter({ hasText: "Existing Welcome" })).toHaveCount(1, { timeout: 20000 });
    await page.getByTestId("copy-service-order-button").click();
    const dialog = page.getByTestId("copy-service-order-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("radio", { name: /Order Copy Source/ }).check();
    const copyPost = page.waitForResponse((r) => r.url().includes(`/plans/copy/${sourceId}`) && r.request().method() === "POST", { timeout: 15000 });
    await dialog.getByRole("button", { name: "Copy" }).click();
    expect((await (await copyPost).json()).id).toBe(planId);

    await expect(page.locator(".planItem").filter({ hasText: "Copied Opening Song" })).toHaveCount(1, { timeout: 15000 });
    await expect(page.locator(".planItemHeader").nth(1)).toContainText("Copied Worship");
    expect(await labelsFor(planId)).toEqual([
      ["Existing Welcome", "Existing Announcements"],
      ["Copied Worship", "Copied Opening Song", "Copied Prayer"]
    ]);
    // The source plan is left as it was.
    expect(await labelsFor(sourceId)).toEqual([["Copied Worship", "Copied Opening Song", "Copied Prayer"]]);
  });
});
