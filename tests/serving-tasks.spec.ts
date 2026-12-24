import { type Page, request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { confirmDelete, personAddButton } from "./helpers/fixtures";

// Several edits save the whole seeded task (TSK00000001) or its reminder
// (TSK00000003). Concurrent submissions can overwrite a different field.
test.describe.configure({ mode: "default" });

// A church can include an honorific in the display name. Check that the exact
// name picked for the intended person is carried into the task and history.
async function pickAssignee(page: Page, name: "Donald Clark" | "Demo User") {
  await page.locator('[name="personAddText"]').fill(name);
  await page.getByTestId("search-button").click();
  const id = name === "Donald Clark" ? "PER00000080" : "PER00000082";
  const button = page.getByTestId("add-person-button-" + id);
  const row = page.getByRole("row").filter({ has: button });
  const displayName = await row.getByRole("button").filter({ hasText: name }).innerText();
  await button.click();
  return displayName;
}

// Issue #1259: workflow "Send email" bell notifications were saved as tasks pointing at the
// email template id, so clicking one opened /serving/tasks/<templateId> and the page crashed.

test("task link to something that is not a task shows Task not found", async ({ page }) => {
  await page.goto("/serving/tasks/ETP00000001");
  await expect(page.getByText("Task not found")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/Cannot read properties of undefined/)).toHaveCount(0);
});

// Issue #1407: a hand-made task had no way to get a due date.
test("a hand-made task can be given a due date", async ({ page }) => {
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  await expect(page.getByLabel("Due date")).toBeVisible({ timeout: 15000 });

  await page.goto("/serving/tasks/TSK00000001");
  const due = page.locator('[data-testid="task-due-input"] input');
  await expect(due).toBeVisible({ timeout: 15000 });
  const saved = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/doing/tasks"));
  await due.fill("2030-01-15");
  await due.blur();
  expect((await saved).ok()).toBeTruthy();
  await page.reload();
  await expect(page.locator('[data-testid="task-due-input"] input')).toHaveValue("2030-01-15", { timeout: 15000 });
});

// Issue #1395: a to-do that is not about any person or group. "Associate with" used to be
// required and defaulted to the signed-in user; it is optional now and can be cleared.
test("a task can be created with no person or group", async ({ page }) => {
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  const associate = page.locator('[data-testid="associate-with-input"] input');
  await expect(associate).toBeVisible({ timeout: 15000 });
  await expect(associate).toHaveValue("");

  await page.locator('[data-testid="assign-to-input"]').click();
  await pickAssignee(page, "Demo User");
  await page.locator('[data-testid="content-picker-done"]').click();

  await page.locator('[name="title"]').fill("Order more coffee");
  await page.locator("button").getByText("Save").click();

  const row = page.locator('[data-testid="task-list"] tr', { hasText: "Order more coffee" });
  await expect(row).toBeVisible({ timeout: 15000 });
  await expect(row).toContainText("Not specified");
});

test("a task's person or group can be cleared", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000001");
  await page.locator('[data-testid="task-associate"]').click();
  const saved = page.waitForResponse(r => r.request().method() === "POST" && r.url().endsWith("/doing/tasks"));
  await page.getByRole("button", { name: "No person or group" }).click();
  expect((await saved).ok()).toBeTruthy();
  const label = page.locator('[data-testid="task-associated-label"]');
  await expect(label).toHaveText("Not specified", { timeout: 15000 });
  await page.reload();
  await expect(label).toHaveText("Not specified", { timeout: 15000 });
});

// Issue #1562: reassigning a task from the task page saved silently, so the new assignee was never told.
test("reassigning a task notifies the new assignee", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000001");
  await page.locator('[data-testid="task-assign"]').click();
  const notification = page.waitForRequest((req) => req.method() === "POST" && req.url().includes("/notifications/create"), { timeout: 15000 });
  const donald = await pickAssignee(page, "Donald Clark");
  const body = (await notification).postDataJSON();
  expect(body.peopleIds).toEqual(["PER00000080"]);
  expect(body.contentType).toBe("task");
  expect(body.contentId).toBe("TSK00000001");
  await expect(page.locator('[data-testid="task-assigned-label"]')).toHaveText(donald, { timeout: 15000 });
});

// ChurchAppsSupport#1574: the task page shows the phone and email of the person the task is about,
// and the person picker shows results as you type.
test("a task about a person shows their phone and email", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000104");
  const identity = page.locator('[data-testid="task-identity"]');
  await expect(identity.locator('[data-testid="card-contact-phone"]')).toHaveAttribute("href", "tel:(217) 555-0106", { timeout: 15000 });
  await expect(identity.locator('[data-testid="card-contact-email"]')).toHaveAttribute("href", "mailto:sarah.smith@email.com");
});

test("the task person picker searches as you type", async ({ page }) => {
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  await page.locator('[data-testid="assign-to-input"]').click();
  await page.locator('[name="personAddText"]').fill("Donald");
  // Without a typed search the list keeps showing recent people, so only Donalds means it searched.
  await expect(personAddButton(page, "Donald Clark")).toBeVisible({ timeout: 15000 });
  await expect(page.locator("#householdMemberAddTable tr").filter({ hasNotText: "Donald" })).toHaveCount(0);
});

test("the task group picker filters as you type with no Search button", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000001");
  await page.locator('[data-testid="task-associate"]').click();
  await page.getByRole("tab", { name: "Group" }).click();
  const field = page.locator('[name="groupSearchText"]');
  await expect(field).toBeVisible({ timeout: 15000 });
  await field.fill("Youth");
  await expect(page.getByRole("dialog").getByRole("button", { name: "Search" })).toHaveCount(0);
  await expect(page.getByRole("dialog").getByText(/Youth/).first()).toBeVisible();
});

// ChurchAppsSupport#1577: the task page shows the exact creation time, keeps a history of reassignments,
// and lets people with Edit All Cards & Tasks rename or delete any task.
const TASKS_API = (process.env.API_BASE || "http://localhost:8084") + "/doing/tasks";

async function createTask(title: string, status = "Open") {
  const ctx = await request.newContext();
  const login = await ctx.post(`${process.env.API_BASE || "http://localhost:8084"}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  const jwt = (await login.json()).userChurches?.find((uc: any) => uc.church?.id === "CHU00000001")?.jwt as string;
  const res = await ctx.post(TASKS_API, {
    headers: { Authorization: "Bearer " + jwt },
    data: [{ title, status, dateClosed: status === "Closed" ? new Date() : undefined, createdByType: "person", createdById: "PER00000080", createdByLabel: "Donald Clark", assignedToType: "person", assignedToId: "PER00000080", assignedToLabel: "Donald Clark" }]
  });
  const id = (await res.json())[0].id as string;
  await ctx.dispose();
  return id;
}

test("a task shows its full creation date and time", async ({ page }) => {
  const id = await createTask("Check the projector bulbs " + Date.now());
  await page.goto("/serving/tasks/" + id);
  const identity = page.locator('[data-testid="task-identity"]');
  await expect(identity.getByText(/Created [A-Z][a-z]{2} \d{1,2}, \d{4},? \d{1,2}:\d{2}\s?[AP]M by Donald Clark/)).toBeVisible({ timeout: 15000 });
});

// ChurchAppsSupport#1800: Created and Closed at the top of a task were shown in UTC while History showed local time.
test.describe("in a non-UTC time zone", () => {
  test.use({ timezoneId: "America/Chicago" });

  test("a task shows its Created and Closed times in local time", async ({ page }) => {
    const id = await createTask("Lock the side doors " + Date.now(), "Closed");
    const ctx = await request.newContext();
    const login = await ctx.post(`${process.env.API_BASE || "http://localhost:8084"}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    const jwt = (await login.json()).userChurches?.find((uc: { church?: { id?: string }; jwt?: string }) => uc.church?.id === "CHU00000001")?.jwt as string;
    const task = await (await ctx.get(TASKS_API + "/" + id, { headers: { Authorization: "Bearer " + jwt } })).json();
    await ctx.dispose();
    const local = (iso: string) => {
      const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
      return `${p.month} ${p.day}, ${p.year} ${p.hour}:${p.minute} ${p.dayPeriod}`;
    };
    await page.goto("/serving/tasks/" + id);
    const identity = page.locator('[data-testid="task-identity"]');
    await expect(identity.getByText("Created " + local(task.dateCreated) + " by Donald Clark")).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="task-closed-on"]')).toContainText(local(task.dateClosed));
  });
});

test("an admin can rename any task and the title sticks", async ({ page }) => {
  const id = await createTask("Order new hymnals " + Date.now());
  await page.goto("/serving/tasks/" + id);
  await page.locator('[data-testid="task-edit-title"]').click({ timeout: 15000 });
  const input = page.locator('[data-testid="task-title-input"] input');
  const renamed = "Order new hymnals and bookmarks " + Date.now();
  await input.fill(renamed);
  await page.locator('[data-testid="task-title-save"]').click();
  await expect(page.locator("#page-header-title")).toHaveText(renamed, { timeout: 15000 });
  await page.reload();
  await expect(page.locator("#page-header-title")).toHaveText(renamed, { timeout: 15000 });
});

test("reassigning a task adds a history line", async ({ page }) => {
  const id = await createTask("Call the plumber " + Date.now());
  await page.goto("/serving/tasks/" + id);
  await page.locator('[data-testid="task-assign"]').click({ timeout: 15000 });
  const demo = await pickAssignee(page, "Demo User");
  await expect(page.locator('[data-testid="task-assigned-label"]')).toHaveText(demo, { timeout: 15000 });
  await expect(page.locator('[data-testid="task-history"]')).toContainText("Reassigned from Donald Clark to " + demo, { timeout: 15000 });
});

test("an admin can delete a closed task", async ({ page }) => {
  const title = "Old closed task " + Date.now();
  const id = await createTask(title, "Closed");
  await page.goto("/serving/tasks/" + id);
  await expect(page.locator('[data-testid="task-identity"]').getByText(/^Closed [A-Z][a-z]{2} \d{1,2}, \d{4}/)).toBeVisible({ timeout: 15000 });
  await page.locator('[data-testid="task-delete"]').click();
  await confirmDelete(page);
  await expect(page).toHaveURL(/\/serving\/tasks$/, { timeout: 15000 });
  await page.goto("/serving/tasks/" + id);
  await expect(page.getByText("Task not found")).toBeVisible({ timeout: 15000 });
});

// ChurchAppsSupport#1584: a Send now button beside Save Reminders sends the saved task reminder right away.
test("a task reminder can be sent now to the assignee", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000003");
  await page.locator('[data-testid="task-assign"]').click();
  const donald = await pickAssignee(page, "Donald Clark");
  await expect(page.locator('[data-testid="task-assigned-label"]')).toHaveText(donald, { timeout: 15000 });

  await page.locator('[data-testid="task-reminders-toggle"]').click();
  const toggle = page.locator('[data-testid="task-reminder-enabled-toggle"] input');
  if (!(await toggle.isChecked())) await toggle.check();
  const sendNow = page.locator('[data-testid="task-reminder-send-now-button"]');
  const saved = page.waitForResponse((r) => /\/messaging\/reminders\/task\/TSK00000003$/.test(r.url()) && r.request().method() === "POST" && r.ok(), { timeout: 15000 });
  await page.locator('[data-testid="task-reminder-save-button"]').click();
  await saved;
  await expect(sendNow).toBeEnabled({ timeout: 15000 });

  const sent = page.waitForResponse((r) => r.url().includes("/messaging/reminders/task/TSK00000003/sendNow") && r.ok(), { timeout: 15000 });
  await sendNow.click();
  expect((await (await sent).json()).sent).toBe(1);
  await expect(page.locator('[data-testid="task-reminder-sent-now"]')).toHaveText("Sent to 1 people");
});

// B1Admin#899: turning the reminder off after Send now cleared nothing because the toggle called an undefined setSentCount.
test("turning the task reminder off after Send now clears the sent line", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000003");
  await page.locator('[data-testid="task-assign"]').click();
  const donald = await pickAssignee(page, "Donald Clark");
  await expect(page.locator('[data-testid="task-assigned-label"]')).toHaveText(donald, { timeout: 15000 });

  await page.locator('[data-testid="task-reminders-toggle"]').click();
  const toggle = page.locator('[data-testid="task-reminder-enabled-toggle"] input');
  if (!(await toggle.isChecked())) await toggle.check();
  const sendNow = page.locator('[data-testid="task-reminder-send-now-button"]');
  const saved = page.waitForResponse((r) => /\/messaging\/reminders\/task\/TSK00000003$/.test(r.url()) && r.request().method() === "POST" && r.ok(), { timeout: 15000 });
  await page.locator('[data-testid="task-reminder-save-button"]').click();
  await saved;
  await expect(sendNow).toBeEnabled({ timeout: 15000 });

  const sent = page.waitForResponse((r) => r.url().includes("/messaging/reminders/task/TSK00000003/sendNow") && r.ok(), { timeout: 15000 });
  await sendNow.click();
  await sent;
  const line = page.locator('[data-testid="task-reminder-sent-now"]');
  await expect(line).toHaveText("Sent to 1 people");

  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await toggle.click();
  await expect(toggle).not.toBeChecked();
  expect(errors.filter((m) => m.includes("setSentCount"))).toEqual([]);
  await expect(line).not.toBeVisible();
});

// ChurchAppsSupport#1600: with Text checked, Send now says how many texts went out and how many were skipped.
// Donald Clark never turned Text messages on, so his text is skipped.
test("Send now with Text reports texts sent and skipped", async ({ page }) => {
  // The demo texting provider is seeded disabled, which hides the Text options.
  await page.route("**/messaging/texting/status", (route) => route.fulfill({ json: { enabled: true } }));
  await page.goto("/serving/tasks/TSK00000003");
  await page.locator('[data-testid="task-assign"]').click();
  const donald = await pickAssignee(page, "Donald Clark");
  await expect(page.locator('[data-testid="task-assigned-label"]')).toHaveText(donald, { timeout: 15000 });
  await page.locator('[data-testid="task-reminders-toggle"]').click();
  const toggle = page.locator('[data-testid="task-reminder-enabled-toggle"] input');
  if (!(await toggle.isChecked())) await toggle.check();
  const sms = page.locator('[data-testid="task-reminder-channel-sms"] input');
  if (!(await sms.isChecked())) await sms.check();
  const saved = page.waitForResponse((r) => /\/messaging\/reminders\/task\/TSK00000003$/.test(r.url()) && r.request().method() === "POST" && r.ok(), { timeout: 15000 });
  await page.locator('[data-testid="task-reminder-save-button"]').click();
  await saved;
  const sendNow = page.locator('[data-testid="task-reminder-send-now-button"]');
  await expect(sendNow).toBeEnabled({ timeout: 15000 });

  const sent = page.waitForResponse((r) => r.url().includes("/messaging/reminders/task/TSK00000003/sendNow") && r.ok(), { timeout: 15000 });
  await sendNow.click();
  expect((await (await sent).json()).sent).toBe(1);
  const line = page.locator('[data-testid="task-reminder-sent-now"]');
  await expect(line).toContainText("Sent to 1 people · 0 texted, 1 skipped");
  await expect(line).toContainText("Text messages off");

  // Put the reminder back to push and email so other runs start from the same place.
  await sms.uncheck();
  const restored = page.waitForResponse((r) => /\/messaging\/reminders\/task\/TSK00000003$/.test(r.url()) && r.request().method() === "POST" && r.ok(), { timeout: 15000 });
  await page.locator('[data-testid="task-reminder-save-button"]').click();
  await restored;
});

// ChurchAppsSupport#1563: New Task can hand the same to-do to several people at once, one task per person.
test("New Task creates one task per picked person", async ({ page }) => {
  const title = "Fill out the volunteer form " + Date.now();
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  await page.locator('[data-testid="assign-to-input"]').click();
  const donald = await pickAssignee(page, "Donald Clark");
  const demo = await pickAssignee(page, "Demo User");
  const selected = page.locator('[data-testid="content-picker-selected"]');
  await expect(selected).toContainText("Donald Clark", { timeout: 15000 });
  await expect(selected).toContainText("Demo User");
  await page.locator('[data-testid="content-picker-done"]').click();

  await expect(page.locator('[data-testid="assign-per-person-hint"]')).toBeVisible();
  await page.locator('[name="title"]').fill(title);
  const posted = page.waitForRequest((req) => req.method() === "POST" && /\/doing\/tasks$/.test(req.url()), { timeout: 15000 });
  await page.locator("button").getByText("Save").click();
  const body = (await posted).postDataJSON();
  expect(body.map((t: any) => t.assignedToLabel)).toEqual([donald, demo]);
  await page.locator('[data-testid="tasklist-tab-created"]').click();
  await expect(page.locator('[data-testid="task-list"] tr', { hasText: title })).toHaveCount(2, { timeout: 15000 });
});

test("New Task can create a task for each member of a group", async ({ page }) => {
  const title = "Turn in your background check " + Date.now();
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  await page.locator('[data-testid="assign-to-input"]').click();
  await page.getByRole("tab", { name: "Group" }).click();
  await page.locator('[data-testid="content-picker-per-member"] input').check();
  await page.locator('[name="groupSearchText"]').fill("Greeters Ministry");
  await page.getByRole("dialog").getByText("Greeters Ministry").click();

  const chips = page.locator('[data-testid="assignee-chips"]');
  for (const name of ["Kevin Martin", "Rachel Martin", "Brian Harris"]) await expect(chips).toContainText(name, { timeout: 15000 });
  await page.locator('[name="title"]').fill(title);
  const posted = page.waitForRequest((req) => req.method() === "POST" && /\/doing\/tasks$/.test(req.url()), { timeout: 15000 });
  await page.locator("button").getByText("Save").click();
  const body = (await posted).postDataJSON();
  expect(body.map((t: any) => t.assignedToId).sort()).toEqual(["PER00000068", "PER00000069", "PER00000079"]);
  expect(body.every((t: any) => t.assignedToType === "person" && t.title === title)).toBe(true);
  await page.locator('[data-testid="tasklist-tab-created"]').click();
  await expect(page.locator('[data-testid="task-list"] tr', { hasText: title })).toHaveCount(3, { timeout: 15000 });
});

// ChurchAppsSupport#1592: "Associate with" takes several people too; Save makes one task per assignee per associated person.
test("New Task creates one task per associated person", async ({ page }) => {
  const title = "Follow up with a visitor " + Date.now();
  await page.goto("/serving/tasks");
  await page.locator('[data-testid="add-task-button"]').click();
  await page.locator('[data-testid="associate-with-input"] input').click();
  const donald = await pickAssignee(page, "Donald Clark");
  const demo = await pickAssignee(page, "Demo User");
  const selected = page.locator('[data-testid="content-picker-selected"]');
  await expect(selected).toContainText("Donald Clark", { timeout: 15000 });
  await expect(selected).toContainText("Demo User");
  await page.locator('[data-testid="content-picker-done"]').click();

  const chips = page.locator('[data-testid="associated-chips"]');
  await expect(chips).toContainText("Donald Clark");
  await expect(chips).toContainText("Demo User");
  await expect(page.locator('[data-testid="associate-with-input"] input')).toHaveValue("2 people");

  await page.locator('[data-testid="assign-to-input"]').click();
  await pickAssignee(page, "Demo User");
  await pickAssignee(page, "Donald Clark");
  await page.locator('[data-testid="content-picker-done"]').click();
  await expect(page.locator('[data-testid="task-total-hint"]')).toHaveText("4 tasks will be created.");

  await page.locator('[name="title"]').fill(title);
  const posted = page.waitForRequest((req) => req.method() === "POST" && /\/doing\/tasks$/.test(req.url()), { timeout: 15000 });
  await page.locator("button").getByText("Save").click();
  const body = (await posted).postDataJSON();
  expect(body.map((t: any) => t.assignedToLabel + " / " + t.associatedWithLabel).sort()).toEqual([
    `${demo} / ${demo}`,
    `${demo} / ${donald}`,
    `${donald} / ${demo}`,
    `${donald} / ${donald}`
  ].sort());
  expect(body.every((t: any) => t.associatedWithType === "person" && t.title === title)).toBe(true);
  await page.locator('[data-testid="tasklist-tab-created"]').click();
  await expect(page.locator('[data-testid="task-list"] tr', { hasText: title })).toHaveCount(4, { timeout: 15000 });
});

// Issue #1649: reopening a closed task left its old "Closed" date on the page.
test("a reopened task no longer shows a closed date", async ({ page }) => {
  await page.goto("/serving/tasks/TSK00000002");
  const status = page.locator('[data-testid="task-status"]');
  const toggle = page.locator('[data-testid="task-status-toggle"]');
  const closedOn = page.locator('[data-testid="task-closed-on"]');
  await expect(status).toBeVisible({ timeout: 15000 });
  if ((await status.textContent()) !== "Open") {
    await toggle.click();
    await expect(status).toHaveText("Open", { timeout: 15000 });
  }
  await toggle.click();
  await expect(status).toHaveText("Closed", { timeout: 15000 });
  await expect(closedOn).toBeVisible();

  await toggle.click();
  await expect(status).toHaveText("Open", { timeout: 15000 });
  await page.reload();
  await expect(status).toHaveText("Open", { timeout: 15000 });
  await expect(closedOn).toHaveCount(0);
});
