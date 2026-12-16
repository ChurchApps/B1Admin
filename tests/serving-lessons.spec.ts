import type { Page } from "@playwright/test";
import { servingTest as test, expect } from "./helpers/test-fixtures";
import { dismissSendInviteIfPresent, editIconButton, recoverFromViteError, confirmDelete, personAddButton } from "./helpers/fixtures";
import { login } from "./helpers/auth";
import { navigateToServing } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";

// "Apollos" names are private to this spec; retries would create duplicate tabs.
test.describe.serial("Serving Management - Lessons", () => {
  test.describe.configure({ retries: 0 });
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

  // Setup ends on /groups; navigate back to /serving/plans if needed.
  test.beforeEach(async () => {
    await dismissSendInviteIfPresent(page, 500);
    // Recover from Vite's "Failed to fetch dynamically imported module" error
    // boundary (stale chunk after HMR) by reloading.
    const viteError = page.locator("text=Failed to fetch dynamically imported module");
    if (await viteError.isVisible({ timeout: 200 }).catch(() => false)) {
      await page.reload();
    }
    // Detail pages live at /serving/plans/<id> (exact match to avoid false positives).
    if (!/^\/serving\/plans\/?$/.test(new URL(page.url()).pathname)) {
      await page.goto("/serving/plans");
      await page.waitForURL(/\/serving\/plans/, { timeout: 15000 });
    }
    // Groups query can take >10s under load.
    await page.locator('[role="tab"]').first().waitFor({ state: "visible", timeout: 15000 }).catch(() => { });
  });

  test.describe("Setup", () => {
    test("should create Apollos Ministry, Plans, and Team", async () => {
      const addMinistry = page.locator("button").getByText("Add Ministry");
      await addMinistry.click();
      await page.locator('[name="name"]').fill("Apollos Ministry");
      await page.locator("button").getByText("Add").first().click();
      const verifiedMin = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await expect(verifiedMin).toHaveCount(1, { timeout: 10000 });

      await verifiedMin.click();
      const createPlanType = page.locator("button").getByText("Create Plan Type");
      await expect(createPlanType).toBeVisible({ timeout: 10000 });
      await createPlanType.click();
      await page.locator('[name="name"]').fill("Apollos Plans");
      await page.locator("button").getByText("Save").click();
      await expect(page.locator("a").getByText("Apollos Plans")).toHaveCount(1, { timeout: 10000 });

      const addTeamBtn = page.locator('[data-testid="add-team-button"]');
      await expect(addTeamBtn).toBeVisible({ timeout: 10000 });
      await addTeamBtn.click();
      await page.locator('[name="name"]').fill("Apollos Team");
      await page.getByRole("button", { name: "Add", exact: true }).click();
      const teamLink = page.locator("a").getByText("Apollos Team");
      await expect(teamLink).toHaveCount(1, { timeout: 10000 });

      // Add Dorothy Jackson for position-assignment test.
      await teamLink.click();
      await expect(page).toHaveURL(/\/groups\/[^/]+/);
      const personSearch = page.locator('[name="personAddText"]');
      await expect(personSearch).toBeVisible({ timeout: 10000 });
      await personSearch.fill("Dorothy");
      await page.locator('[data-testid="search-button"]').click();
      // Icon-only buttons; text "Add" would substring-match "Add a New Person".
      const addPerson = personAddButton(page, "Dorothy Jackson");
      await expect(addPerson).toBeVisible({ timeout: 10000 });
      await addPerson.click();
      // SendInviteDialog opens for email addresses; dismiss before next test.
      await dismissSendInviteIfPresent(page);
      await expect(page.locator('[id="groupMembersBox"] a').getByText("Dorothy Jackson")).toHaveCount(1, { timeout: 10000 });
    });
  });

  test.describe("Lesson Plans", () => {
    // Use regular Plan flow (Schedule Lesson requires LessonsApi, not in local stack).
    test("should add lesson plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const addBtn = page.locator('[data-testid="add-plan-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const planName = page.locator('[name="name"]');
      await expect(planName).toBeVisible({ timeout: 10000 });
      await planName.fill("Mar 1, 2030");
      const date = page.locator('[id="serviceDate"]');
      await date.fill("2030-03-01");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedPlan = page.locator("a").getByText("Mar 1, 2030");
      await expect(verifiedPlan).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit lesson plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const editBtn = page.getByRole("button", { name: "Edit", exact: true }).last();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const date = page.locator('[id="name"]');
      await expect(date).toBeVisible({ timeout: 10000 });
      await date.fill("Zacchaeus Lesson");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const verifiedEdit = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(verifiedEdit).toHaveCount(1, { timeout: 10000 });
    });
  });

  test.describe("Positions", () => {
    test("should add position to lesson", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      // Vite may serve stale PlanPage chunk on transition; recover from error boundary.
      await recoverFromViteError(page, lesson);
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-team-link").click();
      const addBtn = page.locator('[data-testid="add-position-button"]');
      // Retry click+recover until addBtn appears (stale chunk on second pass).
      for (let i = 0; i < 3; i++) {
        await recoverFromViteError(page, addBtn);
        if (await addBtn.isVisible({ timeout: 1000 }).catch(() => false)) break;
        await page.reload();
        await page.waitForLoadState("domcontentloaded").catch(() => { });
      }
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const name = page.locator('[name="name"]');
      await name.fill("Zacchaeus Assignment");
      const volunteerGroup = page.locator('[role="combobox"]').last();
      await volunteerGroup.click();
      const zebedeeTeam = page.locator("li").getByText("Apollos Team");
      await zebedeeTeam.click();
      const saveBtn = page.locator("button").getByText("Save").last();
      await saveBtn.click();
      const verifiedPosition = page.locator("td button").getByText("Zacchaeus Assignment");
      await expect(verifiedPosition).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit lesson position", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-team-link").click();

      const assignment = page.locator("td button").getByText("Zacchaeus Assignment");
      await expect(assignment).toBeVisible({ timeout: 10000 });
      await assignment.click();
      const name = page.locator('[name="name"]');
      await name.fill("Zebedee Assignment");
      const saveBtn = page.locator("button").getByText("Save").last();
      await saveBtn.click();
      const verifiedEdit = page.locator("td button").getByText("Zebedee Assignment");
      await expect(verifiedEdit).toHaveCount(1, { timeout: 10000 });
    });

    test("should assign person to lesson position", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-team-link").click();

      const assignment = page.locator("td button").getByText("1 Person Needed");
      await expect(assignment).toBeVisible({ timeout: 10000 });
      await assignment.click();
      const person = page.locator("td button").getByText("Dorothy Jackson");
      await person.click();
      const verifiedAddition = page.locator("td button").getByText("Dorothy Jackson");
      await expect(verifiedAddition).toHaveCount(1, { timeout: 10000 });
    });

    // Position delete deferred: Time form's "Needed Teams" populated from positions.
  });

  test.describe("Times", () => {
    test("should add time to lesson", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();

      const addBtn = page.locator('[data-testid="add-time-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const name = page.locator('[name="displayName"]');
      await name.fill("Zacchaeus Service");
      const team = page.locator('[type="checkbox"]');
      await team.click();
      const saveBtn = page.locator("button").getByText("Save").last();
      await saveBtn.click();
      const verifiedTime = page.locator("td button").getByText("Zacchaeus Service");
      await expect(verifiedTime).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit lesson time", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();

      const time = page.locator("td button").getByText("Zacchaeus Service");
      await expect(time).toBeVisible({ timeout: 10000 });
      await time.click();
      const name = page.locator('[name="displayName"]');
      await name.fill("Zebedee Service");
      const saveBtn = page.locator("button").getByText("Save").last();
      await saveBtn.click();
      const verifiedEdit = page.locator("td button").getByText("Zebedee Service");
      await expect(verifiedEdit).toHaveCount(1, { timeout: 10000 });
    });

    test("should delete lesson time", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();

      const time = page.locator("td button").getByText("Zebedee Service");
      await expect(time).toBeVisible({ timeout: 10000 });
      await time.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);
      await expect(time).toHaveCount(0, { timeout: 10000 });
    });
  });

  test.describe("Service Order", () => {
    test("should add section to service order", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      const addBtn = page.locator("button").getByText("Add Section");
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const name = page.locator('[id="label"]');
      await name.fill("Zacchaeus Section");
      const saveBtn = page.getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      const verifiedSection = page.locator("div span").getByText("Zacchaeus Section");
      await expect(verifiedSection).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit service order section", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      const editBtn = editIconButton(page).last();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const name = page.locator('[id="label"]');
      await name.fill("Zebedee Section");
      const saveBtn = page.getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      const verifiedSection = page.locator("div span").getByText("Zebedee Section");
      await expect(verifiedSection).toHaveCount(1, { timeout: 10000 });
    });

    test("should add song to service order", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      // "Add Item" on the section row opens a menu with Song/Item/Lesson Action/Add-On options.
      const addBtn = page.getByRole("button", { name: "Add Item" }).first();
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const song = page.locator("li").getByText("Song");
      await song.click();
      const searchBar = page.locator('[name="searchText"]');
      await searchBar.fill("Amazing");
      const searchBtn = page.locator('[data-testid="song-search-button"]');
      await searchBtn.click();
      const keySelect = page.getByRole("button", { name: /Traditional key/ });
      await expect(keySelect).toBeVisible({ timeout: 10000 });
      await keySelect.click();
      // The song is rendered as a draggable row in the service order list.
      const verifiedSong = page.getByText("Amazing Grace").first();
      await expect(verifiedSong).toBeVisible({ timeout: 10000 });
    });

    test("should add item to service order", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      // Section "Add Item" opens menu with Song/Item/Lesson Action/Add-On options.
      const addBtn = page.getByRole("button", { name: "Add Item" }).first();
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const item = page.getByRole("menuitem", { name: "Item", exact: true });
      await item.click();
      const name = page.locator('[name="label"]');
      await name.fill("Zacchaeus Item");
      const minutes = page.locator('[name="minutes"]');
      await minutes.fill("5");
      const saveBtn = page.getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      const verifiedItem = page.getByText("Zacchaeus Item").first();
      await expect(verifiedItem).toBeVisible({ timeout: 10000 });
    });

    test("should edit service order item", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      const editBtn = editIconButton(page).last();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const name = page.locator('[name="label"]');
      await name.fill("Zebedee Item");
      const saveBtn = page.getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      const verifiedEdit = page.locator("div").getByText("Zebedee Item");
      await expect(verifiedEdit).toHaveCount(1, { timeout: 10000 });
    });

    test("should duplicate service order item directly below the original", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      // Rows at this point in the chain: [Amazing Grace, Zebedee Item].
      const rows = page.locator(".planItem");
      await expect(rows).toHaveCount(2, { timeout: 10000 });
      const duplicateBtn = page.locator('button:has(svg[data-testid="ContentCopyIcon"])').first();
      await duplicateBtn.click();
      // The copy must land directly below the original, not at the end.
      await expect(rows).toHaveCount(3, { timeout: 10000 });
      await expect(rows.nth(0)).toContainText("Amazing Grace");
      await expect(rows.nth(1)).toContainText("Amazing Grace");
      await expect(rows.nth(2)).toContainText("Zebedee Item");
    });

    test("should duplicate item from the edit dialog", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      // Zebedee Item is the last row; its edit icon is the last on the page.
      const editBtn = editIconButton(page).last();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      // Row hover icons share the "Duplicate" label; scope to the dialog.
      const duplicateBtn = page.getByRole("dialog").getByRole("button", { name: "Duplicate" });
      await expect(duplicateBtn).toBeVisible({ timeout: 10000 });
      await duplicateBtn.click();
      const rows = page.locator(".planItem");
      await expect(rows).toHaveCount(4, { timeout: 10000 });
      await expect(rows.nth(2)).toContainText("Zebedee Item");
      await expect(rows.nth(3)).toContainText("Zebedee Item");
    });

    // Only the provider catalogue is a fixture. Imports and deletes go through the real service order.
    const openOrder = async () => {
      await page.getByRole("tab", { name: "Apollos Ministry" }).click();
      await page.getByRole("link", { name: "Apollos Plans" }).click();
      await page.getByRole("link", { name: "Zacchaeus Lesson" }).click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });
    };
    const orderItem = (label: string) => page.locator(".planItem").filter({ hasText: label });
    const picker = () => page.getByRole("dialog").filter({ hasText: "Select External Item" });
    const openPicker = async () => {
      await openOrder();
      const section = page.locator(".planItemHeader").filter({ hasText: "Zebedee Section" });
      await section.getByRole("button", { name: /add item/i }).click();
      await page.getByRole("menuitem", { name: "External Item" }).click();
      await picker().getByRole("button", { name: "Lessons.church", exact: true }).click();
    };
    const importItem = async (label: string, itemType: string) => {
      const saved = page.waitForResponse(r => r.url().endsWith("/doing/planItems") && r.request().method() === "POST");
      await picker().getByTestId("import-selected-button").click();
      const response = await saved;
      expect(response.ok()).toBeTruthy();
      expect(response.request().postDataJSON()).toEqual([expect.objectContaining({ label, itemType, providerId: "lessonschurch" })]);
      await expect(orderItem(label)).toHaveCount(1);
    };

    test("should add lesson action to service order", async () => {
      // This suite shares a page. Keep the provider responses available for the add-on below.
      await page.route("https://lessons.church/**", route => route.abort());
      await page.route("**/providerProxy/browse", route => {
        const { providerId, path } = route.request().postDataJSON();
        const catalogue = [
          { type: "folder", id: "lesson1", title: "Zacchaeus Story", path: "/lessons/program1/study1/lesson1/venue1", isLeaf: true },
          { type: "file", id: "file1", title: "First Add On", mediaType: "video", url: "/first-addon.mp4", seconds: 90 }
        ];
        return route.fulfill({ json: providerId === "lessonschurch" && !path ? catalogue : [] });
      });
      // Lessons.church uses the proxy to browse, then reads public venue instructions directly.
      const venue: Record<string, unknown> = {
        planItems: { venueName: "Zacchaeus Story", items: [
          { id: "head1", itemType: "header", label: "Story", children: [
            { id: "sec1", itemType: "section", relatedId: "sec1", label: "Visuals" }
          ] }
        ] },
        actions: { sections: [{ id: "sec1", actions: [{ id: "action1", name: "Test JPEG", actionType: "play", seconds: 60 }] }] },
        feed: { sections: [] }
      };
      await page.route("https://api.lessons.church/**", route => {
        const [, , , resource, id] = new URL(route.request().url()).pathname.split("/");
        if (id !== "venue1" || !venue[resource]) return route.abort();
        return route.fulfill({ json: venue[resource] });
      });
      await openPicker();
      await picker().getByText("Zacchaeus Story", { exact: true }).click();
      await picker().getByRole("button", { name: "Expand" }).first().click();
      await picker().getByRole("checkbox", { name: "Select Test JPEG" }).check();
      await importItem("Test JPEG", "providerPresentation");
    });

    test("should add add-on to service order", async () => {
      await openPicker();
      await picker().getByTestId("browse-file-card").filter({ hasText: "First Add On" }).click();
      await importItem("First Add On", "providerFile");
      await expect(orderItem("Test JPEG")).toHaveCount(1);
    });

    test("should add a root-level item from the add menu", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      const dropdown = page.locator("button").filter({ has: page.locator('[data-testid="ArrowDropDownIcon"]') }).first();
      await expect(dropdown).toBeVisible({ timeout: 10000 });
      await dropdown.click();
      await page.getByRole("menuitem", { name: "Item", exact: true }).click();
      await page.locator('[name="label"]').fill("Root Level Item");
      await page.locator('[name="minutes"]').fill("3");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect(page.getByText("Root Level Item").first()).toBeVisible({ timeout: 10000 });
    });

    test("should add a root-level song from the add menu", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      const dropdown = page.locator("button").filter({ has: page.locator('[data-testid="ArrowDropDownIcon"]') }).first();
      await expect(dropdown).toBeVisible({ timeout: 10000 });
      await dropdown.click();
      await page.getByRole("menuitem", { name: "Song", exact: true }).click();
      const searchBar = page.locator('[name="searchText"]');
      await searchBar.fill("Amazing");
      await page.locator('[data-testid="song-search-button"]').click();
      const keySelect = page.getByRole("button", { name: /Traditional key/ });
      await expect(keySelect).toBeVisible({ timeout: 10000 });
      await keySelect.click();
      await expect(page.getByText("Amazing Grace").first()).toBeVisible({ timeout: 10000 });
    });

    test("should delete add-on from service order", async () => {
      await openOrder();
      const addon = orderItem("First Add On");
      await addon.getByRole("button", { name: "Delete Item" }).click();
      const dialog = page.getByTestId("confirm-delete-item-dialog");
      await expect(dialog).toContainText("First Add On");
      await dialog.getByRole("button", { name: "Delete", exact: true }).click();
      await expect(addon).toHaveCount(0);
      await page.reload();
      await expect(orderItem("Test JPEG")).toHaveCount(1, { timeout: 10000 });
      await expect(addon).toHaveCount(0);
    });

    test("header Include-in-services hides the section for an excluded service time", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();

      const addBtn = page.locator('[data-testid="add-time-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      await page.locator('[name="displayName"]').fill("First Service");
      await page.locator('[type="checkbox"]').first().click();
      await page.locator("button").getByText("Save").last().click();
      await expect(page.locator("td button").getByText("First Service")).toHaveCount(1, { timeout: 10000 });

      await addBtn.click();
      await page.locator('[name="displayName"]').fill("Second Service");
      await page.locator('[type="checkbox"]').first().click();
      await page.locator("button").getByText("Save").last().click();
      await expect(page.locator("td button").getByText("Second Service")).toHaveCount(1, { timeout: 10000 });

      await page.getByTestId("plan-order-link").click();
      await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 10000 });

      let release!: () => void;
      const gate = new Promise<void>(resolve => { release = resolve; });
      await page.route("**/doing/planItemTimes/planItem/**", async route => {
        await gate;
        await route.continue();
      }, { times: 1 });
      const times = page.waitForResponse(r => r.url().includes("/doing/times/plan/") && r.ok());
      const dialog = page.getByRole("dialog");
      try {
        await editIconButton(page).first().click();
        await times;
        await expect(dialog.getByRole("progressbar")).toBeVisible();
        await expect(dialog.getByRole("checkbox", { name: /Second Service/ })).toHaveCount(0);
      } finally {
        release();
      }
      await expect(page.getByText("Include in services")).toBeVisible({ timeout: 10000 });
      const secondBox = page.getByRole("checkbox", { name: /Second Service/ });
      await expect(secondBox).toBeChecked();
      await secondBox.uncheck();
      const saved = page.waitForResponse(r => r.url().endsWith("/doing/planItemTimes") && r.request().method() === "POST");
      await dialog.getByRole("button", { name: /^Save$/ }).click();
      expect((await saved).ok()).toBeTruthy();

      await page.getByLabel("Viewing as").click();
      await page.getByRole("option", { name: /Second Service/ }).click();
      const header = page.locator(".planItemHeader").first();
      await expect(header).toHaveCSS("opacity", "0.5");
      await expect(header.locator(".timeRailLabel")).toHaveText("—");
    });
  });

  test.describe("Cleanup", () => {
    test("should delete lesson position", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);
      const lesson = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(lesson).toBeVisible({ timeout: 10000 });
      await lesson.click();
      await page.getByTestId("plan-team-link").click();

      const assignment = page.locator("td button").getByText("Zebedee Assignment");
      await expect(assignment).toBeVisible({ timeout: 10000 });
      await assignment.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);
      await expect(assignment).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete lesson plan", async () => {
      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const plansBtn = page.locator("a").getByText("Apollos Plans");
      await expect(plansBtn).toBeVisible({ timeout: 10000 });
      await plansBtn.click();
      await expect(page).toHaveURL(/\/serving\/planTypes\/[^/]+/);

      const editBtn = page.getByRole("button", { name: "Edit", exact: true }).last();
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      const deleteBtn = page.locator('[id="delete"]');
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);
      const verifiedEdit = page.locator("a").getByText("Zacchaeus Lesson");
      await expect(verifiedEdit).toHaveCount(0, { timeout: 10000 });
    });

    test("should delete Apollos Ministry", async () => {
      page.once("dialog", async dialog => {
        expect(dialog.type()).toBe("confirm");
        await dialog.accept();
      });

      const minBtn = page.locator('[role="tab"]').getByText("Apollos Ministry");
      await minBtn.click();
      const manageBtn = page.locator("a").getByText("Edit Ministry");
      await manageBtn.click();
      const editBtn = page.getByTestId("edit-group-button");
      await expect(editBtn).toBeVisible({ timeout: 10000 });
      await editBtn.click();
      // Group deletes ask in a styled confirm dialog and then land on /groups; until confirmed nothing is deleted.
      const deleteBtn = page.locator("#groupDetailsBox").getByRole("button", { name: "Delete", exact: true });
      await expect(deleteBtn).toBeVisible({ timeout: 10000 });
      await deleteBtn.click();
      await confirmDelete(page);
      await page.waitForURL(/\/groups(\?|$)/, { timeout: 15000 });
      await page.goto("/serving/plans");
      await expect(page.locator('[role="tab"]').getByText("Apollos Ministry")).toHaveCount(0, { timeout: 10000 });
    });
  });
});

// With no earlier plan that has a lesson, the Associate Lesson picker must open on
// Lessons.church, not the first registry provider (Dropbox, unlinked).
// Demo plan type PLT00000002 (Wednesday Night Service) has no plans and the demo
// church has no linked providers.
test.describe("Serving Management - Lesson picker default provider", () => {
  test("Bulk Schedule's Select Lesson opens on Lessons.church", async ({ page }) => {
    await page.goto("/serving/planTypes/PLT00000002");

    await page.getByRole("button", { name: "Schedule Lesson" }).first().click();
    await page.getByRole("menuitem", { name: "Bulk Schedule" }).click();
    await page.getByRole("button", { name: "Select Lesson" }).click();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Associate Lesson" })).toBeVisible({ timeout: 10000 });
    await expect(dialog.locator(".MuiChip-filled")).toHaveText("Lessons.church", { timeout: 10000 });
    await expect(dialog.getByText("Provider Not Linked")).toHaveCount(0);
  });
});
