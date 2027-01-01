import { request, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { peopleTest as test, loggedInTest, expect } from "./helpers/test-fixtures";
import { navigateToPeople } from "./helpers/navigation";
import { personDetailsEditButton, SEED_PEOPLE, openPersonRow, confirmDelete, personAddButton } from "./helpers/fixtures";
import { login } from "./helpers/auth";
import { STORAGE_STATE_PATH } from "./global-setup";
import { mockChurchLogo } from "./helpers/print-logo";

// ZACCHAEUS/ZEBEDEE are test marker names.

function prettyClock(input: string | Date) {
  const d = new Date(input);
  const hour = d.getHours();
  const minute = d.getMinutes();
  const hour12 = hour % 12 || 12;
  return `${hour12}:${minute.toString().padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

async function checkedInCell(page: Page, rowIndex: number) {
  await expect(page.getByRole("columnheader", { name: "Checked In", exact: true })).toBeVisible();
  const idx = await page.getByRole("columnheader").evaluateAll(
    (els, name) => els.findIndex((el) => (el.textContent || "").trim() === name),
    "Checked In"
  );
  expect(idx, "Checked In column index").toBeGreaterThan(-1);
  return page.locator("table tbody tr").nth(rowIndex).locator("td").nth(idx);
}

test.describe("People Management", () => {
  test.describe.configure({ mode: "serial" });

  test.describe("Individuals", () => {
    test("should view person details", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await expect(page).toHaveURL(/\/people\/(?!demographics|lists)[^/?#]+/);
    });

    test("a Guest's membership status shows on the person edit form", async ({ page }) => {
      await page.route(/\/membership\/people\/[^/?]+$/, async (route) => {
        if (route.request().method() !== "GET") return route.continue();
        const response = await route.fetch();
        const person = await response.json();
        await route.fulfill({ response, json: { ...person, membershipStatus: "Guest" } });
      });
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await personDetailsEditButton(page).click();
      const status = page.locator('[data-testid="membership-status-select"]');
      await expect(status).toBeVisible({ timeout: 10000 });
      await expect(status.getByRole("combobox")).toHaveText("Guest");
    });

    test("Add Person jumps to the one create form", async ({ page }) => {
      await page.locator('[data-testid="add-person-button"]').click();
      await expect(page.locator('[data-testid="create-person-panel"]')).toHaveCount(0);
      await expect(page.locator("#createPersonForm")).toHaveCount(1);
      await expect(page.locator("#createPersonForm input[name='first']")).toBeFocused();
    });

    test("should search for people", async ({ page }) => {
      const searchInput = page.locator('input[name="searchText"]');
      await searchInput.fill("Smith");
      // PeopleSearch debounces the simple search 500ms after typing stops.
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );
      const smithRow = page.locator("table tbody tr").filter({ hasText: "Smith" }).first();
      await expect(smithRow).toBeVisible({ timeout: 10000 });
    });

    test("should advance search for people", async ({ page }) => {
      const advBtn = page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true });
      await advBtn.click();
      // Names accordion is expanded by default; first filter is First Name.
      const firstCheck = page.locator('div input[type="checkbox"]').first();
      await expect(firstCheck).toBeVisible({ timeout: 10000 });
      await firstCheck.click();
      const condition = page.locator('div[aria-haspopup="listbox"]').first();
      await condition.click();
      const equalsCondition = page.locator('li[data-value="equals"]');
      await equalsCondition.click();
      const firstNameInput = page.locator('input[placeholder="Enter value..."]').first();
      await firstNameInput.fill("Donald");
      // Filter auto-searches 500ms after change.
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );
      const donaldRow = page.locator("table tbody tr").filter({ hasText: "Donald Clark" }).first();
      await expect(donaldRow).toBeVisible({ timeout: 10000 });
      await donaldRow.getByRole("link", { name: /Donald Clark/ }).click();
      await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
    });

    test("should delete advance search conditions", async ({ page }) => {
      const advBtn = page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true });
      await advBtn.click();
      const firstCheck = page.locator('div input[type="checkbox"]').first();
      await expect(firstCheck).toBeVisible({ timeout: 10000 });
      await firstCheck.click();
      const secondCheck = page.locator('div input[type="checkbox"]').nth(1);
      await secondCheck.click();
      const checkTwo = page.locator("span").getByText("2 active:");
      await expect(checkTwo).toHaveCount(1);
      // SVG inside Chip has stopPropagation; force-click to bypass chip actionability.
      const chipDeleteIcons = page.locator(".MuiChip-deleteIcon");
      await chipDeleteIcons.last().click({ force: true });
      const checkOne = page.locator("span").getByText("1 active:");
      await expect(checkOne).toHaveCount(1, { timeout: 10000 });
      await secondCheck.click();
      await expect(checkTwo).toHaveCount(1);
      const clearAll = page.locator("span").getByText("Clear All");
      await clearAll.click();
      await expect(checkTwo).toHaveCount(0);
    });

    // ChurchAppsSupport#1654: Membership Status takes several statuses at once, and can exclude them.
    test.describe.serial("Advanced search by several membership statuses", () => {
      const API = process.env.API_BASE || "http://localhost:8084";
      const last = "Zzstatus" + Date.now().toString().slice(-6);
      let ctx: APIRequestContext;
      let auth: { headers: { Authorization: string } };
      const ids: string[] = [];

      test.beforeAll(async () => {
        ctx = await request.newContext();
        const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
        const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
        auth = { headers: { Authorization: "Bearer " + uc.jwt } };
        for (const [first, membershipStatus] of [["Zacchaeus", "Visitor"], ["Zebedee", "Regular Attendee"], ["Zara", "Member"]]) {
          const [p] = await (await ctx.post(`${API}/membership/people`, { ...auth, data: [{ name: { first, last }, contactInfo: {}, membershipStatus }] })).json();
          ids.push(p.id);
        }
      });

      test.afterAll(async () => {
        for (const id of ids) await ctx.delete(`${API}/membership/people/${id}`, auth).catch(() => { });
        await ctx?.dispose();
      });

      test("lists members and regular attendees together, then everyone but them", async ({ page }) => {
        // A filter row is the <label> holding its checkbox plus the operator/value line beside it.
        const filterRow = (name: string) => page.locator("label", { has: page.getByText(name, { exact: true }) }).locator("..");
        await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();
        const lastRow = filterRow("Last Name");
        await lastRow.locator('input[type="checkbox"]').click();
        await lastRow.locator('input[placeholder="Enter value..."]').fill(last);

        await page.getByRole("button", { name: "Membership & Groups" }).click();
        const statusRow = filterRow("Membership Status");
        await statusRow.locator('input[type="checkbox"]').click();
        const [operator, values] = [statusRow.locator('[aria-haspopup="listbox"]').first(), statusRow.locator('[aria-haspopup="listbox"]').last()];
        await expect(operator).toHaveText("is any of");

        await values.click();
        const listbox = page.getByRole("listbox");
        await listbox.locator('li[data-value="Visitor"]').click();
        await listbox.locator('li[data-value="Regular Attendee"]').click();
        await listbox.locator('li[data-value="Member"]').click();
        await page.keyboard.press("Escape");
        await expect(values).toHaveText(/Regular Attendee, Member/);

        const rows = page.locator("table tbody tr");
        await expect(rows.filter({ hasText: `Zebedee ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(rows.filter({ hasText: `Zara ${last}` })).toHaveCount(1);
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(0);

        await operator.click();
        await page.getByRole("option", { name: "is none of" }).click();
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(rows.filter({ hasText: `Zebedee ${last}` })).toHaveCount(0);
        await expect(rows.filter({ hasText: `Zara ${last}` })).toHaveCount(0);
      });
    });

    test.describe.serial("Advanced search by group category", () => {
      const API = process.env.API_BASE || "http://localhost:8084";
      const last = "Zzcategory" + Date.now().toString().slice(-6);
      const listName = `E2E Small Groups ${Date.now()}`;
      let ctx: APIRequestContext;
      let auth: { headers: { Authorization: string } };
      const ids: string[] = [];
      const memberIds: string[] = [];

      // Zacchaeus and Zebedee join two different Small Groups (Young Families, Men's Bible Study); Zara joins none.
      test.beforeAll(async () => {
        ctx = await request.newContext();
        const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
        const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
        auth = { headers: { Authorization: "Bearer " + uc.jwt } };
        for (const [first, groupId] of [["Zacchaeus", "GRP00000014"], ["Zebedee", "GRP00000016"], ["Zara", ""]]) {
          const [p] = await (await ctx.post(`${API}/membership/people`, { ...auth, data: [{ name: { first, last }, contactInfo: {} }] })).json();
          ids.push(p.id);
          if (groupId) {
            const [gm] = await (await ctx.post(`${API}/membership/groupmembers`, { ...auth, data: [{ groupId, personId: p.id }] })).json();
            memberIds.push(gm.id);
          }
        }
      });

      test.afterAll(async () => {
        const lists = await (await ctx.get(`${API}/membership/lists`, auth)).json().catch(() => []);
        for (const l of (Array.isArray(lists) ? lists : []).filter((l: any) => l.name === listName)) await ctx.delete(`${API}/membership/lists/${l.id}`, auth).catch(() => { });
        for (const id of memberIds) await ctx.delete(`${API}/membership/groupmembers/${id}`, auth).catch(() => { });
        for (const id of ids) await ctx.delete(`${API}/membership/people/${id}`, auth).catch(() => { });
        await ctx?.dispose();
      });

      test("lists everyone in any group of a category, then everyone outside it, and keeps it in a saved list", async ({ page }) => {
        const filterRow = (name: string) => page.locator("label", { has: page.getByText(name, { exact: true }) }).locator("..");
        await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();
        const lastRow = filterRow("Last Name");
        await lastRow.locator('input[type="checkbox"]').click();
        await lastRow.locator('input[placeholder="Enter value..."]').fill(last);

        await page.getByRole("button", { name: "Membership & Groups" }).click();
        const categoryRow = filterRow("Group Category");
        await categoryRow.locator('input[type="checkbox"]').click();
        const [operator, value] = [categoryRow.locator('[aria-haspopup="listbox"]').first(), categoryRow.locator('[aria-haspopup="listbox"]').last()];
        await expect(operator).toHaveText("is member of");
        await value.click();
        // Ministry/team groups are left out: the "Worship" ministry's team stores its ministry id as its category.
        await expect(page.getByRole("option", { name: "GRP0000000a" })).toHaveCount(0);
        await page.getByRole("option", { name: "Small Groups", exact: true }).click();

        const rows = page.locator("table tbody tr");
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(rows.filter({ hasText: `Zebedee ${last}` })).toHaveCount(1);
        await expect(rows.filter({ hasText: `Zara ${last}` })).toHaveCount(0);

        await operator.click();
        await page.getByRole("option", { name: "is not member of" }).click();
        await expect(rows.filter({ hasText: `Zara ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(0);
        await expect(rows.filter({ hasText: `Zebedee ${last}` })).toHaveCount(0);

        // Back to "is member of", then save with a household option so the list runs from its server-side rules.
        await operator.click();
        await page.getByRole("option", { name: "is member of", exact: true }).click();
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
        await page.getByRole("button", { name: "Save as List" }).click();
        const dialog = page.getByRole("dialog").filter({ hasText: "Save as List" });
        await dialog.getByRole("textbox", { name: "List Name" }).fill(listName);
        await dialog.getByTestId("save-list-household").click();
        await page.getByRole("option", { name: "Entire household" }).click();
        const saved = page.waitForResponse((r) => r.url().includes("/lists") && r.request().method() === "POST" && r.status() === 200, { timeout: 10000 });
        await page.getByTestId("save-list-confirm").click();
        await saved;

        const evaluated = page.waitForResponse((r) => /\/lists\/[^/]+\/people/.test(r.url()) && r.status() === 200, { timeout: 10000 });
        await page.getByTestId("saved-list-row").filter({ hasText: listName }).locator("button").first().click();
        await evaluated;
        await expect(rows.filter({ hasText: `Zacchaeus ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(rows.filter({ hasText: `Zebedee ${last}` })).toHaveCount(1);
        await expect(rows.filter({ hasText: `Zara ${last}` })).toHaveCount(0);
      });
    });

    // Skipped: AI Search requires AskApi (separate service, not in local stack).
    test.skip("should AI search for people", async ({ page }) => {
      await page.locator("#peopleSearch").getByRole("button", { name: "Ask", exact: true }).click();
      const searchInput = page.locator("#aiSearchText");
      await searchInput.fill("Show me married men");
      const searchBtn = page.locator("#aiSearch").getByRole("button", { name: "Search", exact: true });
      await expect(searchBtn).toBeEnabled();
      await searchBtn.click();

      await page.waitForResponse((response) => response.url().includes("/people") && response.status() === 200, { timeout: 10000 });
      const results = page.locator("table tbody tr");
      await expect(results.first()).toBeVisible({ timeout: 10000 });
      await results.first().click();
      await expect(page.locator("p").getByText("Male")).toBeVisible();
      await expect(page.locator("p").getByText("Married")).toBeVisible();
    });

    test("should AI search for people, keep search text, and support clearing", async ({ page }) => {
      // Mock the AskApi call to /query/people
      await page.route("**/query/people", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ field: "gender", operator: "equals", value: "Male" }])
        });
      });

      // Mock the MembershipApi call to /people/advancedSearch
      await page.route("**/people/advancedSearch", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ id: "1", name: { display: "Donald Clark", first: "Donald", last: "Clark" }, contactInfo: { email: "donald@example.com" } }])
        });
      });

      await page.locator("#peopleSearch").getByRole("button", { name: "Ask", exact: true }).click();
      const searchInput = page.locator("#aiSearchText");
      await searchInput.fill("show me users that contain 'gol'");

      const searchBtn = page.locator("#aiSearch").getByRole("button", { name: "Search", exact: true });
      await expect(searchBtn).toBeEnabled();
      await searchBtn.click();

      // Check if search results are displayed
      const donaldRow = page.locator("table tbody tr").filter({ hasText: "Donald Clark" }).first();
      await expect(donaldRow).toBeVisible({ timeout: 10000 });

      // Verify input value is NOT cleared
      await expect(searchInput).toHaveValue("show me users that contain 'gol'");

      // Clear search should restore original list
      const clearBtn = page.getByTestId("ai-search-clear");
      await expect(clearBtn).toBeVisible();
      await clearBtn.click();

      // Verify input value IS cleared
      await expect(searchInput).toHaveValue("");
    });

    // When AskApi fails upstream, Express answers with its HTML error page; the user must see a friendly message, not the stack trace.
    test("should show a friendly message when AI search fails upstream", async ({ page }) => {
      const htmlError = "<!DOCTYPE html><html lang=\"en\"><head><title>Error</title></head><body><pre>Error: 429 You exceeded your current quota<br> &nbsp; &nbsp;at QueryController.people (/var/task/dist/src/controllers/QueryController.js:37:23)</pre></body></html>";
      await page.route("**/query/people", async (route) => {
        const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "POST, OPTIONS" };
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
        return route.fulfill({ status: 500, headers: cors, contentType: "text/html; charset=utf-8", body: htmlError });
      });

      await page.locator("#peopleSearch").getByRole("button", { name: "Ask", exact: true }).click();
      await page.locator("#aiSearchText").fill("Show me men over 30");
      await page.locator("#aiSearch").getByRole("button", { name: "Search", exact: true }).click();

      const alerts = page.locator('[role="alert"]');
      await expect(alerts.filter({ hasText: "AI Search is temporarily unavailable" })).toBeVisible({ timeout: 10000 });
      await expect(alerts.filter({ hasText: "/var/task" })).toHaveCount(0);
      await expect(alerts.filter({ hasText: "<!DOCTYPE html" })).toHaveCount(0);
    });

    // While Ask is running, the previous list must not sit under "Searching..." as if it were the new answer.
    test("AI search shows the loading state instead of the previous list while it runs", async ({ page }) => {
      let answer: () => void = () => {};
      const held = new Promise<void>((resolve) => { answer = resolve; });
      await page.route("**/query/people", async (route) => {
        await held;
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ field: "gender", operator: "equals", value: "Male" }]) });
      });
      await page.route("**/people/advancedSearch", async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify([{ id: "1", name: { display: "Zacchaeus Askresult", first: "Zacchaeus", last: "Askresult" } }])
        });
      });

      const rows = page.locator("table tbody tr");
      await expect(rows.first()).toBeVisible({ timeout: 10000 });

      await page.locator("#peopleSearch").getByRole("button", { name: "Ask", exact: true }).click();
      await page.locator("#aiSearchText").fill("Show me men");
      await page.locator("#aiSearch").getByRole("button", { name: "Search", exact: true }).click();

      await expect(page.locator("#aiSearch").getByRole("button", { name: "Searching", exact: false })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toBeVisible();
      await expect(rows).toHaveCount(0);

      answer();
      await expect(rows.filter({ hasText: "Zacchaeus Askresult" })).toHaveCount(1, { timeout: 10000 });
    });

    test("should open all notes", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const notesBtn = page.getByTestId("person-notes-all");
      await notesBtn.click();
      // AddNote textarea renders once initial messages load. Scope to the standard
      // notes box: admins also see a Confidential Notes box with its own composer.
      const seekNotes = page.getByTestId("notes-box").locator('[name="noteText"]');
      await expect(seekNotes).toBeVisible({ timeout: 10000 });
    });

    test("should add a confidential note as admin", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await page.getByTestId("person-notes-all").click();
      // Domain admins hold People/View Confidential Notes, so the section renders.
      const confBox = page.getByTestId("confidential-notes-box");
      const composer = confBox.locator('[name="noteText"]');
      await expect(composer).toBeVisible({ timeout: 10000 });
      await composer.fill("Confidential Zacchaeus Note");
      await confBox.locator("button").getByText("send").click();
      await expect(confBox.getByText("Confidential Zacchaeus Note").first()).toBeVisible({ timeout: 15000 });
    });

    // Serial: each test owns the most recent note via .last() (avoid race with fullyParallel).
    test.describe.serial("Donald notes lifecycle", () => {
      let page: Page;

      test.beforeAll(async ({ browser }) => {
        const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
        page = await context.newPage();
        await login(page);
        await navigateToPeople(page);
      });

      test.afterAll(async () => {
        await page?.context().close();
      });

      // openPersonRow expects /people list; return if on detail page.
      test.beforeEach(async () => {
        if (!/\/people\/?$/.test(new URL(page.url()).pathname)) {
          await navigateToPeople(page);
        }
      });

      test("should add a note from people notes tab", async () => {
        // Donald Clark has no seeded notes and is reliably in the "25 most recent"
        // landing list, so openPersonRow can find him without a search.
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        const notesBtn = page.getByTestId("person-notes-all");
        await notesBtn.click();
        const seekNotes = page.getByTestId("notes-box").locator('[name="noteText"]');
        await expect(seekNotes).toBeVisible({ timeout: 10000 });
        await seekNotes.fill("Zacchaeus Test Note");
        const sendBtn = page.getByTestId("notes-box").locator("button").getByText("send");
        await sendBtn.click();
        const validatedNote = page.locator("p").getByText("Zacchaeus Test Note");
        await expect(validatedNote.first()).toBeVisible({ timeout: 15000 });
      });

      test("should edit a note from people notes tab", async () => {
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        const notesBtn = page.getByTestId("person-notes-all");
        await notesBtn.click();
        // Add a note first so the edit affordance definitely exists for this person.
        const seekNotes = page.getByTestId("notes-box").locator('[name="noteText"]');
        await expect(seekNotes).toBeVisible({ timeout: 10000 });
        // AddNote useEffect resets message after conversation loads; wait for prior note + tick.
        await expect(page.locator("p").getByText("Zacchaeus Test Note").first()).toBeVisible({ timeout: 10000 });
        await page.waitForTimeout(500);
        await seekNotes.fill("Zacchaeus Pre-edit Note");
        await expect(seekNotes).toHaveValue("Zacchaeus Pre-edit Note", { timeout: 5000 });
        await page.getByTestId("notes-box").locator("button").getByText("send").click();
        await expect(page.locator("p").getByText("Zacchaeus Pre-edit Note").first()).toBeVisible({ timeout: 15000 });

        const editBtn = page.getByTestId("notes-box").locator('button[aria-label="editNote"]').filter({ has: page.locator("text=edit") });
        // Edit the most recent note via .last().
        await editBtn.last().click();
        // AddNote fetches async; wait for form to show original content before fill.
        await expect(seekNotes).toHaveValue("Zacchaeus Pre-edit Note", { timeout: 10000 });
        await seekNotes.fill("Zebedee Test Note");
        await page.getByTestId("notes-box").locator("button").getByText("send").click();
        const validatedEdit = page.locator("p").getByText("Zebedee Test Note");
        await expect(validatedEdit.first()).toBeVisible({ timeout: 15000 });
      });

      test("should delete a note from people notes tab", async () => {
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        const notesBtn = page.getByTestId("person-notes-all");
        await notesBtn.click();
        // Seed a note for delete target.
        const seekNotes = page.getByTestId("notes-box").locator('[name="noteText"]');
        await expect(seekNotes).toBeVisible({ timeout: 10000 });
        await seekNotes.fill("Zacchaeus Delete Target");
        await page.getByTestId("notes-box").locator("button").getByText("send").click();
        const target = page.locator("p").getByText("Zacchaeus Delete Target");
        await expect(target.first()).toBeVisible({ timeout: 15000 });

        // Edit the most recent note via .last().
        await page.getByTestId("notes-box").locator('button[aria-label="editNote"]').last().click();
        // Wait for edit mode before clicking delete.
        await expect(seekNotes).toHaveValue("Zacchaeus Delete Target", { timeout: 10000 });
        // Edit mode shows material-icon delete button.
        const deleteBtn = page.getByTestId("notes-box").locator("button").getByText("delete", { exact: true });
        // Delete asks "Delete this note? This cannot be undone." in a browser confirm.
        page.once("dialog", (dialog) => dialog.accept());
        await deleteBtn.click();
        await expect(target).toHaveCount(0, { timeout: 15000 });
      });
    });

    test("should show the groups section", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      // Groups is an always-visible section on the record, not a tab.
      await expect(page.getByRole("heading", { name: "Groups", exact: true })).toBeVisible({ timeout: 10000 });
      // ListItemButton component={Link}; no <li> wrapper.
      const seekText = page.locator("p").getByText("Not currently a member of any groups.");
      const seekGroup = page.locator('ul a[href^="/groups/"]').first();
      await expect(seekText.or(seekGroup)).toBeVisible({ timeout: 10000 });
    });

    test("should open group from people groups section", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const seekGroup = page.locator('ul a[href^="/groups/"]').first();
      await expect(seekGroup).toBeVisible({ timeout: 10000 });
      await seekGroup.click();
      await page.waitForURL(/\/groups\/(?!health(?:\/|$))[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
    });

    test("should open attendance tab", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const attBtn = page.getByTestId("person-attendance-all");
      await expect(attBtn).toBeVisible({ timeout: 10000 });
      await attBtn.click();
      // Renders Table or EmptyState <h6>; match on text, not tag.
      const seekText = page.getByText(/No attendance records/i);
      const seekRow = page.locator("table tbody tr").first();
      await expect(seekText.or(seekRow)).toBeVisible({ timeout: 10000 });
    });

    test("should open group from people attendance", async ({ page }) => {
      // Donald Clark has seeded attendance records (demo.sql).
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const attBtn = page.getByTestId("person-attendance-all");
      await attBtn.click();
      // Link inside row's Group cell navigates to group.
      const seekGroup = page.locator('table a[href^="/groups/"]').first();
      await expect(seekGroup).toBeVisible({ timeout: 10000 });
      await seekGroup.click();
      await page.waitForURL(/\/groups\/(?!health(?:\/|$))[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
    });

    test("all attendance shows the stored check-in clock time", async ({ page }) => {
      // The record's Attendance section fetches the records on load; the full view reuses that cache.
      const recordsPromise = page.waitForResponse((r) => r.url().includes("/attendancerecords") && r.url().includes("personId") && r.status() === 200);
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await page.getByTestId("person-attendance-all").click();
      const records = await (await recordsPromise).json();
      const withTime = (Array.isArray(records) ? records : []).find((r: { checkinTime?: string }) => r.checkinTime);
      expect(withTime).toBeTruthy();
      await expect(page.getByRole("columnheader", { name: "Checked In", exact: true })).toBeVisible();
      await expect(page.getByRole("cell", { name: prettyClock(withTime.checkinTime) }).first()).toBeVisible();
      // Service-time name stays in Time; Checked In is the actual arrival clock.
      await expect(page.getByRole("columnheader", { name: "Time" })).toBeVisible();
      await expect(page.getByRole("cell", { name: /9:00 AM Service/ }).first()).toBeVisible();
    });

    test("all attendance shows a dash when check-in time is missing", async ({ page }) => {
      await page.route("**/attendancerecords**", async (route) => {
        const response = await route.fetch();
        const json = await response.json();
        const patched = Array.isArray(json) ? json.map((r: object, i: number) => (i === 0 ? { ...r, checkinTime: null } : r)) : json;
        await route.fulfill({ response, json: patched });
      });
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await page.getByTestId("person-attendance-all").click();
      await expect(page.getByRole("columnheader", { name: "Checked In", exact: true })).toBeVisible();
      await expect(await checkedInCell(page, 0)).toHaveText("—");
    });

    test("should open all giving", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const donationBtn = page.getByTestId("person-giving-all");
      await expect(donationBtn).toBeVisible({ timeout: 10000 });
      await donationBtn.click();
      const seekText = page.locator("td").getByText(/Donations will appear/i);
      const donationRow = page.locator("td").getByText(/\$\s?\d/).first();
      await expect(seekText.or(donationRow)).toBeVisible({ timeout: 10000 });
    });

    // Live provider coverage needs a disposable Stripe sandbox customer and teardown.
    test.skip("should add card from people donations tab", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const donationBtn = page.getByTestId("person-giving-all");
      await donationBtn.click();
      await page.getByTestId("giving-payment-methods").click();
      const addBtn = page.locator('[id="addBtnGroup"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const addCardBtn = page.locator('[aria-labelledby="addBtnGroup"] li').first();
      await addCardBtn.click();
      const cardEntry = page.locator('[name="cardnumber"]');
      await cardEntry.fill("4242424242424242");
      await page.locator('[name="exp-date"]').fill("0132");
      await page.locator('[name="cvc"]').fill("123");
      await page.locator('[name="postal"]').fill("11111");
      await page.locator("Button").getByText("Save").click();
    });

    test("should cancel adding card from people donations tab", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const donationBtn = page.getByTestId("person-giving-all");
      await expect(donationBtn).toBeVisible({ timeout: 10000 });
      await donationBtn.click();
      await page.getByTestId("giving-payment-methods").click();
      const addBtn = page.locator('[id="addBtnGroup"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const addCardMenuItem = page.locator('[aria-labelledby="addBtnGroup"] li[aria-label="add-card"]');
      await expect(addCardMenuItem).toBeVisible({ timeout: 10000 });
      await addCardMenuItem.click();
      // Both donation-form and input-box show Cancel; scope to input-box (not DOM order).
      await page.locator("#input-box").getByRole("button", { name: "Cancel" }).click();
      await expect(addBtn).toBeVisible({ timeout: 10000 });
    });

    // Live bank setup requires a sandbox customer and Financial Connections authorization.
    test.skip("should add bank account from people donations tab", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const donationBtn = page.getByTestId("person-giving-all");
      await donationBtn.click();
      await page.getByTestId("giving-payment-methods").click();
      const addBtn = page.locator('[id="addBtnGroup"]');
      await addBtn.click();
      const addBankBtn = page.locator('[aria-labelledby="addBtnGroup"] li').last();
      await addBankBtn.click();
      await page.locator('[name="account-holder-name"]').fill("Zacchaeus");
      await page.locator('[name="routing-number"]').fill("110000000");
      await page.locator('[name="account-number"]').fill("000123456789");
      await page.locator("Button").getByText("Save").click();
    });

    test("should cancel adding bank from people donations tab", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const donationBtn = page.getByTestId("person-giving-all");
      await expect(donationBtn).toBeVisible({ timeout: 10000 });
      await donationBtn.click();
      await page.getByTestId("giving-payment-methods").click();
      const addBtn = page.locator('[id="addBtnGroup"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      await addBtn.click();
      const addBankMenuItem = page.locator('[aria-labelledby="addBtnGroup"] li[aria-label="add-bank"]');
      await expect(addBankMenuItem).toBeVisible({ timeout: 10000 });
      await addBankMenuItem.click();
      // Scope to bank-edit form's Cancel (id="input-box"), not donation-form.
      const cancelBtn = page.locator("#input-box").getByRole("button", { name: "Cancel" });
      await expect(cancelBtn).toBeVisible({ timeout: 10000 });
      await cancelBtn.click();
      await expect(addBtn).toBeVisible({ timeout: 10000 });
    });

    test("should open a person form from the Forms section", async ({ page }) => {
      // Person-contentType forms are a section on the record; "All forms" opens the full view in place.
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const formsTab = page.getByTestId("person-forms-all");
      await expect(formsTab).toBeVisible({ timeout: 10000 });
      await formsTab.click();
      const formItem = page.getByText("Visitor Information Card", { exact: true }).first();
      await expect(formItem).toBeVisible({ timeout: 10000 });
      await formItem.click();
      // Form selection shows the DisplayBox form pane.
      await expect(page.locator("h2").getByText("Visitor Information Card")).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[name="name.first"]')).toHaveCount(0);
    });

    test("unsaved person edits survive the tab regaining focus", async ({ page }) => {
      // Patricia has no work phone, so each refetch hands the form a new person object.
      await openPersonRow(page, SEED_PEOPLE.PATRICIA);
      await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/);
      const personId = new URL(page.url()).pathname.split("/").pop();

      await personDetailsEditButton(page).first().click();
      const nick = page.getByTestId("nickname-input").locator("input");
      await expect(nick).toBeVisible();
      await nick.fill("Zacchaeus Unsaved");

      // Simulate the user coming back to the tab; react-query refetches on focus.
      const refetched = page.waitForResponse((r) => r.request().method() === "GET" && new RegExp(`/people/${personId}(\\?|$)`).test(r.url()), { timeout: 10000 });
      await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
      await refetched;
      // Let React commit whatever the refetch triggers before checking.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)))));

      await expect(nick).toHaveValue("Zacchaeus Unsaved");
    });

    test("a person's title accepts custom text and suggestions, and stays within 10 characters", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.PATRICIA);
      await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/);

      const title = page.locator("#prefix");
      const saveAndReopen = async () => {
        await page.locator("button").getByText("Save").click();
        await expect(title).toHaveCount(0, { timeout: 10000 });
        await page.reload();
        await personDetailsEditButton(page).first().click();
        await expect(title).toBeVisible({ timeout: 10000 });
      };

      await personDetailsEditButton(page).first().click();
      await expect(page.getByLabel("Title", { exact: true })).toBeVisible({ timeout: 10000 });
      const originalTitle = await title.inputValue();

      // Same height as the name fields beside it.
      const titleBox = await page.locator(".MuiOutlinedInput-root").filter({ has: title }).boundingBox();
      const firstNameBox = await page.locator(".MuiOutlinedInput-root").filter({ has: page.locator("#first") }).boundingBox();
      expect(titleBox?.height).toBe(firstNameBox?.height);

      // Typed titles save without pressing Enter or picking from the list.
      await title.fill("Deacon");
      await saveAndReopen();
      await expect(title).toHaveValue("Deacon");

      await title.fill("");
      await title.click();
      await page.getByRole("option", { name: "Prof", exact: true }).click();
      await saveAndReopen();
      await expect(title).toHaveValue("Prof");

      // people.prefix is varchar(10).
      await title.fill("");
      await title.pressSequentially("Archbishop Emeritus");
      await expect(title).toHaveValue("Archbishop");

      await title.fill("");
      await saveAndReopen();
      await expect(title).toHaveValue("");

      // Put the seed person's title back.
      await title.fill(originalTitle);
      await saveAndReopen();
      await expect(title).toHaveValue(originalTitle);
    });
  });

  test.describe("Main Functions", () => {
    test("should add people", async ({ page }) => {
      await page.locator('[name="first"]').fill("Zacchaeus");
      await page.locator('[name="last"]').fill("Tester");
      // Unique email so a leftover Zacchaeus from an earlier run doesn't trigger the duplicate warning.
      await page.locator('[name="email"]').fill(`zacchaeustester${Date.now()}@example.com`);
      await page.locator('[type="submit"]').click();

      await page.waitForURL(/\/people\/[^/]+/, { timeout: 10000 });
      await expect(page.locator("#page-header-title")).toContainText("Zacchaeus", { timeout: 10000 });
    });

    test("should warn about a possible duplicate when creating a person with an existing email, and allow creating anyway", async ({ page }) => {
      await page.locator('[name="first"]').fill("Danielle");
      await page.locator('[name="last"]').fill("Duplicatetest");
      // Donald Clark's seeded email - triggers the duplicate check.
      await page.locator('[name="email"]').fill(SEED_PEOPLE.DONALD_EMAIL);
      await page.locator('[type="submit"]').click();

      const dialog = page.getByTestId("duplicate-dialog");
      await expect(dialog).toBeVisible({ timeout: 10000 });
      await expect(dialog).toContainText(SEED_PEOPLE.DONALD);

      await page.getByTestId("duplicate-create-anyway").click();
      await page.waitForURL(/\/people\/[^/]+/, { timeout: 10000 });
      await expect(page.locator("#page-header-title")).toContainText("Danielle", { timeout: 10000 });

      // Clean up the disposable duplicate-test person.
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      await page.locator("button").getByText("Delete").click();
      await confirmDelete(page);
    });

    test("should navigate to the existing person when Use Existing is chosen from the duplicate dialog", async ({ page }) => {
      await page.locator('[name="first"]').fill("Danielle");
      await page.locator('[name="last"]').fill("Duplicatetest2");
      await page.locator('[name="email"]').fill(SEED_PEOPLE.DONALD_EMAIL);
      await page.locator('[type="submit"]').click();

      const dialog = page.getByTestId("duplicate-dialog");
      await expect(dialog).toBeVisible({ timeout: 10000 });
      await dialog.getByRole("button", { name: "Use Existing" }).click();

      await page.waitForURL(/\/people\/[^/]+/, { timeout: 10000 });
      await expect(page.locator("#page-header-title")).toContainText(SEED_PEOPLE.DONALD, { timeout: 10000 });
    });

    test("should cancel editing person household", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      // Household section Edit button (aria-label "Edit").
      const editBtn = page.locator('#householdBox button[aria-label="Edit"]');
      await editBtn.first().click();
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(editBtn.first()).toBeVisible({ timeout: 10000 });
    });

    // Remove then add same member; row-count asserts remove runs before re-add.
    test.describe.serial("Donald household membership", () => {
      let page: Page;

      test.beforeAll(async ({ browser }) => {
        const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
        page = await context.newPage();
        await login(page);
        await navigateToPeople(page);
      });

      test.afterAll(async () => {
        await page?.context().close();
      });

      // openPersonRow expects /people list; return if on detail page.
      test.beforeEach(async () => {
        if (!/\/people\/?$/.test(new URL(page.url()).pathname)) {
          await navigateToPeople(page);
        }
      });

      test("should remove person from household", async () => {
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        const editBtn = page.locator('#householdBox button[aria-label="Edit"]').first();
        await editBtn.click();
        const removeBtn = page.locator('[data-testid="remove-household-member-button"]').last();
        await expect(removeBtn).toBeVisible({ timeout: 10000 });
        await removeBtn.click();
        const saveBtn = page.locator("button").getByText("Save");
        await expect(saveBtn).toBeVisible({ timeout: 10000 });
        await saveBtn.click();
        await expect(editBtn).toBeVisible({ timeout: 10000 });
        await editBtn.click();
        const personRows = page.locator('[id="householdMemberTable"] tr');
        await expect(personRows).toHaveCount(2, { timeout: 10000 });
      });

      test("should add person to household", async () => {
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        const editBtn = page.locator('#householdBox button[aria-label="Edit"]').first();
        await editBtn.click();
        const addBtn = page.locator('[data-testid="add-household-member-button"]');
        await expect(addBtn).toBeVisible({ timeout: 10000 });
        await addBtn.click();
        await page.locator('input[name="personAddText"]').fill("Carol");
        await page.locator('[data-testid="search-button"]').click();
        const selBtn = personAddButton(page.locator("#householdMemberAddTable"), SEED_PEOPLE.CAROL);
        await expect(selBtn).toBeVisible({ timeout: 10000 });
        await selBtn.click();
        // Confirmation dialog when adding a person who is already in another household.
        const yesBtn = page.locator("button").getByText("Yes");
        if (await yesBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
          await yesBtn.click();
        }
        const saveBtn = page.locator("button").getByText("Save");
        await expect(saveBtn).toBeVisible({ timeout: 10000 });
        await saveBtn.click();
        const validatedAddition = page.locator("#householdBox").getByRole("link", { name: "Carol Clark" });
        await expect(validatedAddition).toHaveCount(1, { timeout: 10000 });
      });
    });

    test("should cancel adding person to household", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const editBtn = page.locator('#householdBox button[aria-label="Edit"]').first();
      await editBtn.click();
      const addBtn = page.locator('[data-testid="add-household-member-button"]');
      await addBtn.click();
      // Icon-only Close button closes add-member panel.
      const closeBtn = page.locator('#householdBox button[aria-label="Close"]');
      await expect(closeBtn).toBeVisible({ timeout: 10000 });
      await closeBtn.click();
      await expect(closeBtn).toHaveCount(0, { timeout: 10000 });
    });

    // Add Household Member stays open after a pick, so one search of the last name adds each family member.
    test.describe.serial("Household add several members from one search", () => {
      const API = process.env.API_BASE || "http://localhost:8084";
      const last = "Zzhousemulti" + Date.now().toString().slice(-6);
      let ctx: APIRequestContext;
      let auth: { headers: { Authorization: string } };
      const ids: string[] = [];

      test.beforeAll(async () => {
        ctx = await request.newContext();
        const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
        const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
        auth = { headers: { Authorization: "Bearer " + uc.jwt } };
        for (const first of ["Anna", "Ben", "Cara"]) {
          const [p] = await (await ctx.post(`${API}/membership/people`, { ...auth, data: [{ name: { first, last }, contactInfo: {} }] })).json();
          ids.push(p.id);
        }
      });

      test.afterAll(async () => {
        for (const id of ids) await ctx.delete(`${API}/membership/people/${id}`, auth).catch(() => { });
        await ctx?.dispose();
      });

      test("keeps the search open and hides people already added", async ({ page }) => {
        await page.goto(`/people/${ids[0]}`);
        await page.locator('#householdBox button[aria-label="Edit"]').first().click();
        await page.locator('[data-testid="add-household-member-button"]').click();
        const search = page.locator('input[name="personAddText"]');
        const results = page.locator("#householdMemberAddTable");
        // Make the typed search slower than recents. Its eventual matches must
        // not be clickable as stale recents while the request is in flight.
        await expect(results.getByRole("button").first()).toBeVisible();
        let release!: () => void;
        const gate = new Promise<void>(resolve => { release = resolve; });
        await page.route("**/membership/people/search", async route => {
          await gate;
          await route.continue();
        }, { times: 1 });
        try {
          await search.fill(last);
          await page.getByTestId("search-button").click();
          await expect(results.getByRole("button")).toHaveCount(0);
        } finally {
          release();
        }
        // Anna is already in the household, so she is not offered.
        await expect(results.getByTestId(`add-person-button-${ids[1]}`)).toBeVisible({ timeout: 10000 });
        await expect(results.getByTestId(`add-person-button-${ids[0]}`)).toHaveCount(0);
        await results.getByTestId(`add-person-button-${ids[1]}`).click();

        // No retyping: the search and the remaining match are still there.
        await expect(search).toHaveValue(last);
        await expect(results.getByTestId(`add-person-button-${ids[1]}`)).toHaveCount(0);
        await results.getByTestId(`add-person-button-${ids[2]}`).click();
        await expect(page.locator("#householdMemberTable [data-testid=\"household-role-select\"]")).toHaveCount(3);

        await page.locator("button").getByText("Save").click();
        const box = page.locator("#householdBox");
        await expect(box.getByRole("link", { name: `Ben ${last}` })).toHaveCount(1, { timeout: 10000 });
        await expect(box.getByRole("link", { name: `Cara ${last}` })).toHaveCount(1);
      });
    });

    // ChurchAppsSupport#1448: Add Person asks title and mobile phone, and Add Household Member's
    // "Add New Person" also asks the household role, so staff don't reopen each new person.
    test.describe.serial("Add Person title, phone and household role", () => {
      const API = process.env.API_BASE || "http://localhost:8084";
      let ctx: APIRequestContext;
      let auth: { headers: { Authorization: string } };
      const created: string[] = [];

      test.beforeAll(async () => {
        ctx = await request.newContext();
        const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
        const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
        auth = { headers: { Authorization: "Bearer " + uc.jwt } };
        // A run that failed half way leaves its person behind, so its name would no longer come up empty.
        for (const term of ["Zebedeeroletest", "Titletest"]) {
          const found = await (await ctx.post(`${API}/membership/people/search`, { ...auth, data: { term } })).json();
          for (const p of found || []) await ctx.delete(`${API}/membership/people/${p.id}`, auth);
        }
      });

      test.afterAll(async () => {
        for (const id of created) await ctx.delete(`${API}/membership/people/${id}`, auth).catch(() => { });
        await ctx?.dispose();
      });

      test("Add Person saves a title and mobile phone", async ({ page }) => {
        await page.locator('[data-testid="create-person-title"]').fill("Dr");
        await page.locator('[name="first"]').fill("Zebedee");
        await page.locator('[name="last"]').fill("Titletest");
        await page.locator('[name="mobilePhone"]').fill("555-201-1448");
        await page.locator('[type="submit"]').click();
        await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/, { timeout: 10000 });
        const id = new URL(page.url()).pathname.split("/").pop()!;
        created.push(id);
        const person = await (await ctx.get(`${API}/membership/people/${id}`, auth)).json();
        expect(person.name.prefix).toBe("Dr");
        expect(person.contactInfo.mobilePhone).toContain("555");
      });

      test("Add New Person from a household asks the household role", async ({ page }) => {
        await openPersonRow(page, SEED_PEOPLE.DONALD);
        await page.waitForURL(/\/people\/(?!demographics|lists)[^/?#]+/);
        const donaldId = new URL(page.url()).pathname.split("/").pop()!;
        await page.locator('#householdBox button[aria-label="Edit"]').first().click();
        await page.locator('[data-testid="add-household-member-button"]').click();
        await page.locator('input[name="personAddText"]').fill("Zebedeeroletest");
        await page.locator('[data-testid="search-button"]').click();
        await page.getByRole("button", { name: /Add (a )?New Person/ }).click();
        const dialog = page.getByRole("dialog");
        await dialog.locator('[name="first"]').fill("Zebedeeroletest");
        await dialog.locator('[name="last"]').fill("Clark");
        await dialog.locator('[data-testid="create-person-title"]').fill("Mr");
        await dialog.locator('[data-testid="create-person-role"]').click();
        await page.getByRole("option", { name: "Child" }).click();
        await dialog.getByRole("button", { name: "Add" }).click();
        await expect(dialog).toHaveCount(0, { timeout: 10000 });

        // The new person goes straight into the household with the role picked in the dialog.
        const newRow = page.locator("#householdMemberTable tr").filter({ has: page.getByText("Zebedeeroletest Clark") });
        await expect(newRow.locator('[data-testid="household-role-select"]')).toContainText("Child", { timeout: 10000 });
        await page.locator("button").getByText("Save").click();
        await expect(page.locator("#householdBox").getByRole("link", { name: /Zebedeeroletest/ })).toHaveCount(1, { timeout: 10000 });

        const donald = await (await ctx.get(`${API}/membership/people/${donaldId}`, auth)).json();
        const members = await (await ctx.get(`${API}/membership/people/household/${donald.householdId}`, auth)).json();
        const person = members.find((m: any) => m.name?.first === "Zebedeeroletest");
        expect(person).toBeTruthy();
        created.push(person.id);
        expect(person.householdId).toBe(donald.householdId);
        expect(person.householdRole).toBe("Child");
        expect(person.name.prefix).toBe("Mr");
      });
    });

    test("should cancel editing person details", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(page.locator('[name="name.middle"]')).toHaveCount(0);
    });

    test("should edit person details", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      const middleName = page.locator('[name="name.middle"]');
      await expect(middleName).toBeVisible({ timeout: 10000 });
      await middleName.fill("Zacchaeus");
      await page.locator("button").getByText("Save").click();
      await expect(editBtn.first()).toBeVisible({ timeout: 10000 });
      await editBtn.first().click();
      await expect(middleName).toBeVisible({ timeout: 10000 });
      await expect(middleName).toHaveValue("Zacchaeus");
    });

    test("should accept and standardize phone numbers, including 555 and international", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      const saveForThisPerson = async () => {
        await page.locator("button").getByText("Save").click();
        // A changed home phone on a shared household offers to update the family too.
        const dialog = page.getByRole("dialog", { name: "Update Home Phone" });
        await expect(editBtn.first().or(dialog).first()).toBeVisible({ timeout: 10000 });
        if (await dialog.isVisible()) await dialog.getByRole("button", { name: "No", exact: true }).click();
        await expect(editBtn.first()).toBeVisible({ timeout: 10000 });
      };
      const homePhone = page.locator("#homePhone");
      await expect(homePhone).toBeVisible({ timeout: 10000 });
      // Phone labels load from localization (regression: keys pointed at a missing path).
      await expect(page.locator('label[for="homePhone"]')).toHaveText("Home");
      await expect(page.locator('label[for="mobilePhone"]')).toHaveText("Mobile");
      // Replace the existing value the way a user would: select-all then type.
      // Pin the country to US first — a prior run may have left an international number.
      // 555 numbers fail libphonenumber validation; saving must not be blocked (the original bug).
      await page.locator('button[aria-label="Change country"], .MuiTelInput-IconButton').first().click();
      await page.getByRole("option", { name: /United States/ }).click();
      await homePhone.click();
      await homePhone.press("ControlOrMeta+a");
      await homePhone.pressSequentially("5555552504");
      await expect(homePhone).toHaveValue("555 555 2504");
      await saveForThisPerson();
      // Reopen and confirm the formatted number persisted.
      await editBtn.first().click();
      const reopened = page.locator("#homePhone");
      await expect(reopened).toHaveValue("555 555 2504", { timeout: 10000 });
      // International numbers: switch country via the flag menu, then type the national number.
      await page.locator('button[aria-label="Change country"], .MuiTelInput-IconButton').first().click();
      await page.getByRole("option", { name: /United Kingdom/ }).click();
      await reopened.press("ControlOrMeta+a");
      await reopened.pressSequentially("2079460958");
      await expect(reopened).toHaveValue("20 7946 0958");
      await saveForThisPerson();
      await editBtn.first().click();
      await expect(page.locator("#homePhone")).toHaveValue("20 7946 0958", { timeout: 10000 });
    });

    test("should close the merge card, which offers no dead Save", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      const mergeBtn = page.locator("button").getByText("merge");
      await mergeBtn.click();
      const mergeBox = page.locator("#mergeBox");
      await expect(mergeBox).toContainText("Find person to merge");
      await expect(mergeBox.getByRole("button", { name: "Save" })).toHaveCount(0);
      await mergeBox.getByRole("button", { name: "Close" }).click();
      await expect(page.locator('[name="personAddText"]')).toHaveCount(0);
    });

    test("should merge person details", async ({ page }) => {
      test.slow();
      // Merging deletes the duplicate. Leave the seeded Moores available to the registration suite.
      const last = "Merge" + Date.now();
      const duplicate = "Zebedee " + last;
      const survivor = "Zacchaeus " + last;
      for (const first of ["Zebedee", "Zacchaeus"]) {
        await navigateToPeople(page);
        await page.locator('[name="first"]').fill(first);
        await page.locator('[name="last"]').fill(last);
        await page.locator('[name="email"]').fill(`merge-${first}-${last}@example.com`);
        await page.locator('[type="submit"]').click();
        await page.waitForURL(/\/people\/[^/]+/);
      }
      const survivorUrl = page.url();
      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      const mergeBtn = page.locator("button").getByText("merge");
      await mergeBtn.click();
      const mergeSearch = page.locator('[name="personAddText"]');
      await mergeSearch.fill(duplicate);
      const searchResponse = page.waitForResponse(
        (response) => response.url().includes("/people/search") && response.status() === 200,
        { timeout: 20000 }
      );
      // Merge box has its own Search button; scope to #mergeBox.
      await page.locator("#mergeBox").getByRole("button", { name: "Search" }).click();
      await searchResponse;
      // Anchor on expected household member result row.
      const duplicateRow = page.locator("#searchResults tr").filter({ hasText: duplicate }).first();
      await expect(duplicateRow).toBeVisible({ timeout: 20000 });
      await duplicateRow.locator('[data-testid="select-person-button"]').click();
      // Wait for modal to mount before clicking confirm.
      const confirmBtn = page.locator('[data-cy="confirm-merge"]');
      await expect(confirmBtn).toBeVisible({ timeout: 20000 });
      const mergeResponse = page.waitForResponse(
        (response) => response.url().endsWith("/people/merge") && response.request().method() === "POST" && response.status() === 200,
        { timeout: 30000 }
      );
      const navAfterMerge = page.waitForURL(/\/people(\?|$)/, { timeout: 30000 });
      await confirmBtn.click();
      await mergeResponse;
      await navAfterMerge;

      // Wait for the search to finish before asserting the duplicate disappeared.
      const results = page.waitForResponse(r => r.url().includes("/people/advancedSearch") && r.ok());
      await page.locator('input[name="searchText"]').fill(last);
      await results;
      const rows = page.locator("table tbody tr").filter({ hasText: last });
      await expect(rows).toHaveCount(1, { timeout: 10000 });
      await expect(rows).toContainText(survivor);
      await expect(rows).not.toContainText(duplicate);

      await page.goto(survivorUrl);
      await personDetailsEditButton(page).first().click();
      await page.locator("button").getByText("Delete").click();
      await confirmDelete(page);
      await page.waitForURL(/\/people(\?|$)/);
    });

    test("should delete person from details page", async ({ page }) => {
      // Create disposable person for deterministic delete target.
      await page.locator('[name="first"]').fill("Zacchaeus");
      await page.locator('[name="last"]').fill("Disposable");
      await page.locator('[name="email"]').fill("disposable@example.com");
      await page.locator('[type="submit"]').click();
      await page.waitForURL(/\/people\/[^/]+/, { timeout: 10000 });

      const editBtn = personDetailsEditButton(page);
      await editBtn.first().click();
      await page.locator("button").getByText("Delete").click();
      await confirmDelete(page);

      await page.waitForURL(/\/people(\?|$)/, { timeout: 10000 });
      const searchInput = page.locator('input[name="searchText"]');
      await searchInput.fill("Zacchaeus Disposable");
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );
      const results = page.locator("table tbody tr").filter({ hasText: "Zacchaeus Disposable" });
      await expect(results).toHaveCount(0);
    });

    test("should allow selecting multiple people for bulk delete", async ({ page }) => {
      test.slow();
      const suffix = Date.now().toString();
      const sharedLastName = `BulkDelete${suffix}`;
      const peopleToCreate = [
        { first: "Zacchaeus", last: sharedLastName, email: `bulk-delete-a-${suffix}@example.com` },
        { first: "Zebedee", last: sharedLastName, email: `bulk-delete-b-${suffix}@example.com` }
      ];

      for (const person of peopleToCreate) {
        await navigateToPeople(page);
        await page.locator('[name="first"]').fill(person.first);
        await page.locator('[name="last"]').fill(person.last);
        await page.locator('[name="email"]').fill(person.email);
        await page.locator('[type="submit"]').click();
        await page.waitForURL(/\/people\/[^/]+/, { timeout: 20000 });
      }

      await navigateToPeople(page);
      const searchInput = page.locator('input[name="searchText"]');
      const searched = page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 20000 }
      );
      await searchInput.fill(sharedLastName);
      await searched;

      const matchingRows = page.locator("table tbody tr").filter({ hasText: sharedLastName });
      await expect(matchingRows).toHaveCount(2, { timeout: 20000 });

      for (const person of peopleToCreate) {
        const row = page.locator("table tbody tr").filter({ hasText: `${person.first} ${sharedLastName}` }).first();
        await expect(row).toBeVisible({ timeout: 20000 });
        await row.getByRole("checkbox").check();
      }

      const bulkActionsBtn = page.getByTestId("bulk-actions-button");
      await expect(bulkActionsBtn).toBeVisible({ timeout: 20000 });
      await bulkActionsBtn.click();
      await page.getByTestId("bulk-action-delete").click();

      const confirmDialog = page.getByRole("dialog").filter({ hasText: "Delete Selected People" });
      await expect(confirmDialog).toBeVisible({ timeout: 20000 });
      await expect(confirmDialog.getByText("Are you sure you want to delete 2 selected people?")).toBeVisible({ timeout: 20000 });
      await confirmDialog.getByRole("button", { name: "Cancel" }).click();
      await expect(confirmDialog).toHaveCount(0, { timeout: 20000 });
      await expect(bulkActionsBtn).toBeVisible({ timeout: 20000 });
    });

    test("should bulk-update membership status for selected people", async ({ page }) => {
      const suffix = Date.now().toString();
      const sharedLastName = `BulkStatus${suffix}`;
      const peopleToCreate = [
        { first: "Bartholomew", last: sharedLastName, email: `bulk-status-a-${suffix}@example.com` },
        { first: "Barnabas", last: sharedLastName, email: `bulk-status-b-${suffix}@example.com` }
      ];

      for (const person of peopleToCreate) {
        await navigateToPeople(page);
        await page.locator('[name="first"]').fill(person.first);
        await page.locator('[name="last"]').fill(person.last);
        await page.locator('[name="email"]').fill(person.email);
        await page.locator('[type="submit"]').click();
        await page.waitForURL(/\/people\/[^/]+/, { timeout: 10000 });
      }

      await navigateToPeople(page);
      await page.locator('input[name="searchText"]').fill(sharedLastName);
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );

      const matchingRows = page.locator("table tbody tr").filter({ hasText: sharedLastName });
      await expect(matchingRows).toHaveCount(2, { timeout: 10000 });

      for (const person of peopleToCreate) {
        const row = page.locator("table tbody tr").filter({ hasText: `${person.first} ${sharedLastName}` }).first();
        await row.getByRole("checkbox").check();
      }

      await page.getByTestId("bulk-actions-button").click();
      await page.getByTestId("bulk-action-membershipStatus").click();

      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 10000 });
      await dialog.getByTestId("bulk-field-select").click();
      await page.getByRole("option", { name: "Member" }).click();

      const updateResponse = page.waitForResponse(
        (response) => response.url().includes("/people/bulk-update") && response.status() === 200,
        { timeout: 10000 }
      );
      await dialog.getByTestId("bulk-field-apply").click();
      await updateResponse;
      await expect(dialog).toHaveCount(0, { timeout: 10000 });
    });

    test("should bulk add and remove selected people from a group", async ({ page }) => {
      test.slow();
      const suffix = Date.now().toString();
      const sharedLastName = `BulkGroup${suffix}`;
      const groupName = `Zz Bulk ${suffix}`;
      const peopleToCreate = [
        { first: "Cleopas", last: sharedLastName, email: `bulk-group-a-${suffix}@example.com` },
        { first: "Cornelius", last: sharedLastName, email: `bulk-group-b-${suffix}@example.com` }
      ];

      for (const person of peopleToCreate) {
        await navigateToPeople(page);
        await page.locator('[name="first"]').fill(person.first);
        await page.locator('[name="last"]').fill(person.last);
        await page.locator('[name="email"]').fill(person.email);
        await page.locator('[type="submit"]').click();
        await page.waitForURL(/\/people\/[^/]+/, { timeout: 20000 });
      }

      const selectMatchingPeople = async () => {
        await navigateToPeople(page);
        const searched = page.waitForResponse(
          (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
          { timeout: 20000 }
        );
        await page.locator('input[name="searchText"]').fill(sharedLastName);
        await searched;
        const rows = page.locator("table tbody tr").filter({ hasText: sharedLastName });
        await expect(rows).toHaveCount(2, { timeout: 20000 });
        for (const person of peopleToCreate) {
          const row = page.locator("table tbody tr").filter({ hasText: `${person.first} ${sharedLastName}` }).first();
          await row.getByRole("checkbox").check();
        }
      };

      // Add both people to a brand-new group created inline.
      await selectMatchingPeople();
      await page.getByTestId("bulk-actions-button").click();
      await page.getByTestId("bulk-action-add-group").click();

      const addDialog = page.getByRole("dialog");
      await expect(addDialog).toBeVisible({ timeout: 20000 });
      await addDialog.getByTestId("bulk-create-group-toggle").check();
      await addDialog.getByRole("textbox", { name: "New group name" }).fill(groupName);

      const addResponse = page.waitForResponse(
        (response) => response.url().includes("/groupMembers/bulk-add") && response.status() === 200,
        { timeout: 20000 }
      );
      await addDialog.getByTestId("bulk-group-apply").click();
      const addBody = await (await addResponse).json();
      expect(addBody.count).toBe(2);
      await expect(addDialog).toHaveCount(0, { timeout: 20000 });

      // Remove the same people from that group.
      await selectMatchingPeople();
      await page.getByTestId("bulk-actions-button").click();
      await page.getByTestId("bulk-action-remove-group").click();

      const removeDialog = page.getByRole("dialog");
      await expect(removeDialog).toBeVisible({ timeout: 20000 });
      await removeDialog.getByTestId("bulk-group-select").click();
      await page.getByRole("option", { name: groupName }).click();

      const removeResponse = page.waitForResponse(
        (response) => response.url().includes("/groupMembers/bulk-remove") && response.status() === 200,
        { timeout: 20000 }
      );
      await removeDialog.getByTestId("bulk-group-apply").click();
      const removeBody = await (await removeResponse).json();
      expect(removeBody.count).toBe(2);
      await expect(removeDialog).toHaveCount(0, { timeout: 20000 });

      const ctx = await request.newContext();
      const loginRes = await ctx.post((process.env.API_BASE || "http://localhost:8084") + "/membership/users/login", { data: { email: "demo@b1.church", password: "password" } });
      const loginBody = await loginRes.json();
      const uc = (loginBody.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || loginBody.userChurches?.[0];
      const auth = { headers: { Authorization: "Bearer " + uc?.jwt } };
      const allGroups = await (await ctx.get((process.env.API_BASE || "http://localhost:8084") + "/membership/groups", auth)).json();
      const leaked = (Array.isArray(allGroups) ? allGroups : []).find((g: any) => g.name === groupName);
      if (leaked?.id) await ctx.delete(`${process.env.API_BASE || "http://localhost:8084"}/membership/groups/${leaked.id}`, auth);
      await ctx.dispose();
    });
  });

  test.describe("Print directory", () => {
    // Record what reaches the printer instead of opening the print dialog.
    async function printFromPeople(page: Page) {
      await page.context().addInitScript(() => {
        window.print = () => {
          (window as any).__printedText = document.querySelector(".directory-root")?.textContent || "";
        };
      });
      const popupPromise = page.waitForEvent("popup");
      await page.getByRole("button", { name: /^Print (Directory|Results)$/ }).click();
      const popup = await popupPromise;
      await popup.getByTestId("print-directory-print-button").click();
      await popup.waitForFunction(() => typeof (window as any).__printedText === "string", null, { timeout: 30000 });
      const text = await popup.evaluate(() => (window as any).__printedText as string);
      await popup.close();
      return text;
    }

    test("prints only the search results after a search", async ({ page }) => {
      const searchInput = page.locator('input[name="searchText"]');
      await searchInput.fill("Clark");
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );
      await expect(page.locator("table tbody tr").filter({ hasText: SEED_PEOPLE.DONALD }).first()).toBeVisible({ timeout: 10000 });
      await expect(page.locator("table tbody tr").filter({ hasText: "Smith" })).toHaveCount(0);

      const printed = await printFromPeople(page);
      expect(printed).toContain("Clark");
      expect(printed).not.toContain("Smith");
    });

    test("prints the full directory when no search is active", async ({ page }) => {
      await expect(page.getByTestId("people-results-bar")).toBeVisible({ timeout: 10000 });
      const printed = await printFromPeople(page);
      expect(printed).toContain("Clark");
      expect(printed).toContain("Smith");
    });
  });

  test.describe("People — edge-case affordances", () => {
    test("person profile exposes a top-level Edit button for contact info", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      // The identity panel exposes Edit profile for people with edit permission.
      await expect(personDetailsEditButton(page).first()).toBeVisible({ timeout: 10000 });
    });

    test("profile Email button opens the templated email composer for that person", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const personId = new URL(page.url()).pathname.split("/").filter(Boolean).pop();

      // Never send real email: answer the approval check and the send itself locally.
      await page.route("**/emailTemplates/sendStatus", (route) => route.fulfill({ json: { approved: true, paused: false, remaining: 100 } }));
      let posted: any = null;
      await page.route("**/emailTemplates/send", async (route) => {
        posted = route.request().postDataJSON();
        await route.fulfill({ json: { recipientCount: 1, successCount: 1, failCount: 0, noEmailCount: 0, totalMembers: 1 } });
      });

      await page.locator('[data-testid="email-person-button"]').click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: /^Email (Mr\. )?Donald Clark$/ })).toBeVisible({ timeout: 10000 });
      await expect(dialog.getByText(`Sending to ${SEED_PEOPLE.DONALD_EMAIL}`)).toBeVisible();
      await expect(dialog.locator('[data-testid="open-mail-app"]')).toBeVisible();

      await expect(dialog.getByLabel("Subject")).toHaveAttribute("placeholder", "e.g. Hello {{firstName}}, update from {{churchName}}");
      await dialog.getByLabel("Subject").fill("Hello from Grace");
      // The second row of merge-field chips writes into the body.
      await dialog.getByText("First Name", { exact: true }).nth(1).click();
      const sendButton = dialog.getByRole("button", { name: "Send Email" });
      await expect(sendButton).toBeEnabled();
      await sendButton.click();

      await expect(dialog.getByText("Sent to 1 of 1 recipient.")).toBeVisible({ timeout: 10000 });
      expect(posted.personIds).toEqual([personId]);
      expect(posted.groupId).toBeUndefined();
      expect(posted.subject).toBe("Hello from Grace");
      expect(posted.htmlContent).toContain("{{firstName}}");
    });

    test("profile Email window waits for the review check before showing the editor", async ({ page }) => {
      let release: () => void = () => {};
      const gate = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/emailTemplates/sendStatus", async (route) => {
        await gate;
        await route.fulfill({ json: { approved: false, paused: false, remaining: 0 } });
      });
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      await page.locator('[data-testid="email-person-button"]').click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible({ timeout: 10000 });
      await expect(dialog.getByLabel("Subject")).toHaveCount(0);
      release();
      await expect(page.getByTestId("request-email-review")).toBeVisible({ timeout: 10000 });
      await expect(dialog.getByLabel("Subject")).toHaveCount(0);
    });

    test("search with no matches renders an empty results state", async ({ page }) => {
      const searchInput = page.locator('input[name="searchText"]');
      await searchInput.fill("Zzzzz Nonexistent Surname");
      await page.waitForResponse(
        (response) => response.url().includes("/people/advancedSearch") && response.status() === 200,
        { timeout: 10000 }
      );
      // Result table shows zero rows or explicit no-match state.
      await expect(page.locator("table tbody tr").filter({ hasText: "Zzzzz" })).toHaveCount(0);
    });

    test("person all-attendance view is accessible and shows visit history container", async ({ page }) => {
      await openPersonRow(page, SEED_PEOPLE.DONALD);
      const attBtn = page.getByTestId("person-attendance-all");
      await attBtn.click();
      // Renders Table or empty-state <h6>.
      const rows = page.locator("table tbody tr").first();
      const empty = page.getByText(/No attendance/i);
      await expect(rows.or(empty)).toBeVisible({ timeout: 10000 });
    });
  });
});

// People page papercuts: Demographics drill-down, singular counts, clickable Advanced field names.
loggedInTest.describe("People page papercuts", () => {
  loggedInTest("a Demographics slice opens People filtered to that slice", async ({ page }) => {
    await page.goto("/people/demographics");
    const card = page.locator(".MuiCard-root").filter({ has: page.getByRole("heading", { name: "Marital Status" }) });
    const legend = card.locator("svg text").filter({ hasText: /^Widowed$/ });
    await expect(legend).toBeVisible({ timeout: 20000 });
    await legend.click();
    await page.waitForURL(/\/people$/);
    await expect(page.getByTestId("people-results-bar")).toContainText(/people/, { timeout: 15000 });
    // The filtered list used to show briefly, then the page remounted and refetched everyone.
    await page.waitForLoadState("networkidle");
    // Demo seed has five widowed people.
    await expect(page.getByTestId("people-results-bar")).toContainText("· 5 people");
  });
});

test.describe("People results and Advanced search", () => {
  test("a one-person result says household and person in the singular", async ({ page }) => {
    await page.locator('input[name="searchText"]').fill("Donald Clark");
    const bar = page.getByTestId("people-results-bar");
    await expect(bar).toContainText(/^1 household/, { timeout: 15000 });
    await expect(bar).toContainText("1 household · 1 person");
  });

  test("clicking an Advanced search field name ticks its box", async ({ page }) => {
    await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();
    const row = page.locator("#peopleSearch-advanced").getByText("Middle Name", { exact: true });
    await expect(row).toBeVisible({ timeout: 10000 });
    await row.click();
    await expect(page.locator("span").getByText("1 active:")).toHaveCount(1);
  });
});

// The columns dialog only picks columns, so it is not labeled as filters.
test.describe("People columns dialog", () => {
  test("is labeled for columns, not filters", async ({ page }) => {
    await page.locator('[data-testid="columns-button"]').click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Select Columns" })).toBeVisible({ timeout: 10000 });
    await expect(dialog.getByRole("button", { name: "Done" })).toBeVisible();
    await expect(dialog.getByText("Apply Filters")).toHaveCount(0);
  });
});

// In dark mode the attendance printout keeps dark text on white paper under the church letterhead.
loggedInTest.describe("Person attendance print", () => {
  loggedInTest("prints dark text under the church letterhead in dark mode", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("b1admin-theme-mode", "dark"));
    await mockChurchLogo(page);
    await page.goto("/people/PER00000080?view=attendance");
    const sheet = page.locator(".attendance-print");
    await expect(sheet).toBeVisible({ timeout: 15000 });
    await page.emulateMedia({ media: "print" });

    const title = sheet.getByText("Donald Clark — Attendance");
    await expect(title).toBeVisible();
    const color = await title.evaluate((n) => getComputedStyle(n).color);
    const [r, g, b] = (color.match(/\d+/g) || []).map(Number);
    expect(Math.max(r, g, b), `text color ${color}`).toBeLessThan(110);
    await expect(sheet.locator('[data-testid="print-church-logo"]')).toBeVisible();
  });
});

// In dark mode a printed form answer box must print on a light fill, since print text is dark.
loggedInTest.describe("Person form answers print", () => {
  loggedInTest("print on a light background in dark mode", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("b1admin-theme-mode", "dark"));
    await page.goto("/people/PER00000079?view=forms&form=FRM00000001");
    const answer = page.getByTestId("display-box-content").getByText("brian.harris@email.com");
    await expect(answer).toBeVisible({ timeout: 15000 });
    await page.emulateMedia({ media: "print" });

    const bg = await answer.evaluate((n) => getComputedStyle(n.parentElement as Element).backgroundColor);
    const [r, g, b] = (bg.match(/\d+/g) || []).map(Number);
    expect(Math.min(r, g, b), `answer box background ${bg}`).toBeGreaterThan(200);
  });
});

// GET /donations?personId= drops gifts to non-deductible funds (a statement filter); the person
// giving card passes includeNonDeductible=1 so those gifts still show on the record.
loggedInTest.describe("Person giving card - non-deductible funds", () => {
  const API = process.env.API_BASE || "http://localhost:8084";
  const DONOR_ID = "PER00000080"; // Donald Clark
  const FUND_NAME = "Issue 1248 Test Fund";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let fundId: string;
  let donationId: string;

  loggedInTest.beforeAll(async () => {
    ctx = await request.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001");
    expect(uc?.jwt).toBeTruthy();
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };

    // Make sure the church has not hidden giving on person records.
    const settings = await (await ctx.get(`${API}/membership/settings`, auth)).json();
    const hideSetting = (settings || []).find((s: any) => s.keyName === "hideGivingOnPerson");
    if (hideSetting?.id) await ctx.delete(`${API}/membership/settings/${hideSetting.id}`, auth);

    const fundRes = await ctx.post(`${API}/giving/funds`, { ...auth, data: [{ name: FUND_NAME, taxDeductible: false }] });
    expect(fundRes.status()).toBe(200);
    fundId = (await fundRes.json())[0].id;

    const batches = await (await ctx.get(`${API}/giving/donationbatches`, auth)).json();
    expect(batches.length).toBeGreaterThan(0);

    // The card lists this year's gifts by local date; on the evening of Dec 31 the UTC date is already next year.
    const now = new Date();
    const localToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const donationRes = await ctx.post(`${API}/giving/donations`, {
      ...auth,
      data: [{ batchId: batches[0].id, personId: DONOR_ID, donationDate: localToday, amount: 2, currency: "usd", method: "Check", methodDetails: "1248" }]
    });
    expect(donationRes.status()).toBe(200);
    donationId = (await donationRes.json())[0].id;

    const fdRes = await ctx.post(`${API}/giving/funddonations`, { ...auth, data: [{ donationId, fundId, amount: 2 }] });
    expect(fdRes.status()).toBe(200);
  });

  loggedInTest.afterAll(async () => {
    if (donationId) await ctx.delete(`${API}/giving/donations/${donationId}`, auth);
    if (fundId) await ctx.delete(`${API}/giving/funds/${fundId}`, auth);
    await ctx.dispose();
  });

  loggedInTest("lists a gift to a non-deductible fund on the person giving card", async ({ page }) => {
    await page.goto(`/people/${DONOR_ID}`);
    const card = page.locator('[data-testid="person-giving-section"]');
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card).toContainText(FUND_NAME, { timeout: 15000 });
  });
});

// A person's "date added" is stamped when the record is created, so only people added from now
// on carry one; the seeded people (Donald Clark) predate it and show nothing.
loggedInTest.describe("Person date added and record dates", () => {
  // One worker, so the person made in beforeAll is the only "Zebedee Newcomer".
  loggedInTest.describe.configure({ mode: "default" });
  const API = process.env.API_BASE || "http://localhost:8084";
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let personId: string;

  loggedInTest.beforeAll(async () => {
    ctx = await request.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    const res = await ctx.post(`${API}/membership/people`, { ...auth, data: [{ name: { first: "Zebedee", last: "Newcomer" }, contactInfo: {}, membershipStatus: "Visitor" }] });
    expect(res.status()).toBe(200);
    personId = (await res.json())[0].id;
  });

  loggedInTest.afterAll(async () => {
    if (personId) await ctx.delete(`${API}/membership/people/${personId}`, auth);
    await ctx.dispose();
  });

  loggedInTest.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("people.view", "table"));
  });

  loggedInTest("Select Columns offers Date Added and the table shows it", async ({ page }) => {
    await page.goto("/people");
    const searchText = page.locator('input[name="searchText"]');
    await expect(searchText).toBeVisible({ timeout: 30000 });
    await searchText.fill("Zebedee Newcomer");
    await expect(page.locator("table tbody tr").filter({ hasText: "Zebedee Newcomer" })).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="columns-button"]').click();
    const dialog = page.getByRole("dialog");
    await dialog.getByTestId("column-checkbox-dateAdded").click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("columnheader", { name: "Date Added" })).toBeVisible();
    await expect(page.locator("table tbody tr").filter({ hasText: "Zebedee Newcomer" })).toContainText(String(new Date().getFullYear()));
  });

  loggedInTest("the profile shows when the person was added, and nothing for older people", async ({ page }) => {
    await page.goto(`/people/${personId}`);
    await expect(page.getByTestId("person-date-added")).toHaveText(new RegExp(`^Added .*${new Date().getFullYear()}`), { timeout: 15000 });
    await page.goto("/people/PER00000080");
    await expect(page.getByTestId("person-identity")).toContainText("Donald Clark", { timeout: 15000 });
    await expect(page.getByTestId("person-date-added")).toHaveCount(0);
  });

  loggedInTest("Advanced search finds people added in the last N days", async ({ page }) => {
    await page.goto("/people");
    const advancedButton = page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true });
    await expect(advancedButton).toBeVisible({ timeout: 30000 });
    await advancedButton.click();
    const advanced = page.locator("#peopleSearch-advanced");
    await advanced.getByText("Membership & Groups", { exact: true }).click();
    await advanced.getByText("Date Added", { exact: true }).click();
    const days = page.getByTestId("filter-days-dateAdded");
    await expect(days).toHaveValue("30");
    const searched = page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 10000 });
    await days.fill("7");
    await searched;
    await expect(page.locator("table tbody tr").filter({ hasText: "Zebedee Newcomer" })).toBeVisible({ timeout: 10000 });
    await expect(page.locator("table tbody tr").filter({ hasText: "Donald Clark" })).toHaveCount(0);
  });

  loggedInTest("the Groups card shows the date the person joined each group", async ({ page }) => {
    await page.goto("/people/PER00000080");
    // Other specs add Donald to more groups, so read the seeded one.
    const ushers = page.getByRole("listitem").filter({ hasText: "Ushers Ministry" });
    await expect(ushers.getByTestId("group-joined-date")).toHaveText(/^Joined .*2024/, { timeout: 15000 });
  });

  loggedInTest("a form filled out once shows its submission date", async ({ page }) => {
    // Brian Harris has a single Visitor Information Card submission.
    await page.goto("/people/PER00000079?view=forms&form=FRM00000001");
    await expect(page.getByTestId("submission-date")).toHaveText(/^Submitted .*2025/, { timeout: 15000 });
    await expect(page.getByTestId("submission-picker")).toHaveCount(0);
  });
});

// ChurchAppsSupport#1425: read a child and each person's standing off the list without opening the profile.
test.describe("People table status and household role", () => {
  const STATUSES = ["Visitor", "Guest", "Regular Attendee", "Member", "Staff", "Inactive", "Deceased"];
  const chipColors = (chip: Locator) => chip.evaluate((el) => {
    const style = getComputedStyle(el);
    return style.color + " on " + style.backgroundColor;
  });

  test("a child shows a Child tag beside the status, and an adult does not", async ({ page }) => {
    await page.getByTestId("people-view-table").click();
    await page.locator('input[name="searchText"]').fill("Smith");
    const child = page.locator("#peopleTable tbody tr").filter({ hasText: "James Smith" }).first();
    await expect(child.getByTestId("person-child-tag")).toHaveText("Child", { timeout: 10000 });
    await expect(child.getByText("Member", { exact: true })).toBeVisible();
    const adult = page.locator("#peopleTable tbody tr").filter({ hasText: "John Smith" }).first();
    await expect(adult).toBeVisible();
    await expect(adult.getByTestId("person-child-tag")).toHaveCount(0);
  });

  test("all seven membership statuses have their own colour, and the profile matches the list", async ({ page }) => {
    // Inactive and Deceased only show with the toggle on (ChurchAppsSupport#1742).
    await page.addInitScript(() => localStorage.setItem("people.includeInactive", "true"));
    await page.route(/\/membership\/people\/list/, async (route) => {
      const response = await route.fetch();
      const people = await response.json();
      await route.fulfill({ response, json: people.map((p: Record<string, unknown>, i: number) => (i < STATUSES.length ? { ...p, membershipStatus: STATUSES[i] } : p)) });
    });
    await page.route(/\/membership\/people\/[^/?]+$/, async (route) => {
      if (route.request().method() !== "GET" || route.request().url().endsWith("/list")) return route.continue();
      const response = await route.fetch();
      const person = await response.json();
      await route.fulfill({ response, json: { ...person, membershipStatus: "Guest" } });
    });
    await page.goto("/people");
    await page.getByTestId("people-view-table").click();

    const rows = page.locator("#peopleTable tbody tr");
    const colors: Record<string, string> = {};
    for (const status of STATUSES) {
      const chip = rows.getByText(status, { exact: true }).first();
      await expect(chip).toBeVisible({ timeout: 10000 });
      colors[status] = await chipColors(chip);
    }
    expect(new Set(Object.values(colors)).size, JSON.stringify(colors)).toBe(STATUSES.length);

    await openPersonRow(page, SEED_PEOPLE.DONALD);
    const profileChip = page.getByTestId("person-identity").getByText("Guest", { exact: true });
    await expect(profileChip).toBeVisible({ timeout: 10000 });
    expect(await chipColors(profileChip)).toBe(colors.Guest);
  });
});

test.describe("Person requests & registrations", () => {
  test.describe.configure({ mode: "serial" });
  const API_BASE = process.env.API_BASE || "http://localhost:8084";
  let api: APIRequestContext;
  let auth: { headers: Record<string, string> };
  let demoPersonId = "";
  let requestId = "";

  test.beforeAll(async () => {
    api = await request.newContext();
    const login = await (await api.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = login.userChurches.find((c: any) => c.church?.id === "CHU00000001");
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    demoPersonId = uc.person.id;
    const start = new Date(Date.now() + 30 * 86400000);
    const end = new Date(start.getTime() + 2 * 3600000);
    const created = await (await api.post(`${API_BASE}/content/events/request`, { ...auth, data: { title: "ZACCHAEUS Youth Retreat", description: "Overnight lock-in for the youth group with games and pizza", start, end, roomIds: ["RM000000001"] } })).json();
    requestId = created.event.id;
  });

  test.afterAll(async () => {
    if (requestId) await api.delete(`${API_BASE}/content/events/${requestId}`, auth);
    await api.dispose();
  });

  test("a person's registrations show on their record", async ({ page }) => {
    await openPersonRow(page, "Roberto Gonzalez");
    const section = page.getByTestId("person-requests-section");
    await expect(section.getByRole("heading", { name: "Requests & registrations" })).toBeVisible({ timeout: 10000 });
    const row = section.locator("tbody tr").filter({ hasText: "Missions Conference" });
    await expect(row).toContainText("Registration · 2 people");
    await expect(row).toContainText("Registered");
  });

  test("a person's event request shows with its status and in All requests", async ({ page }) => {
    await page.goto(`/people/${demoPersonId}`);
    const section = page.getByTestId("person-requests-section");
    const row = section.locator("tbody tr").filter({ hasText: "ZACCHAEUS Youth Retreat" });
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(row).toContainText("Event request · Sanctuary");
    await expect(row).toContainText("Pending");
    await page.getByTestId("person-requests-all").click();
    await expect(page).toHaveURL(/view=requests/);
    await expect(page.getByTestId("person-requests-section").locator("tbody tr").filter({ hasText: "ZACCHAEUS Youth Retreat" })).toBeVisible();
    await expect(page.getByTestId("person-record-back")).toBeVisible();
  });

  // #1585: staff see what the member asked for, not only the title and status.
  test("a person's event request shows the description they entered", async ({ page }) => {
    await page.goto(`/people/${demoPersonId}`);
    const description = page.getByTestId("person-requests-table").getByTestId(`person-request-description-${requestId}`);
    await expect(description).toHaveText("Overnight lock-in for the youth group with games and pizza", { timeout: 10000 });
  });
});

// The two live Stripe tests above still require a provider account. These exercise the
// actual Admin forms with a local Stripe.js boundary and no access to the payment API.
loggedInTest.describe("Person giving — local payment provider", () => {
  const gateway = { id: "fixture-gateway", provider: "Stripe", publicKey: "pk_test_fixture", currency: "usd" };

  async function openMethods(page: Page, method: "card" | "bank") {
    await page.route(/^https:\/\/[^/]*stripe\.com\//, route => route.abort());
    await page.addInitScript(() => {
      // React Stripe Elements uses these methods to recognize and mount its client.
      const unexpected = () => { throw new Error("Unexpected payment operation"); };
      Object.assign(window, { Stripe: (key: string) => {
        if (key !== "pk_test_fixture") return unexpected();
        const field = {
          mount: (host: HTMLElement) => { host.textContent = "Fixture card ending 4242"; },
          destroy() {}
        };
        let collected = false;
        return {
          elements: () => ({ create: () => field, getElement: () => field }),
          createToken: unexpected,
          confirmCardPayment: unexpected,
          createPaymentMethod: async (details: { type: string; card: unknown }) => {
            if (details.type !== "card" || details.card !== field) return unexpected();
            return { paymentMethod: { id: "pm_fixture" } };
          },
          collectBankAccountForSetup: async ({ clientSecret, params }: { clientSecret: string; params: { payment_method_type: string } }) => {
            if (clientSecret !== "fixture-secret" || params.payment_method_type !== "us_bank_account") return unexpected();
            collected = true;
            return { setupIntent: { payment_method: "pm_fixture_bank" } };
          },
          confirmUsBankAccountSetup: async (secret: string) => {
            if (!collected || secret !== "fixture-secret") return unexpected();
            return { setupIntent: { status: "succeeded" } };
          }
        };
      } });
    });
    const calls: Record<string, unknown>[] = [];
    await page.route("**/giving/**", async route => {
      const req = route.request();
      const path = new URL(req.url()).pathname;
      if (path.endsWith("/giving/gateways")) return route.fulfill({ json: [gateway] });
      if (path.includes("/donate/gateways/")) return route.fulfill({ json: { gateways: [gateway] } });
      if (path.includes("/paymentmethods/personid/")) {
        const saved = { id: method === "card" ? "pm_fixture" : "pm_fixture_bank", type: method, provider: "stripe", name: "Fixture", last4: method === "card" ? "4242" : "6789" };
        return route.fulfill({ json: calls.length ? [saved] : [] });
      }
      const action = method === "card" ? "addcard" : "ach-setup-intent";
      if (req.method() === "POST" && path.endsWith("/paymentmethods/" + action)) {
        calls.push(req.postDataJSON());
        return route.fulfill({ json: method === "card" ? { paymentMethod: { id: "pm_fixture" } } : { clientSecret: "fixture-secret" } });
      }
      if (path.includes("/paymentmethods/") || req.method() !== "GET") return route.abort();
      return route.continue();
    });
    await page.goto("/people");
    await openPersonRow(page, SEED_PEOPLE.DONALD);
    const personId = new URL(page.url()).pathname.split("/").pop();
    await page.getByTestId("person-giving-all").click();
    await page.getByTestId("giving-payment-methods").click();
    await page.locator("#addBtnGroup").click();
    await page.getByLabel("add-" + method, { exact: true }).click();
    return { calls, personId };
  }

  loggedInTest("submits a card token for the selected person and refreshes saved methods", async ({ page }) => {
    const { calls, personId } = await openMethods(page, "card");
    await expect(page.getByText("Fixture card ending 4242")).toBeVisible();
    await page.locator("#input-box").getByLabel("save-button").click();
    await expect(page.getByText("Fixture ****4242")).toBeVisible();
    expect(calls).toEqual([expect.objectContaining({ personId, id: "pm_fixture", gatewayId: gateway.id })]);
  });

  loggedInTest("collects and confirms a bank setup intent before showing the bank account", async ({ page }) => {
    const { calls, personId } = await openMethods(page, "bank");
    await page.getByRole("button", { name: "Connect Bank Account" }).click();
    await expect(page.getByText("Fixture ****6789")).toBeVisible();
    expect(calls).toEqual([expect.objectContaining({ personId, gatewayId: gateway.id, email: SEED_PEOPLE.DONALD_EMAIL })]);
  });
});
