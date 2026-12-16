import type { Page } from "@playwright/test";
import { request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { navigateToPeople } from "./helpers/navigation";
import { openKnownPerson, SEED_PEOPLE, recoverFromViteError, personAddButton } from "./helpers/fixtures";

// ZACCHAEUS is the marker name for rows these tests create.

async function gotoWorkflows(page: Page) {
  // Navigate by URL rather than the secondary menu — robust even when the prior
  // test left us outside the Serving area (e.g. on the People page).
  await page.goto("/serving/tasks/workflows");
  await expect(page).toHaveURL(/\/serving\/tasks\/workflows/, { timeout: 10000 });
  await recoverFromViteError(page, page.locator('[data-testid="add-workflow-button"]'));
}

// Reopening the board navigates away and can cancel an in-flight save.
async function saveTaskAction(page: Page, path: string, action: () => Promise<void>) {
  const saved = page.waitForResponse(r => r.url().endsWith("/tasks/" + path) && r.request().method() === "POST");
  await action();
  expect((await saved).ok()).toBeTruthy();
}

async function openSeedBoard(page: Page) {
  await gotoWorkflows(page);
  const row = page.locator('[data-testid="workflow-row-WFL00000001"]');
  await row.waitFor({ state: "visible", timeout: 10000 });
  await row.click();
  await expect(page).toHaveURL(/\/serving\/tasks\/workflows\/WFL00000001/, { timeout: 10000 });
  await recoverFromViteError(page, page.locator('[data-testid="workflow-board"]'));
  await page.locator('[data-testid="workflow-board"]').waitFor({ state: "visible", timeout: 15000 });
}

// Open a specific workflow board directly by id (used by the routing tests).
async function openBoardById(page: Page, workflowId: string) {
  await page.goto("/serving/tasks/workflows/" + workflowId);
  await expect(page).toHaveURL(new RegExp("/serving/tasks/workflows/" + workflowId), { timeout: 10000 });
  await recoverFromViteError(page, page.locator('[data-testid="workflow-board"]'));
  await page.locator('[data-testid="workflow-board"]').waitFor({ state: "visible", timeout: 15000 });
}

test.describe.serial("Serving Management - Workflows", () => {
  test.describe.configure({ retries: 0 });

  let page: Page;

  // The serial cases share API records, but each needs a fresh document and its
  // own route handlers. Repeated board reloads in one long-lived tab can stall.
  test.beforeEach(({ page: currentPage }) => {
    page = currentPage;
  });

  test("workflows list shows seeded workflows", async () => {
    await gotoWorkflows(page);
    await expect(page.locator('[data-testid="workflow-row-WFL00000001"]')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="workflow-row-WFL00000002"]')).toBeVisible({ timeout: 10000 });
  });

  test("board renders seeded steps and cards", async () => {
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-column-WFS00000001"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-column-WFS00000002"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-column-WFS00000003"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-card-TSK00000101"]')).toBeVisible();
    await expect(page.locator('[data-testid="workflow-card-TSK00000102"]')).toBeVisible();
  });

  test("overdue card shows overdue styling", async () => {
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="card-overdue-TSK00000102"]')).toBeVisible({ timeout: 10000 });
  });

  test("snoozed card shows snoozed styling", async () => {
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="card-snoozed-TSK00000103"]')).toBeVisible({ timeout: 10000 });
  });

  test("move a card to another step and persist", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="workflow-card-TSK00000101"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="card-step-select"]').click();
    await saveTaskAction(page, "TSK00000101/moveStep", () => page.getByRole("option", { name: "Call" }).click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-column-WFS00000002"] [data-testid="workflow-card-TSK00000101"]')).toBeVisible({ timeout: 10000 });
  });

  test("snooze a card from the drawer", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="workflow-card-TSK00000101"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="card-snooze-button"]').click();
    await saveTaskAction(page, "TSK00000101/snooze", () => page.locator('[data-testid="snooze-1"]').click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="card-snoozed-TSK00000101"]')).toBeVisible({ timeout: 10000 });
  });

  test("complete a card removes it from the board", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="workflow-card-TSK00000105"]').waitFor({ state: "visible", timeout: 5000 }).catch(() => {});
    await page.locator('[data-testid="workflow-card-TSK00000101"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await saveTaskAction(page, "TSK00000101/complete", () => page.locator('[data-testid="card-complete-button"]').click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-card-TSK00000101"]')).toHaveCount(0, { timeout: 10000 });
  });

  test("a note posted on a workflow card is still there after reopening it", async () => {
    const openCard = async () => {
      await openBoardById(page, "WFL00000001");
      await page.locator('[data-testid="workflow-card-TSK00000104"]').click();
      const drawer = page.locator('[data-testid="workflow-card-drawer"]');
      await drawer.waitFor({ state: "visible", timeout: 15000 });
      return drawer;
    };

    let drawer = await openCard();
    await drawer.getByPlaceholder("Type a message...").fill("Called James, has two kids");
    // The composer clears immediately, before the new conversation and message are saved.
    const posted = page.waitForResponse(r => r.url().endsWith("/messaging/messages") && r.request().method() === "POST");
    await drawer.locator("button").filter({ has: page.getByText("send", { exact: true }) }).click();
    expect((await posted).ok()).toBeTruthy();
    await expect(drawer.getByPlaceholder("Type a message...")).toHaveValue("", { timeout: 10000 });

    drawer = await openCard();
    await expect(drawer.getByText("Called James, has two kids")).toBeVisible({ timeout: 10000 });
  });

  test("create a new workflow", async () => {
    await gotoWorkflows(page);
    await page.locator('[data-testid="add-workflow-button"]').click();
    await page.locator('[data-testid="add-workflow-blank"]').click();
    const nameInput = page.locator('[data-testid="workflow-name-input"] input');
    await nameInput.waitFor({ state: "visible", timeout: 10000 });
    await nameInput.fill("Zacchaeus Workflow");
    await page.locator('[data-testid="workflow-save-button"]').click();
    await expect(page).toHaveURL(/\/serving\/tasks\/workflows\/[\w-]+$/, { timeout: 15000 });
  });

  test("add a step to the new workflow", async () => {
    await gotoWorkflows(page);
    await page.getByText("Zacchaeus Workflow").first().click();
    await page.locator('[data-testid="add-first-step-button"], [data-testid="add-step-button"]').first().click();
    const stepName = page.locator('[data-testid="step-name-input"] input');
    await stepName.waitFor({ state: "visible", timeout: 10000 });
    await stepName.fill("Greet");
    await page.locator('[data-testid="step-save-button"]').click();
    // A new step keeps its editor open (for actions); the editor replaces the board until Board is clicked.
    await expect(page.locator('[data-testid="step-delete-button"]')).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="board-tab"]').click();
    await expect(page.locator('[data-testid="workflow-board"]').getByText("Greet").first()).toBeVisible({ timeout: 10000 });
  });

  test("a person card shows tap-to-call phone, email, and a profile link", async () => {
    await openBoardById(page, "WFL00000001");
    await page.locator('[data-testid="workflow-card-TSK00000104"]').click();
    const drawer = page.locator('[data-testid="workflow-card-drawer"]');
    await drawer.waitFor({ state: "visible", timeout: 15000 });
    await expect(drawer.locator('[data-testid="card-contact-phone"]')).toHaveAttribute("href", "tel:(217) 555-0106", { timeout: 10000 });
    await expect(drawer.locator('[data-testid="card-contact-email"]')).toHaveAttribute("href", "mailto:sarah.smith@email.com");
    await expect(drawer.locator('[data-testid="card-contact-profile"]')).toHaveAttribute("href", "/people/PER00000004");
  });

  test("a Tasks-only volunteer gets only the contact fields for their card (API)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    // Workflow Volunteer: DoingApi/Tasks/View only, assigned TSK00000105 (about Patricia Brown, PER00000005).
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "volunteer@b1.church", password: "password" } });
    const jwt = (await loginRes.json()).userChurches?.[0]?.jwt as string;
    const auth = { headers: { Authorization: "Bearer " + jwt } };
    const contact = await ctx.get(`${API_BASE}/doing/tasks/TSK00000105/contact`, auth);
    expect(contact.status()).toBe(200);
    const body = await contact.json();
    expect(body.personId).toBe("PER00000005");
    expect(Object.keys(body).filter((k) => !["personId", "displayName", "mobilePhone", "email"].includes(k))).toEqual([]);
    await ctx.dispose();
  });

  test("My Work inbox shows the demo user assigned card", async () => {
    await page.goto("/serving/tasks");
    await recoverFromViteError(page, page.locator('[data-testid="my-cards-list"]'));
    await page.locator('[data-testid="my-cards-list"]').waitFor({ state: "visible", timeout: 15000 });
    await expect(page.locator('[data-testid="workflow-card-TSK00000104"]')).toBeVisible({ timeout: 10000 });
  });

  test("reports page renders for a workflow", async () => {
    await page.goto("/serving/tasks/workflows/WFL00000001/reports");
    await recoverFromViteError(page, page.locator('[data-testid="workflow-reports"]'));
    await page.locator('[data-testid="workflow-reports"]').waitFor({ state: "visible", timeout: 15000 });
    await expect(page.locator('[data-testid="report-overdue-count"]')).toBeVisible({ timeout: 10000 });
  });

  test("add a person to a workflow from the Person page", async () => {
    await openKnownPerson(page, SEED_PEOPLE.DOROTHY);
    await page.locator('[data-testid="add-to-workflow-button"]').click();
    await page.locator('[data-testid="add-to-workflow-select"]').click();
    await page.getByRole("option", { name: "New Visitor Follow-up" }).click();
    await page.locator('[data-testid="add-to-workflow-confirm"]').click();
    await expect(page.locator('[data-testid="add-to-workflow-success"]')).toBeVisible({ timeout: 10000 });
    // Close dialog to avoid blocking subsequent tests.
    await page.locator('[role="dialog"] button').getByText("Close").click();
  });

  test("bulk add people to a workflow from People", async () => {
    await navigateToPeople(page);
    for (const name of [SEED_PEOPLE.DONALD, SEED_PEOPLE.CAROL]) {
      const row = page.locator("table tbody tr").filter({ hasText: name }).first();
      await row.waitFor({ state: "visible", timeout: 10000 });
      await row.getByRole("checkbox").check();
    }
    await page.getByTestId("bulk-actions-button").click();
    await page.getByTestId("bulk-action-add-workflow").click();
    await page.locator('[data-testid="bulk-workflow-select"]').click();
    await page.getByRole("option", { name: "New Visitor Follow-up" }).click();
    await page.locator('[data-testid="bulk-workflow-apply"]').click();
    await expect(page.getByText(/Added 2 people to the workflow/i)).toBeVisible({ timeout: 10000 });
  });

  test("duplicate a workflow copies it with its steps", async () => {
    await gotoWorkflows(page);
    await page.locator('[data-testid="duplicate-workflow-WFL00000001"]').click();
    await expect(page.getByText("New Visitor Follow-up (copy)").first()).toBeVisible({ timeout: 10000 });
  });

  test("create a workflow from a starter template", async () => {
    await gotoWorkflows(page);
    await page.locator('[data-testid="add-workflow-button"]').click();
    await page.locator('[data-testid="add-workflow-template-newVisitor"]').click();
    await expect(page).toHaveURL(/\/serving\/tasks\/workflows\/[\w-]+$/, { timeout: 15000 });
    await recoverFromViteError(page, page.locator('[data-testid="workflow-board"]'));
    await expect(page.locator('[data-testid="workflow-board"]').getByText("Send welcome email").first()).toBeVisible({ timeout: 10000 });
  });

  test("adding a group to a step creates a card per member", async () => {
    await openSeedBoard(page);
    const countLocator = page.locator('[data-testid="step-count-WFS00000001"]');
    const before = parseInt(((await countLocator.innerText()).trim() || "0"), 10);

    await page.locator('[data-testid="add-card-WFS00000001"]').click();
    await page.getByRole("dialog").getByRole("tab", { name: /Group/i }).click();
    const search = page.getByRole("dialog").getByRole("textbox").first();
    const groupButton = page.locator('[data-testid="select-group-button-GRP00000014"]');
    // Group list loads asynchronously, retry until visible.
    await expect(async () => {
      await search.fill("Young Families");
      await search.press("Enter");
      await expect(groupButton).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15000 });
    await groupButton.click();
    // The picker closes before the members fetch + bulk POST fire; navigating away aborts them.
    // Wait for the board's own refetch to show the new cards before reloading.
    await expect(async () => {
      const now = parseInt(((await countLocator.innerText()).trim() || "0"), 10);
      expect(now).toBeGreaterThan(before);
    }).toPass({ timeout: 15000 });

    await openSeedBoard(page);
    const after = parseInt(((await page.locator('[data-testid="step-count-WFS00000001"]').innerText()).trim() || "0"), 10);
    expect(after).toBeGreaterThan(before);
  });

  test("pinned assignment keeps the owner across step changes", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="workflow-card-TSK00000104"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await saveTaskAction(page, "TSK00000104/pin", () => page.getByTestId("card-pin-button").click());
    // Pinned assignment overrides default assignee when moving steps.
    await page.locator('[data-testid="card-step-select"]').click();
    await saveTaskAction(page, "TSK00000104/moveStep", () => page.getByRole("option", { name: "Call" }).click());

    await openSeedBoard(page);
    const moved = page.locator('[data-testid="workflow-column-WFS00000002"] [data-testid="workflow-card-TSK00000104"]');
    await expect(moved).toBeVisible({ timeout: 10000 });
    await expect(moved).toContainText("Demo User");
    await expect(page.locator('[data-testid="card-pinned-TSK00000104"]')).toBeVisible();
  });

  test("skip advances and send back retreats a card", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="workflow-card-TSK00000102"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await saveTaskAction(page, "TSK00000102/skip", () => page.getByTestId("card-skip-button").click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-column-WFS00000002"] [data-testid="workflow-card-TSK00000102"]')).toBeVisible({ timeout: 10000 });

    await page.locator('[data-testid="workflow-card-TSK00000102"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await saveTaskAction(page, "TSK00000102/sendBack", () => page.getByTestId("card-sendback-button").click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-column-WFS00000001"] [data-testid="workflow-card-TSK00000102"]')).toBeVisible({ timeout: 10000 });
  });

  test("bulk complete removes selected cards from the board", async () => {
    await openSeedBoard(page);
    await page.locator('[data-testid="card-select-TSK00000102"]').getByRole("checkbox").check();
    await page.locator('[data-testid="card-select-TSK00000103"]').getByRole("checkbox").check();
    await page.locator('[data-testid="bulk-action-bar"]').waitFor({ state: "visible", timeout: 10000 });
    await saveTaskAction(page, "bulk/complete", () => page.getByTestId("bulk-complete-button").click());
    await openSeedBoard(page);
    await expect(page.locator('[data-testid="workflow-card-TSK00000102"]')).toHaveCount(0, { timeout: 10000 });
    await expect(page.locator('[data-testid="workflow-card-TSK00000103"]')).toHaveCount(0, { timeout: 10000 });
  });

  test("permission tiers are enforced at the API (view / edit-assigned / admin)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    // Log in as the seeded "Workflow Volunteer" — DoingApi/Tasks/View only, person PER00000069.
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "volunteer@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const jwt = body.userChurches?.[0]?.jwt as string;
    expect(jwt).toBeTruthy();
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    // View tier: can load the board.
    const board = await ctx.get(`${API_BASE}/doing/tasks/board/WFL00000001`, auth);
    expect(board.status()).toBe(200);

    // Edit-assigned tier: can act on a card assigned to them (TSK00000105 -> PER00000069)...
    const own = await ctx.post(`${API_BASE}/doing/tasks/TSK00000105/pin`, { ...auth, data: { pinned: true } });
    expect(own.status()).toBe(200);
    // ...but NOT a card assigned to someone else (TSK00000104 -> Demo User).
    const other = await ctx.post(`${API_BASE}/doing/tasks/TSK00000104/pin`, { ...auth, data: { pinned: true } });
    expect(other.status()).toBe(401);

    // Admin tier: managing workflow definitions is denied without Doing/Admin.
    const dup = await ctx.post(`${API_BASE}/doing/workflows/WFL00000001/duplicate`, { ...auth, data: {} });
    expect(dup.status()).toBe(401);

    await ctx.dispose();
  });

  test("the board annotates each step with its conditional routes", async () => {
    await openBoardById(page, "WFL00000003");
    const reached = page.locator('[data-testid="route-annotation-WSR00000001"]');
    await expect(reached).toBeVisible({ timeout: 10000 });
    await expect(reached).toContainText("Reached");
    await expect(reached).toContainText("Scheduled");
    await expect(page.locator('[data-testid="route-annotation-WSR00000002"]')).toContainText("Not Interested");

    await openBoardById(page, "WFL00000002");
    await expect(page.locator('[data-testid="route-annotation-WSR00000003"]')).toBeVisible({ timeout: 10000 });
  });

  test("completing with an outcome routes the card to the target step", async () => {
    await openBoardById(page, "WFL00000003");
    await page.locator('[data-testid="workflow-card-TSK00000106"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="card-outcome-WSR00000001"]').click();
    // The drawer closes after the completion POST. Wait before checking persisted state.
    await expect(page.getByTestId("workflow-card-drawer")).toBeHidden();
    await openBoardById(page, "WFL00000003");
    await expect(page.locator('[data-testid="workflow-column-WFS00000007"] [data-testid="workflow-card-TSK00000106"]')).toBeVisible({ timeout: 10000 });
  });

  test("an outcome with no target step closes the card", async () => {
    await openBoardById(page, "WFL00000003");
    await page.locator('[data-testid="workflow-card-TSK00000107"]').click();
    await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
    await page.locator('[data-testid="card-outcome-WSR00000002"]').click();
    // The drawer closes after the completion POST. Wait before checking persisted state.
    await expect(page.getByTestId("workflow-card-drawer")).toBeHidden();
    await openBoardById(page, "WFL00000003");
    await expect(page.locator('[data-testid="workflow-card-TSK00000107"]')).toHaveCount(0, { timeout: 10000 });
  });

  test("remove card closes a card on an outcome-only step and takes it off My Work", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
    // A card on a step with outcomes only (no plain Complete), assigned to the demo user.
    const added = await (await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000003", stepId: "WFS00000006", associatedWith: { type: "person", id: "PER00000080", label: "Donald Clark" } } })).json();
    const assigned = await ctx.post(`${API_BASE}/doing/tasks/${added.id}/reassign`, { ...auth, data: { assignedToType: "person", assignedToId: "PER00000082", assignedToLabel: "Demo User" } });
    expect(assigned.ok()).toBeTruthy();

    await page.goto("/serving/tasks");
    await recoverFromViteError(page, page.locator('[data-testid="my-cards-list"]'));
    await expect(page.locator(`[data-testid="my-cards-list"] [data-testid="workflow-card-${added.id}"]`)).toBeVisible({ timeout: 15000 });

    await openBoardById(page, "WFL00000003");
    await page.locator(`[data-testid="workflow-card-${added.id}"]`).click();
    const drawer = page.locator('[data-testid="workflow-card-drawer"]');
    await drawer.waitFor({ state: "visible", timeout: 10000 });
    await expect(drawer.locator('[data-testid="card-complete-button"]')).toHaveCount(0);
    await drawer.locator('[data-testid="card-remove-button"]').click();
    const dialog = page.locator('[data-testid="card-remove-confirm"]');
    await dialog.waitFor({ state: "visible", timeout: 10000 });
    await dialog.getByRole("button", { name: "Remove card" }).click();
    await expect(drawer).toHaveCount(0, { timeout: 10000 });
    await expect(page.locator(`[data-testid="workflow-card-${added.id}"]`)).toHaveCount(0, { timeout: 10000 });

    const closed = await (await ctx.get(`${API_BASE}/doing/tasks/${added.id}`, auth)).json();
    expect(closed.status).toBe("Closed");
    expect(JSON.parse(closed.data || "{}").history.map((h: any) => h.message)).toContain("Removed");

    await page.goto("/serving/tasks");
    await recoverFromViteError(page, page.locator('[data-testid="my-cards-list"]'));
    await page.locator('[data-testid="my-cards-list"]').waitFor({ state: "visible", timeout: 15000 });
    await expect(page.locator(`[data-testid="workflow-card-${added.id}"]`)).toHaveCount(0, { timeout: 10000 });
    await ctx.dispose();
  });

  test("a My Work card opens its detail panel with Remove card", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
    const added = await (await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000001", associatedWith: { type: "person", id: "PER00000080", label: "Donald Clark" } } })).json();
    const assigned = await ctx.post(`${API_BASE}/doing/tasks/${added.id}/reassign`, { ...auth, data: { assignedToType: "person", assignedToId: "PER00000082", assignedToLabel: "Demo User" } });
    expect(assigned.ok()).toBeTruthy();

    await page.goto("/serving/tasks");
    await recoverFromViteError(page, page.locator('[data-testid="my-cards-list"]'));
    const myCard = page.locator(`[data-testid="my-cards-list"] [data-testid="workflow-card-${added.id}"]`);
    await expect(myCard).toBeVisible({ timeout: 15000 });

    await myCard.click();
    const drawer = page.locator('[data-testid="workflow-card-drawer"]');
    await expect(drawer).toBeVisible({ timeout: 10000 });
    await expect(page).toHaveURL(/\/serving\/tasks$/);
    await drawer.locator('[data-testid="card-remove-button"]').click();
    const dialog = page.locator('[data-testid="card-remove-confirm"]');
    await dialog.getByRole("button", { name: "Remove card" }).click();
    await expect(drawer).toHaveCount(0, { timeout: 10000 });
    await expect(myCard).toHaveCount(0, { timeout: 10000 });
    await ctx.dispose();
  });

  test("a My Work card on an outcome-only step never offers plain Complete while its routes load", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
    const added = await (await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000003", stepId: "WFS00000006", associatedWith: { type: "person", id: "PER00000080", label: "Donald Clark" } } })).json();
    const assigned = await ctx.post(`${API_BASE}/doing/tasks/${added.id}/reassign`, { ...auth, data: { assignedToType: "person", assignedToId: "PER00000082", assignedToLabel: "Demo User" } });
    expect(assigned.ok()).toBeTruthy();

    await page.goto("/serving/tasks");
    await recoverFromViteError(page, page.locator('[data-testid="my-cards-list"]'));
    const myCard = page.locator(`[data-testid="my-cards-list"] [data-testid="workflow-card-${added.id}"]`);
    await expect(myCard).toBeVisible({ timeout: 15000 });

    // Hold the board request so the drawer opens before its routes arrive.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    const boardPattern = "**/doing/tasks/board/**";
    await page.route(boardPattern, async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await held;
      await route.continue();
    });

    await myCard.click();
    const drawer = page.locator('[data-testid="workflow-card-drawer"]');
    await expect(drawer).toBeVisible({ timeout: 10000 });
    await expect(drawer.locator('[data-testid="card-remove-button"]')).toBeVisible();
    await expect(drawer.locator('[data-testid="card-complete-button"]')).toHaveCount(0);

    release();
    await expect(drawer.locator('[data-testid^="card-outcome-"]').first()).toBeVisible({ timeout: 10000 });
    await expect(drawer.locator('[data-testid="card-complete-button"]')).toHaveCount(0);
    await page.unroute(boardPattern);

    await drawer.locator('[data-testid="card-remove-button"]').click();
    const dialog = page.locator('[data-testid="card-remove-confirm"]');
    await dialog.getByRole("button", { name: "Remove card" }).click();
    await expect(drawer).toHaveCount(0, { timeout: 10000 });
    await expect(myCard).toHaveCount(0, { timeout: 10000 });
    await ctx.dispose();
  });

  test("configure a new outcome from the step editor", async () => {
    await openBoardById(page, "WFL00000003");
    await page.locator('[data-testid="edit-step-WFS00000007"]').click();
    await page.locator('[data-testid="add-outcome-button"]').click();
    await expect(page.locator('[data-testid^="outcome-route-"]').first()).toBeVisible({ timeout: 10000 });
    const label = page.locator('[data-testid^="outcome-label-"] input').first();
    await label.fill("Welcomed");
    await label.blur();
    await openBoardById(page, "WFL00000003");
    await page.locator('[data-testid="edit-step-WFS00000007"]').click();
    await expect(page.locator('[data-testid^="outcome-label-"] input').first()).toHaveValue("Welcomed", { timeout: 10000 });
  });

  test("a cross-workflow outcome hands the card off to another workflow (API)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };

    const done = await ctx.post(`${API_BASE}/doing/tasks/TSK00000108/complete`, { ...auth, data: { routeId: "WSR00000004" } });
    expect(done.status()).toBe(200);
    expect((await done.json()).status).toBe("Closed");

    const board1 = await (await ctx.get(`${API_BASE}/doing/tasks/board/WFL00000001`, auth)).json();
    expect((board1.cards || []).some((c: any) => c.id === "TSK00000108")).toBeFalsy();

    // PER6 doesn't match personMatch route, so card stays on first step.
    const board2 = await (await ctx.get(`${API_BASE}/doing/tasks/board/WFL00000002`, auth)).json();
    const handed = (board2.cards || []).find((c: any) => c.associatedWithId === "PER00000006" && c.title === "Handoff Tester");
    expect(handed).toBeTruthy();
    expect(handed.stepId).toBe("WFS00000004");

    await ctx.post(`${API_BASE}/doing/tasks/${handed.id}/complete`, { ...auth, data: {} });
    await ctx.dispose();
  });

  test("cards stay out of plain-task surfaces and the generic save endpoint (API)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };

    // Generic task endpoint rejects workflow cards.
    const blocked = await ctx.post(`${API_BASE}/doing/tasks`, { ...auth, data: [{ title: "Sneaky card", status: "Open", workflowId: "WFL00000001", stepId: "WFS00000001" }] });
    expect(blocked.status()).toBe(400);

    // Plain task list excludes workflow cards.
    const list = await ctx.get(`${API_BASE}/doing/tasks`, auth);
    expect(list.status()).toBe(200);
    const tasks = await list.json();
    expect(Array.isArray(tasks)).toBeTruthy();
    expect((tasks as any[]).some((t) => t.workflowId)).toBeFalsy();

    await ctx.dispose();
  });

  test("a manual send-back does not re-trigger the target step onEnter route (API)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const auth = { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };

    // John Smith matches personMatch route and auto-advances.
    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000002", stepId: "WFS00000004", associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    const card = await added.json();
    expect(card.stepId).toBe("WFS00000005");

    // Manual send-back suppresses onEnter route re-trigger.
    const back = await ctx.post(`${API_BASE}/doing/tasks/${card.id}/sendBack`, { ...auth, data: {} });
    expect(back.status()).toBe(200);
    expect((await back.json()).stepId).toBe("WFS00000004");

    await ctx.post(`${API_BASE}/doing/tasks/${card.id}/complete`, { ...auth, data: {} });
    await ctx.dispose();
  });

  test("a personMatch route auto-advances a matching card on entry (API)", async () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    const ctx = await request.newContext();
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    const jwt = uc?.jwt as string;
    expect(jwt).toBeTruthy();
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const matchRes = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000002", stepId: "WFS00000004", associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(matchRes.status()).toBe(200);
    expect((await matchRes.json()).stepId).toBe("WFS00000005");

    const noMatchRes = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: "WFL00000002", stepId: "WFS00000004", associatedWith: { type: "person", id: "PER00000006", label: "Robert Johnson" } } });
    expect(noMatchRes.status()).toBe(200);
    expect((await noMatchRes.json()).stepId).toBe("WFS00000004");

    await ctx.dispose();
  });

  const API_BASE = process.env.API_BASE || "http://localhost:8084";
  async function apiAuth(ctx: any) {
    const loginRes = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    return { headers: { Authorization: "Bearer " + (uc?.jwt as string) } };
  }
  // Build workflow with optional onEnter route so Auto step acts as pass-through.
  async function buildActionWorkflow(ctx: any, auth: any, actions: { actionType: string; config: any }[], routeAutoToDone = false) {
    const wfRes = await ctx.post(`${API_BASE}/doing/workflows`, { ...auth, data: [{ name: "Zacchaeus Action WF", active: true }] });
    const wf = (await wfRes.json())[0];
    const stepRes = await ctx.post(`${API_BASE}/doing/workflowSteps`, {
      ...auth,
      data: [
        { workflowId: wf.id, name: "Greet", sort: 1 },
        { workflowId: wf.id, name: "Auto", sort: 2 },
        { workflowId: wf.id, name: "Done", sort: 3 }
      ]
    });
    const steps = await stepRes.json();
    const auto = steps.find((s: any) => s.name === "Auto");
    const done = steps.find((s: any) => s.name === "Done");
    if (actions.length) {
      await ctx.post(`${API_BASE}/doing/workflowStepActions`, { ...auth, data: actions.map((a, i) => ({ stepId: auto.id, sort: i + 1, actionType: a.actionType, config: JSON.stringify(a.config) })) });
    }
    if (routeAutoToDone) {
      await ctx.post(`${API_BASE}/doing/workflowStepRoutes`, { ...auth, data: [{ workflowId: wf.id, stepId: auto.id, trigger: "onEnter", kind: "always", sort: 1, targetStepId: done.id }] });
    }
    return { wf, auto, done };
  }

  test("a card entering a step runs its on-enter action and rests there (API)", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, [{ actionType: "addNote", config: { note: "Zacchaeus note" } }]);

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(added.status()).toBe(200);
    const card = await added.json();
    expect(card.stepId).toBe(auto.id); // rests on the step for a human
    expect(JSON.parse(card.data || "{}").history?.some((h: any) => h.message === "Note: Zacchaeus note")).toBeTruthy();

    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("on-enter actions run and the card advances when an onEnter always route is set (API)", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto, done } = await buildActionWorkflow(ctx, auth, [{ actionType: "addNote", config: { note: "passing through" } }], true);

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(added.status()).toBe(200);
    const card = await added.json();
    expect(card.stepId).toBe(done.id); // the always route advanced it after the action ran
    expect(JSON.parse(card.data || "{}").history?.some((h: any) => h.message === "Note: passing through")).toBeTruthy();

    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("a delay action parks the card on the step (API)", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, [{ actionType: "delay", config: { days: 3 } }]);

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(added.status()).toBe(200);
    const card = await added.json();
    expect(card.stepId).toBe(auto.id); // parked, waiting on the delay
    expect(card.snoozedUntil).toBeTruthy();

    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("a step's select-all checkbox selects every card in it for the bulk bar", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf } = await buildActionWorkflow(ctx, auth, []);
    const steps = await (await ctx.get(`${API_BASE}/doing/workflowSteps/workflow/${wf.id}`, auth)).json();
    const greet = steps.find((s: any) => s.name === "Greet");
    for (const p of [{ id: "PER00000001", label: "John Smith" }, { id: "PER00000005", label: "Patricia Brown" }, { id: "PER00000006", label: "Robert Johnson" }]) {
      const res = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: greet.id, associatedWith: { type: "person", ...p } } });
      expect(res.status()).toBe(200);
    }

    try {
      await openBoardById(page, wf.id);
      const column = page.locator(`[data-testid="workflow-column-${greet.id}"]`);
      await expect(column.locator('[data-testid^="workflow-card-"]')).toHaveCount(3, { timeout: 10000 });
      const selectAll = page.locator(`[data-testid="select-all-${greet.id}"]`).getByRole("checkbox");
      await selectAll.check();
      await expect(page.locator('[data-testid="bulk-action-bar"]')).toContainText("3 selected", { timeout: 10000 });
      await expect(column.locator('[data-testid^="card-select-"]').getByRole("checkbox", { checked: false })).toHaveCount(0);

      // Unticking one card leaves the header partly checked; ticking it again clears the whole step.
      await column.locator('[data-testid^="card-select-"]').first().getByRole("checkbox").uncheck();
      await expect(page.locator('[data-testid="bulk-action-bar"]')).toContainText("2 selected");
      await expect(page.locator(`[data-testid="select-all-${greet.id}"]`)).toHaveClass(/MuiCheckbox-indeterminate/);
      await selectAll.check();
      await expect(page.locator('[data-testid="bulk-action-bar"]')).toContainText("3 selected");
      await selectAll.uncheck();
      await expect(page.locator('[data-testid="bulk-action-bar"]')).toHaveCount(0);
    } finally {
      await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
      await ctx.dispose();
    }
  });

  test("a card's activity shows when each entry happened", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, [{ actionType: "addNote", config: { note: "Zacchaeus dated note" } }]);
    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    const card = await added.json();

    try {
      await openBoardById(page, wf.id);
      await page.locator(`[data-testid="workflow-card-${card.id}"]`).click();
      await page.locator('[data-testid="workflow-card-drawer"]').waitFor({ state: "visible", timeout: 10000 });
      const entry = page.locator('[data-testid="history-entry-0"]');
      await expect(entry).toContainText("Note: Zacchaeus dated note");
      await expect(entry.locator('[data-testid="history-date-0"]')).toHaveText(/\d{1,2}:\d{2}/);
    } finally {
      await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
      await ctx.dispose();
    }
  });

  test("every step renders as a column with an automated-actions badge (no connector)", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, [{ actionType: "addNote", config: { note: "x" } }]);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    await expect(page.locator(`[data-testid="workflow-column-${auto.id}"]`)).toBeVisible({ timeout: 10000 });
    await expect(page.locator(`[data-testid="step-actions-${auto.id}"]`)).toBeVisible();
    await expect(page.locator(`[data-testid="workflow-connector-${auto.id}"]`)).toHaveCount(0);

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  test("configure a Send Text action from the step editor", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Text" }).click();
    const message = page.locator('[data-testid="action-text-message-0"] textarea').first();
    await message.fill("Hi {{firstName}}, welcome to {{churchName}}!");
    await expect(page.getByText("44/1600")).toBeVisible();
    const saved = page.waitForResponse((r) => r.url().includes("/workflowStepActions") && r.request().method() === "POST");
    await page.locator('[data-testid="step-save-button"]').click();
    expect((await saved).status()).toBe(200);

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await expect(page.locator('[data-testid="action-type-0"]')).toContainText("Send Text", { timeout: 10000 });
    await expect(page.locator('[data-testid="action-text-message-0"] textarea').first()).toHaveValue("Hi {{firstName}}, welcome to {{churchName}}!");

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  test("clicking a merge field chip inserts it into the Send Text message", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route("**/workflowStepActions/step/" + auto.id, async route => {
      await gate;
      await route.continue();
    }, { times: 1 });
    try {
      await page.getByTestId("edit-step-" + auto.id).click();
      await expect(page.getByTestId("add-action-button")).toBeDisabled();
    } finally {
      release();
    }
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Text" }).click();
    const message = page.locator('[data-testid="action-text-message-0"] textarea').first();
    await message.fill("Hi ");
    const chips = page.locator('[data-testid="action-text-merge-fields-0"]');
    await chips.getByText("First Name", { exact: true }).click();
    await expect(message).toHaveValue("Hi {{firstName}}");
    await page.keyboard.type(", welcome to ");
    await chips.getByText("Church Name", { exact: true }).click();
    await expect(message).toHaveValue("Hi {{firstName}}, welcome to {{churchName}}");

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  // ChurchAppsSupport#1486: a workflow text can thank a donor for the gift that started it.
  test("the Send Text action offers the gift merge fields", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Text" }).click();
    const message = page.locator('[data-testid="action-text-message-0"] textarea').first();
    await message.fill("Thanks for ");
    const chips = page.locator('[data-testid="action-text-merge-fields-0"]');
    await chips.getByText("Amount", { exact: true }).click();
    await page.keyboard.type(" on ");
    await chips.getByText("Gift Date", { exact: true }).click();
    await expect(message).toHaveValue("Thanks for {{amount}} on {{giftDate}}");
    await expect(chips.getByText("Receipt", { exact: true })).toBeVisible();
    await expect(page.locator('[data-testid="action-text-gift-hint-0"]')).toHaveText("Amount, Gift Date, Fund and Receipt fill in only when the workflow was started by a Donation trigger.");

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  // ChurchAppsSupport#1641: a workflow text can quote the person's donor number.
  test("the Send Text action offers the Donor Number merge field", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Text" }).click();
    const message = page.locator('[data-testid="action-text-message-0"] textarea').first();
    await message.fill("Donor #");
    const chips = page.locator('[data-testid="action-text-merge-fields-0"]');
    await chips.getByText("Donor Number", { exact: true }).click();
    await expect(message).toHaveValue("Donor #{{donorNumber}}");

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  // ChurchAppsSupport#1758: a birthday greeting can reach a family member with no email or phone through the head of household.
  test("Send Email and Send Text actions can fall back to the head of household", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.dispose();

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Email" }).click();
    const emailFallback = page.locator('[data-testid="action-fallback-head-0"] input');
    await expect(page.getByLabel("If the person has no email or mobile phone, send to the head of household")).not.toBeChecked();
    await emailFallback.check();
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-1"]').click();
    await page.getByRole("option", { name: "Send Text" }).click();
    await page.locator('[data-testid="action-text-message-1"] textarea').first().fill("Happy birthday, {{firstName}}!");
    await expect(page.locator('[data-testid="action-fallback-head-1"] input')).not.toBeChecked();
    const saved = page.waitForResponse((r) => r.url().includes("/workflowStepActions") && r.request().method() === "POST");
    await page.locator('[data-testid="step-save-button"]').click();
    expect((await saved).status()).toBe(200);

    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await expect(page.locator('[data-testid="action-type-0"]')).toContainText("Send Email", { timeout: 10000 });
    await expect(page.locator('[data-testid="action-fallback-head-0"] input')).toBeChecked();
    await expect(page.locator('[data-testid="action-fallback-head-1"] input')).not.toBeChecked();

    const cleanup = await request.newContext();
    const auth2 = await apiAuth(cleanup);
    await cleanup.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth2);
    await cleanup.dispose();
  });

  test("a text for a child with no email or phone goes to the head of household when the action opts in (API)", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    // Michael Smith (PER00000005) has no email or mobile phone; John Smith is head of the household.
    const { wf, auto } = await buildActionWorkflow(ctx, auth, [{ actionType: "sendText", config: { message: "Happy birthday, {{firstName}}!", fallbackToHead: true } }]);

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000005", label: "Michael Smith" } } });
    expect(added.status()).toBe(200);
    const history: string[] = (JSON.parse((await added.json()).data || "{}").history || []).map((h: { message: string }) => h.message);
    expect(history).not.toContain("Text skipped: no mobile phone");
    expect(history.some((m) => m === "Text sent to head of household (John Smith)" || m.startsWith("Action sendText failed:"))).toBeTruthy();

    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  // ChurchAppsSupport#1440: the Send Text action can start from a saved text template, like Mass Texting.
  test("a Send Text action can start from a text template and stay editable", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const name = "ZACCHAEUS Text Template " + Date.now().toString().slice(-6);
    const body = "Hi {{firstName}}, glad you visited {{churchName}}.";
    const [tpl] = await (await ctx.post(`${API_BASE}/messaging/emailTemplates`, { ...auth, data: [{ churchId: "CHU00000001", name, subject: "", htmlContent: body, category: "Text" }] })).json();
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    try {
      await openBoardById(page, wf.id);
      await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
      await page.locator('[data-testid="add-action-button"]').click();
      await page.locator('[data-testid="action-type-0"]').click();
      await page.getByRole("option", { name: "Send Text" }).click();
      await page.locator('[data-testid="action-text-template-0"]').click();
      await page.getByRole("option", { name }).click();
      const message = page.locator('[data-testid="action-text-message-0"] textarea').first();
      await expect(message).toHaveValue(body);
      await message.press("End");
      await page.keyboard.type(" See you Sunday!");
      await expect(message).toHaveValue(body + " See you Sunday!");
      const saved = page.waitForResponse((r) => r.url().includes("/workflowStepActions") && r.request().method() === "POST");
      await page.locator('[data-testid="step-save-button"]').click();
      expect((await saved).status()).toBe(200);
      const actions = await (await ctx.get(`${API_BASE}/doing/workflowStepActions/step/${auto.id}`, auth)).json();
      expect(JSON.parse(actions[0].config)).toEqual({ message: body + " See you Sunday!" });
    } finally {
      await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
      await ctx.delete(`${API_BASE}/messaging/emailTemplates/CHU00000001/${tpl.id}`, auth);
      await ctx.dispose();
    }
  });

  // Opens the step editor for the Auto step of a fresh action workflow.
  async function openAutoStepEditor(ctx: any, auth: any) {
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await expect(page.locator('[data-testid="add-action-button"]')).toBeVisible({ timeout: 10000 });
    return { wf, auto };
  }

  async function addSendEmailAction() {
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Send Email" }).click();
  }

  test("the step's Save also saves a newly added action", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await openAutoStepEditor(ctx, auth);
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-days-0"] input').fill("3");
    await page.locator('[data-testid="step-save-button"]').click();
    await expect(page.locator('[data-testid="step-save-button"]')).toHaveCount(0, { timeout: 10000 });

    const actions = await (await ctx.get(`${API_BASE}/doing/workflowStepActions/step/${auto.id}`, auth)).json();
    expect(actions.map((a: any) => a.actionType)).toEqual(["delay"]);
    expect(JSON.parse(actions[0].config).days).toBe(3);
    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("clearing a step's due days saves it as no due date", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await buildActionWorkflow(ctx, auth, []);
    await ctx.post(`${API_BASE}/doing/workflowSteps`, { ...auth, data: [{ ...auto, expectedResponseDays: 3 }] });
    await openBoardById(page, wf.id);
    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    const dueDays = page.locator('[data-testid="step-due-days-input"] input');
    await expect(dueDays).toHaveValue("3", { timeout: 10000 });
    await dueDays.fill("");
    await page.locator('[data-testid="step-save-button"]').click();
    await expect(page.locator('[data-testid="step-save-button"]')).toHaveCount(0, { timeout: 10000 });

    await page.locator(`[data-testid="edit-step-${auto.id}"]`).click();
    await expect(page.locator('[data-testid="step-due-days-input"] input')).toHaveValue("", { timeout: 10000 });
    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("configure a Notify Person action with a staff person and message", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    const { wf, auto } = await openAutoStepEditor(ctx, auth);
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Notify Person" }).click();
    await expect(page.getByText("They get an email and a B1 notification")).toBeVisible();
    await page.locator('[data-testid="action-notify-pick-0"]').click();
    const dialog = page.getByRole("dialog").filter({ has: page.locator('input[name="personAddText"]') });
    await dialog.locator('input[name="personAddText"]').fill(SEED_PEOPLE.DONALD);
    await dialog.locator('input[name="personAddText"]').press("Enter");
    await personAddButton(dialog, SEED_PEOPLE.DONALD).click();
    await expect(page.locator('[data-testid="action-notify-person-0"]')).toHaveText(/^(Mr\. )?Donald Clark$/, { timeout: 10000 });
    await page.locator('[data-testid="action-notify-message-0"] textarea').first().fill("Lapsed giver, please call");
    await page.locator('[data-testid="step-save-button"]').click();
    await expect(page.locator('[data-testid="step-save-button"]')).toHaveCount(0, { timeout: 10000 });

    const actions = await (await ctx.get(`${API_BASE}/doing/workflowStepActions/step/${auto.id}`, auth)).json();
    expect(actions.map((a: any) => a.actionType)).toEqual(["notifyPerson"]);
    const config = JSON.parse(actions[0].config);
    expect(config.personLabel).toMatch(/^(Mr\. )?Donald Clark$/);
    expect(config.personId).toBeTruthy();
    expect(config.message).toBe("Lapsed giver, please call");

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(added.status()).toBe(200);
    const card = await added.json();
    expect(JSON.parse(card.data || "{}").history?.some((h: any) => /^Notified (Mr\. )?Donald Clark$/.test(h.message))).toBeTruthy();

    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("a Record Attendance action marks the card's person present for the service under way", async () => {
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    // A group whose service time is always under way: open all week from Sunday 00:00.
    const group = (await (await ctx.post(`${API_BASE}/membership/groups`, { ...auth, data: [{ name: "Zacchaeus Night Service", categoryName: "Worship", trackAttendance: true }] })).json())[0];
    const service = (await (await ctx.get(`${API_BASE}/attendance/services`, auth)).json())[0];
    const serviceTime = (await (await ctx.post(`${API_BASE}/attendance/servicetimes`, { ...auth, data: [{ serviceId: service.id, name: "Zacchaeus 6:30pm", dayOfWeek: 0, startTime: "00:00", endTime: "23:59", checkinCloseMinutes: 7 * 24 * 60 }] })).json())[0];
    const link = (await (await ctx.post(`${API_BASE}/attendance/groupservicetimes`, { ...auth, data: [{ groupId: group.id, serviceTimeId: serviceTime.id }] })).json())[0];

    const { wf, auto } = await openAutoStepEditor(ctx, auth);
    await page.locator('[data-testid="add-action-button"]').click();
    await page.locator('[data-testid="action-type-0"]').click();
    await page.getByRole("option", { name: "Record Attendance" }).click();
    await expect(page.getByText("Marks the person present for this group's service time that is in progress")).toBeVisible();
    await page.locator('[data-testid="action-group-pick-0"]').click();
    const dialog = page.getByRole("dialog").filter({ hasText: "Select a Person or Group" });
    await dialog.getByRole("tab", { name: "Group" }).click();
    await dialog.locator(`[data-testid="select-group-button-${group.id}"]`).click();
    await expect(page.getByText("Zacchaeus Night Service")).toBeVisible({ timeout: 10000 });
    await page.locator('[data-testid="step-save-button"]').click();
    await expect(page.locator('[data-testid="step-save-button"]')).toHaveCount(0, { timeout: 10000 });

    const actions = await (await ctx.get(`${API_BASE}/doing/workflowStepActions/step/${auto.id}`, auth)).json();
    expect(actions.map((a: any) => a.actionType)).toEqual(["recordAttendance"]);
    expect(JSON.parse(actions[0].config)).toMatchObject({ groupId: group.id, groupLabel: "Zacchaeus Night Service" });

    const added = await ctx.post(`${API_BASE}/doing/tasks/addToWorkflow`, { ...auth, data: { workflowId: wf.id, stepId: auto.id, associatedWith: { type: "person", id: "PER00000001", label: "John Smith" } } });
    expect(added.status()).toBe(200);
    const card = await added.json();
    expect(JSON.parse(card.data || "{}").history?.some((h: any) => h.message === "Attendance recorded: Zacchaeus Night Service")).toBeTruthy();
    const visits = await (await ctx.get(`${API_BASE}/attendance/visits?personId=PER00000001`, auth)).json();
    const visit = visits.find((v: any) => v.groupId === group.id && v.serviceId === service.id);
    expect(visit).toBeTruthy();

    await ctx.delete(`${API_BASE}/attendance/visits/${visit.id}`, auth);
    await ctx.delete(`${API_BASE}/attendance/groupservicetimes/${link.id}`, auth);
    await ctx.delete(`${API_BASE}/attendance/servicetimes/${serviceTime.id}`, auth);
    await ctx.delete(`${API_BASE}/membership/groups/${group.id}`, auth);
    await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    await ctx.dispose();
  });

  test("the Send Email action warns when the church's email isn't approved", async () => {
    await page.route("**/emailTemplates/sendStatus", (route) => route.fulfill({ json: { approved: false, paused: false, remaining: 0, requested: false } }));
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    try {
      const { wf } = await openAutoStepEditor(ctx, auth);
      await addSendEmailAction();
      await expect(page.locator('[data-testid="action-email-not-approved-0"]')).toBeVisible({ timeout: 10000 });
      await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    } finally {
      await page.unroute("**/emailTemplates/sendStatus");
      await ctx.dispose();
    }
  });

  test("the Send Email action warns when the church's email is paused", async () => {
    await page.route("**/emailTemplates/sendStatus", (route) => route.fulfill({ json: { approved: true, paused: true, remaining: 0, requested: false } }));
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    try {
      const { wf } = await openAutoStepEditor(ctx, auth);
      await addSendEmailAction();
      await expect(page.locator('[data-testid="action-email-paused-0"]')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="action-email-not-approved-0"]')).toHaveCount(0);
      await ctx.delete(`${API_BASE}/doing/workflows/${wf.id}`, auth);
    } finally {
      await page.unroute("**/emailTemplates/sendStatus");
      await ctx.dispose();
    }
  });

  test("creating from a template shows a busy state so it can't be picked twice", async () => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/workflows/fromTemplate", async (route) => { await held; await route.continue(); });
    try {
      await gotoWorkflows(page);
      await page.locator('[data-testid="add-workflow-button"]').click();
      await page.locator('[data-testid="add-workflow-template-newVisitor"]').click();
      await expect(page.locator('[data-testid="add-workflow-button"]')).toBeDisabled();
      release();
      await expect(page).toHaveURL(/\/serving\/tasks\/workflows\/[\w-]+$/, { timeout: 15000 });
    } finally {
      release();
      await page.unroute("**/workflows/fromTemplate");
    }
    const id = page.url().split("/").pop();
    const ctx = await request.newContext();
    const auth = await apiAuth(ctx);
    await ctx.delete(`${API_BASE}/doing/workflows/${id}`, auth);
    await ctx.dispose();
  });

  test("a failed template pick shows an error and re-enables Add Workflow", async () => {
    await page.route("**/workflows/fromTemplate", (route) => (route.request().method() === "POST" ? route.fulfill({ status: 500, json: { error: "boom" } }) : route.continue()));
    try {
      await gotoWorkflows(page);
      await page.locator('[data-testid="add-workflow-button"]').click();
      await page.locator('[data-testid="add-workflow-template-newVisitor"]').click();
      await expect(page.locator('[data-testid="workflow-template-error"]')).toBeVisible({ timeout: 10000 });
      await expect(page).toHaveURL(/\/serving\/tasks\/workflows$/);
      await expect(page.locator('[data-testid="add-workflow-button"]')).toBeEnabled();
    } finally {
      await page.unroute("**/workflows/fromTemplate");
    }
  });
});
