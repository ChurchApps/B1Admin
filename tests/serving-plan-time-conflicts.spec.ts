import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Someone serving on two plans at once is flagged. The page used to download every service time the church ever had to
// find that; it asks for the times around this plan now.
const API = process.env.API_BASE || "http://localhost:8084";
const DONALD_CLARK = "PER00000080";

async function login(ctx: APIRequestContext) {
  const body = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
  const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001");
  return { headers: { Authorization: "Bearer " + uc.jwt } };
}

test("a volunteer on two overlapping plans is flagged without loading every service time", async ({ page }) => {
  const ctx = await pwRequest.newContext();
  const auth = await login(ctx);
  const planIds: string[] = [];
  const post = async (path: string, row: object) => (await (await ctx.post(`${API}/doing/${path}`, { ...auth, data: [row] })).json())[0].id as string;
  const createPlan = async (name: string, startTime: string, endTime: string) => {
    const planId = await post("plans", { name, serviceDate: "2030-12-15", ministryId: "GRP0000000a", planTypeId: "PLT00000001", prepared: false });
    planIds.push(planId);
    await post("times", { planId, displayName: name + " time", startTime, endTime, teams: "OverlapTeam" });
    const positionId = await post("positions", { planId, categoryName: "OverlapTeam", name: name + " Usher", count: 1 });
    await post("assignments", { positionId, personId: DONALD_CLARK, status: "Accepted" });
    return planId;
  };
  try {
    const first = await createPlan("Overlap One", "2030-12-15T15:00:00.000Z", "2030-12-15T16:30:00.000Z");
    await createPlan("Overlap Two", "2030-12-15T16:00:00.000Z", "2030-12-15T17:00:00.000Z");
    await createPlan("Overlap Later", "2030-12-15T19:00:00.000Z", "2030-12-15T20:00:00.000Z");
    const times = page.waitForResponse((r) => r.url().includes("/doing/times/all"));
    await page.goto(`/serving/plans/${first}/team`);
    const names = ((await (await times).json()) as { displayName: string }[]).map((t) => t.displayName).sort();
    expect(names).toEqual(["Overlap One time", "Overlap Two time"]);
    await expect(page.getByText(/Time conflict/).filter({ hasText: "Overlap Two" }).first()).toBeVisible({ timeout: 15000 });
  } finally {
    for (const id of planIds) await ctx.delete(`${API}/doing/plans/${id}`, auth);
    await ctx.dispose();
  }
});
