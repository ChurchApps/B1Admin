import { request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Task lists show the due date, mark late tasks, sort by date, and offer everyone's open tasks.
const API_BASE = process.env.API_BASE || "http://localhost:8084";
const DEMO_USER = { id: "PER00000082", label: "Demo User" };

async function demoAuth() {
  const ctx = await request.newContext();
  const body = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  return { ctx, auth: { headers: { Authorization: "Bearer " + (uc?.jwt as string) } } };
}

test("task lists show, sort and mark due dates, and list everyone's open tasks", async ({ page }) => {
  const { ctx, auth } = await demoAuth();
  const stamp = Date.now();
  const me = { assignedToType: "person", assignedToId: DEMO_USER.id, assignedToLabel: DEMO_USER.label };
  const other = { assignedToType: "person", assignedToId: "PER00000080", assignedToLabel: "Donald Clark" };
  const creator = { createdByType: "person", createdById: "PER00000080", createdByLabel: "Donald Clark" };
  const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString();
  const res = await ctx.post(`${API_BASE}/doing/tasks`, {
    ...auth,
    data: [
      { title: `Late task ${stamp}`, status: "Open", ...creator, ...me, dueDate: day(-400) },
      { title: `Future task ${stamp}`, status: "Open", ...creator, ...me, dueDate: day(5) },
      { title: `Donald task ${stamp}`, status: "Open", ...creator, ...other }
    ]
  });
  expect(res.ok()).toBeTruthy();
  const tasks = await res.json();
  try {
    await page.goto("/");
    const home = page.getByTestId("home-my-tasks").locator("li");
    await expect(home.first()).toContainText(`Late task ${stamp}`, { timeout: 20000 });
    await expect(home.first()).toContainText("Overdue");

    await page.goto("/serving/tasks");
    const rows = page.locator('[data-testid="task-list"] tbody tr');
    const late = rows.filter({ hasText: `Late task ${stamp}` });
    await expect(late).toContainText("Overdue", { timeout: 20000 });
    await expect(rows.filter({ hasText: `Future task ${stamp}` })).not.toContainText("Overdue");
    await expect(rows.filter({ hasText: `Donald task ${stamp}` })).toHaveCount(0);
    await page.getByTestId("task-list").getByRole("button", { name: "Due" }).click();
    await expect(rows.first()).toContainText(`Late task ${stamp}`);

    await page.getByTestId("tasklist-tab-all").click();
    await expect(rows.filter({ hasText: `Donald task ${stamp}` })).toBeVisible();
    await page.getByTestId("show-closed-tasks-button").click();
    await expect(page.getByTestId("tasklist-tab-all")).toHaveCount(0);
  } finally {
    await ctx.post(`${API_BASE}/doing/tasks`, { ...auth, data: tasks.map((t: object) => ({ ...t, status: "Closed" })) });
    await ctx.dispose();
  }
});

test("a workflow change that fails says so", async ({ page }) => {
  await page.route("**/doing/tasks/bulk/complete", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await page.goto("/serving/tasks/workflows/WFL00000001");
  await page.getByTestId("card-select-TSK00000101").click({ timeout: 20000 });
  await page.getByTestId("bulk-complete-button").click();
  await expect(page.getByTestId("board-action-error")).toBeVisible();
  await expect(page.getByTestId("bulk-action-bar")).toBeVisible();
});

test("a report that fails to load offers a retry", async ({ page }) => {
  await page.route("**/reporting/reports/birthdays", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }));
  await page.goto("/reports/birthdays");
  const retry = page.getByRole("button", { name: "Try again" });
  await expect(retry).toBeVisible({ timeout: 20000 });
  await page.unroute("**/reporting/reports/birthdays");
  await retry.click();
  await expect(page.getByText("Filter Report")).toBeVisible();
});
