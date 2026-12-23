import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Plan Validation card. Blockout dates are DATE columns sent as UTC midnight and must be read as
// local calendar days, or a US browser shows a blockout a day early and misses a one-day blockout on
// the service date (#1405). A plan with nobody assigned must not claim "All volunteers notified."
// Production runs the Api in UTC, so DATE columns arrive as "YYYY-MM-DDT00:00:00.000Z"; a local Api
// in a US timezone sends local midnight instead, so the spec serves the production shape.
const API = process.env.API_BASE || "http://localhost:8084";
const DONALD_CLARK = "PER00000080";

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc.jwt as string;
}

test.describe("plan validation blockouts and notified line", () => {
  // Serial so beforeAll creates one blockout; each parallel worker added its own and the conflict listed twice.
  test.describe.configure({ mode: "serial" });
  test.use({ timezoneId: "America/Chicago" });

  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let staffedPlanId: string;
  let emptyPlanId: string;
  let blockoutId: string;

  const createPlan = async (name: string) => {
    const res = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name, serviceDate: "2030-12-08", ministryId: "GRP0000000a", planTypeId: "PLT00000001", prepared: false }]
    });
    expect(res.ok()).toBeTruthy();
    const planId = (await res.json())[0].id as string;
    const timeRes = await ctx.post(`${API}/doing/times`, {
      ...auth,
      data: [{ planId, displayName: "Issue1405 Service", startTime: "2030-12-08T15:00:00.000Z", endTime: "2030-12-08T16:30:00.000Z", teams: "Issue1405Team" }]
    });
    expect(timeRes.ok()).toBeTruthy();
    const posRes = await ctx.post(`${API}/doing/positions`, {
      ...auth,
      data: [{ planId, categoryName: "Issue1405Team", name: "Issue1405 Usher", count: 1 }]
    });
    expect(posRes.ok()).toBeTruthy();
    return { planId, positionId: (await posRes.json())[0].id as string };
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    auth = { headers: { Authorization: "Bearer " + (await apiLogin(ctx)) } };

    const staffed = await createPlan("Issue1405 Staffed Plan");
    staffedPlanId = staffed.planId;
    const assignRes = await ctx.post(`${API}/doing/assignments`, {
      ...auth,
      data: [{ positionId: staffed.positionId, personId: DONALD_CLARK, status: "Accepted", notified: "2030-11-01T12:00:00.000Z" }]
    });
    expect(assignRes.ok()).toBeTruthy();
    const blockRes = await ctx.post(`${API}/doing/blockoutDates`, {
      ...auth,
      data: [{ personId: DONALD_CLARK, startDate: "2030-12-08", endDate: "2030-12-08" }]
    });
    expect(blockRes.ok()).toBeTruthy();
    blockoutId = (await blockRes.json())[0].id;

    emptyPlanId = (await createPlan("Issue1405 Empty Plan")).planId;
  });

  test.afterAll(async () => {
    if (blockoutId) await ctx.delete(`${API}/doing/blockoutDates/${blockoutId}`, auth);
    for (const id of [staffedPlanId, emptyPlanId]) if (id) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    await ctx.dispose();
  });

  test("a one-day blockout on the service date is flagged with the date the volunteer entered", async ({ page }) => {
    await page.route("**/doing/blockoutDates/upcoming", async (route) => {
      const res = await route.fetch();
      const body = ((await res.json()) as any[]).map((b) => (b.id === blockoutId ? { ...b, startDate: "2030-12-08T00:00:00.000Z", endDate: "2030-12-08T00:00:00.000Z" } : b));
      await route.fulfill({ response: res, json: body });
    });
    await page.goto(`/serving/plans/${staffedPlanId}/team`);
    await expect(page.getByText("Issue1405 Usher").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Blockout date conflict of Dec 8, 2030 to Dec 8, 2030/)).toBeVisible({ timeout: 10000 });
  });

  test("the overview sums up conflicts in one line that links to the team page", async ({ page }) => {
    await page.route("**/doing/blockoutDates/upcoming", async (route) => {
      const res = await route.fetch();
      const body = ((await res.json()) as any[]).map((b) => (b.id === blockoutId ? { ...b, startDate: "2030-12-08T00:00:00.000Z", endDate: "2030-12-08T00:00:00.000Z" } : b));
      await route.fulfill({ response: res, json: body });
    });
    await page.goto(`/serving/plans/${staffedPlanId}`);
    const attention = page.getByTestId("plan-attention");
    await expect(attention).toContainText("1 conflict", { timeout: 15000 });
    await expect(page.getByText(/Blockout date conflict/)).toHaveCount(0);
    await attention.getByTestId("plan-attention-link").click();
    await expect(page).toHaveURL(new RegExp(`/serving/plans/${staffedPlanId}/team$`));
    await expect(page.getByText(/Blockout date conflict of Dec 8, 2030 to Dec 8, 2030/)).toBeVisible({ timeout: 10000 });
  });

  test("a plan with nobody assigned does not say all volunteers were notified", async ({ page }) => {
    await page.goto(`/serving/plans/${emptyPlanId}/team`);
    await expect(page.getByText(/1 more person needed/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("All volunteers notified.")).toHaveCount(0);
  });

  test("a failed request names the volunteer and leaves them not notified", async ({ page }) => {
    const plan = await createPlan("Failed notify plan");
    try {
      expect((await ctx.post(`${API}/doing/assignments`, { ...auth, data: [{ positionId: plan.positionId, personId: DONALD_CLARK }] })).ok()).toBeTruthy();
      await page.route(`**/doing/plans/${plan.planId}/sendRequests`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ sent: 0, failed: [DONALD_CLARK], unsaved: [] }) }));
      await page.goto(`/serving/plans/${plan.planId}/team`);
      const notify = page.getByRole("button", { name: /^Notify 1/ });
      await notify.click({ timeout: 15000 });
      await expect(page.getByTestId("plan-serving").getByRole("alert")).toContainText(/Could not notify (Mr\. )?Donald Clark/);
      await expect(notify).toBeVisible();
    } finally {
      await ctx.delete(`${API}/doing/plans/${plan.planId}`, auth);
    }
  });

  test("a request goes through the plan, not the messaging permission, and marks the volunteer notified", async ({ page }) => {
    const plan = await createPlan("Notify plan");
    try {
      expect((await ctx.post(`${API}/doing/assignments`, { ...auth, data: [{ positionId: plan.positionId, personId: DONALD_CLARK }] })).ok()).toBeTruthy();
      let messagingCalls = 0;
      page.on("request", (r) => { if (r.url().includes("/messaging/notifications/create")) messagingCalls++; });
      await page.goto(`/serving/plans/${plan.planId}/team`);
      await page.getByRole("button", { name: /^Notify 1/ }).click({ timeout: 15000 });
      await expect(page.getByText("All volunteers notified.")).toBeVisible({ timeout: 15000 });
      expect(messagingCalls).toBe(0);
    } finally {
      await ctx.delete(`${API}/doing/plans/${plan.planId}`, auth);
    }
  });

  // These plans are created with the order of service turned off.
  test("a plan without an order of service has no order card or order page", async ({ page }) => {
    await page.goto(`/serving/plans/${emptyPlanId}`);
    await expect(page.getByTestId("plan-team-summary")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("plan-order-summary")).toHaveCount(0);
    await expect(page.getByTestId("plan-stat-runtime")).toHaveCount(0);
    await page.goto(`/serving/plans/${emptyPlanId}/order`);
    await expect(page.getByTestId("plan-overview")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("service-order")).toHaveCount(0);
  });

  test("the overview leaves unfilled counts to the needed badge", async ({ page }) => {
    await page.goto(`/serving/plans/${emptyPlanId}`);
    await expect(page.getByTestId("plan-team-summary")).toContainText("1 needed", { timeout: 15000 });
    await expect(page.getByText(/more person needed/)).toHaveCount(0);
    await expect(page.getByTestId("plan-attention")).toHaveCount(0);
  });
});
