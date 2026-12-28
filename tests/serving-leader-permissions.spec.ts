import { test, expect, request, type APIRequestContext } from "@playwright/test";
import { createLimitedRole, deleteRole, loginAsVolunteer, trackDenied } from "./helpers/names-only-role";

const API_BASE = process.env.API_BASE || "http://localhost:8084";
const VOLUNTEER_PERSON_ID = "PER00000069"; // volunteer@b1.church

// Both describes sign in as volunteer@b1.church, whose role and groups they change, so they share one worker in order.
test.describe.configure({ mode: "default" });
test.use({ storageState: { cookies: [], origins: [] } });

async function auth(ctx: APIRequestContext, email: string) {
  const login = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email, password: "password" } })).json();
  const jwt = login.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001").jwt;
  return { headers: { Authorization: "Bearer " + jwt } };
}

test.describe("Plan editing in a ministry", () => {
  // A ministry of its own: other specs rely on the volunteer not being in the seeded one.
  const MINISTRY_NAME = "Zz Leader Ministry";
  let ministryId = "";
  let memberId = "";

  test.beforeAll(async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API_BASE}/membership/groups`, { ...await auth(ctx, "demo@b1.church"), data: [{ name: MINISTRY_NAME, tags: "ministry" }] });
    ministryId = (await res.json())[0].id;
    await ctx.dispose();
  });

  const setMembership = async (leader: boolean) => {
    const ctx = await request.newContext();
    const data = [{ id: memberId || undefined, groupId: ministryId, personId: VOLUNTEER_PERSON_ID, leader }];
    const res = await ctx.post(`${API_BASE}/membership/groupmembers`, { ...await auth(ctx, "demo@b1.church"), data });
    expect(res.ok()).toBeTruthy();
    memberId = (await res.json())[0].id;
    await ctx.dispose();
  };

  const savePlanType = async () => {
    const ctx = await request.newContext();
    const res = await ctx.post(`${API_BASE}/doing/planTypes`, { ...await auth(ctx, "volunteer@b1.church"), data: [{ ministryId, name: "Zz Leader Permission" }] });
    const id = res.ok() ? (await res.json())[0].id : "";
    if (id) await ctx.delete(`${API_BASE}/doing/planTypes/${id}`, await auth(ctx, "demo@b1.church"));
    await ctx.dispose();
    return res.status();
  };

  test.afterAll(async () => {
    const ctx = await request.newContext();
    if (ministryId) await ctx.delete(`${API_BASE}/membership/groups/${ministryId}`, await auth(ctx, "demo@b1.church"));
    await ctx.dispose();
  });

  test("a member views plans but cannot edit them, and a leader can", async ({ page, browser }) => {
    await setMembership(false);
    expect(await savePlanType()).toBe(401);
    await loginAsVolunteer(page);
    const denied = trackDenied(page);
    await page.goto("/serving/plans");
    await expect(page.getByText(MINISTRY_NAME).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("add-plan-type-button")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(denied).toEqual([]);

    await setMembership(true);
    expect(await savePlanType()).toBe(200);
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const leaderPage = await context.newPage();
    await loginAsVolunteer(leaderPage);
    await leaderPage.goto("/serving/plans");
    await expect(leaderPage.getByTestId("add-plan-type-button")).toBeVisible({ timeout: 15000 });
    await context.close();
  });
});

test.describe("Workflow action types", () => {
  let roleId = "";
  test.afterAll(async () => { await deleteRole(roleId); });

  test("only actions the author could do by hand are offered", async ({ page }) => {
    roleId = await createLimitedRole("Zz Workflow Manager", [{ apiName: "DoingApi", contentType: "Tasks", action: "View" }, { apiName: "DoingApi", contentType: "Tasks", action: "Edit" }, { apiName: "DoingApi", contentType: "Tasks", action: "Admin" }]);
    await loginAsVolunteer(page);
    const denied = trackDenied(page);
    await page.goto("/serving/tasks/workflows/WFL00000001");
    await page.getByTestId("workflow-board").waitFor({ state: "visible", timeout: 15000 });
    await page.locator('[data-testid^="edit-step-"]').first().click();
    await page.getByTestId("add-action-button").click();
    await page.locator('[data-testid^="action-type-"]').last().click();
    await expect(page.getByRole("option", { name: "Add Note" })).toBeVisible();
    for (const name of ["Send Email", "Send Text", "Add to Group", "Remove from Group", "Record Attendance", "Call Webhook"]) await expect(page.getByRole("option", { name, exact: true })).toHaveCount(0);
    expect(denied).toEqual([]);
  });
});
