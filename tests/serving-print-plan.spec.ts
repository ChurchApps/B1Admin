import { request as pwRequest, type APIRequestContext } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Issue #979: lesson print formats must respect plan customizations (deleted
// sections/actions must not print; kept sections print as-is). LessonsApi isn't
// in the local stack, so the venue feed is mocked via route interception and the
// plan is seeded through DoingApi.
const API = process.env.API_BASE || "http://localhost:8084";

const VENUE_FEED = {
  id: "PRINTVENUE1",
  lessonId: "PRINTLESSON1",
  name: "Print Test Venue",
  lessonName: "Print Repro Lesson",
  studyName: "Print Study",
  sections: [
    { id: "PRINTSEC1", name: "Opening", actions: [{ id: "PRINTACT1", actionType: "say", content: "Welcome everyone to class" }] },
    { id: "PRINTSEC2", name: "Big Review", actions: [{ id: "PRINTACT2", actionType: "say", content: "Review last week together" }] },
    {
      id: "PRINTSEC3",
      name: "Engage",
      actions: [
        { id: "PRINTACT3", actionType: "say", content: "Play the intro video" },
        { id: "PRINTACT4", actionType: "say", content: "Removed action content" },
        { id: "PRINTACT5", actionType: "say", content: "Closing prayer time" }
      ]
    }
  ]
};

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc.jwt as string;
}

test.describe("Serving - Print Plan lesson customizations", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Print Customization Repro", serviceDate: "2030-04-01", contentType: "venue", contentId: "PRINTVENUE1" }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    // "Opening" stays as an unexpanded section (whitespace/case differs from the
    // feed name on purpose — matching must be normalized). "Big Review" was
    // deleted (no plan item). "Engage" was expanded and PRINTACT4 deleted.
    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        { planId, sort: 1, itemType: "header", label: " OPENING " },
        { planId, sort: 2, itemType: "providerPresentation", relatedId: "PRINTACT3", label: "Play the intro video", providerId: "lessonschurch", providerPath: "PRINTVENUE1", providerContentPath: "2.0" },
        { planId, sort: 3, itemType: "providerPresentation", relatedId: "PRINTACT5", label: "Closing prayer time", providerId: "lessonschurch", providerPath: "PRINTVENUE1", providerContentPath: "2.2" }
      ]
    });
    expect(itemsRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { maxRetries: 1, headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("print output reflects deleted sections and actions", async ({ page }) => {
    await page.route("**/venues/public/feed/**", (route) => route.fulfill({ json: VENUE_FEED }));
    await page.goto(`/serving/plans/print/${planId}`);

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Opening")).toBeVisible({ timeout: 15000 });

    // Kept-intact section prints all its actions despite the label whitespace/case mismatch.
    await expect(dialog.getByText("Welcome everyone to class")).toBeVisible();
    // Deleted section is gone entirely.
    await expect(dialog.getByText("Big Review")).toHaveCount(0);
    await expect(dialog.getByText("Review last week together")).toHaveCount(0);
    // Expanded section keeps only the surviving actions.
    await expect(dialog.getByText("Engage")).toBeVisible();
    await expect(dialog.getByText("Play the intro video")).toBeVisible();
    await expect(dialog.getByText("Closing prayer time")).toBeVisible();
    await expect(dialog.getByText("Removed action content")).toHaveCount(0);

    // Script format applies the same filtering.
    await page.getByRole("tab", { name: "Script" }).click();
    await expect(dialog.getByText("Welcome everyone to class")).toBeVisible();
    await expect(dialog.getByText("Removed action content")).toHaveCount(0);
    await expect(dialog.getByText("Big Review")).toHaveCount(0);
  });
});

// A plan with no lesson/venue content falls back to the worship-order print view
// (no OlfPrintPreview dialog), which needed its own Print/Close toolbar.
test.describe("Serving - Print Plan without lesson content", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Print Worship Order Repro", serviceDate: "2030-04-08" }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [{ planId, sort: 1, itemType: "item", label: "Welcome", description: "Announcements", seconds: 120 }]
    });
    expect(itemsRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { maxRetries: 1, headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__printCalls = 0;
      window.print = () => { (window as any).__printCalls++; };
    });
  });

  test("shows a Print/Close toolbar and does not auto-print without ?autoprint=1", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Welcome")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Close" })).toBeVisible();
    expect(await page.evaluate(() => (window as any).__printCalls)).toBe(0);

    await page.getByRole("button", { name: "Close" }).click();
    await expect(page).toHaveURL(new RegExp(`/serving/plans/${planId}$`));
  });

  test("service order header shows the church name and the plan name", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Welcome")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Grace Community Church", { exact: true })).toBeVisible();
    await expect(page.getByText("Print Worship Order Repro", { exact: true })).toBeVisible();
  });

  // Issue #1415: the SERVICE ORDER heading can be left off so the sheet works for
  // announcements and scripts; the date still prints and the choice is remembered.
  test("Service Order heading can be hidden and the choice is remembered", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Welcome")).toBeVisible({ timeout: 15000 });
    const toggle = page.getByRole("checkbox", { name: "Show Service Order heading" });
    await expect(toggle).toBeChecked();
    await expect(page.getByText("SERVICE ORDER", { exact: true })).toHaveCount(2);

    await toggle.uncheck();
    await expect(page.getByText("SERVICE ORDER", { exact: true })).toHaveCount(0);
    await expect(page.getByText(/2030/)).toBeVisible();

    await page.reload();
    await expect(page.getByText("Welcome")).toBeVisible({ timeout: 15000 });
    await expect(toggle).not.toBeChecked();
    await expect(page.getByText("SERVICE ORDER", { exact: true })).toHaveCount(0);

    await toggle.check();
    await expect(page.getByText("SERVICE ORDER", { exact: true })).toHaveCount(2);
  });

  // Issue #1569: the self-host image serves the app under /admin/. The plan's Print button was a root-relative
  // href, so it opened B1App's 404 there. Relative gotos keep this test on the app base (BASE_URL=.../admin/).
  test("the plan's Print button opens the print page under the app base", async ({ page, context }) => {
    await page.goto(`serving/plans/${planId}`);
    const [popup] = await Promise.all([context.waitForEvent("page"), page.getByTestId("print-plan-link").click()]);
    await expect(popup.getByText("Print Worship Order Repro", { exact: true })).toBeVisible({ timeout: 15000 });
    const appBase = new URL("./", test.info().project.use.baseURL + "/").pathname.replace(/\/+$/, "/");
    await expect(popup).toHaveURL((url) => url.pathname === `${appBase}serving/plans/print/${planId}`);
  });

  test("auto-prints with ?autoprint=1", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}?autoprint=1`);
    await expect(page.getByText("Welcome")).toBeVisible({ timeout: 15000 });
    await expect.poll(() => page.evaluate(() => (window as any).__printCalls)).toBeGreaterThan(0);
  });
});

// Issue #1127: when the per-service exclusions lookup (/planItemTimes/plan/:id) fails,
// the print page must still print the service order instead of a blank sheet.
test.describe("Serving - Print Plan with a failed exclusions lookup", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Print Exclusions Failure Repro", serviceDate: "2030-05-05" }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [{ planId, sort: 1, itemType: "item", label: "Opening Hymn", description: "Congregation stands", seconds: 240 }]
    });
    expect(itemsRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { maxRetries: 1, headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("prints the service order when /planItemTimes fails", async ({ page }) => {
    await page.addInitScript(() => { window.print = () => {}; });
    await page.route("**/doing/planItemTimes/plan/**", (route) => route.fulfill({ status: 500, json: { errors: ["Unknown column 'positionId'"] } }));
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByRole("button", { name: "Print" })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Opening Hymn")).toBeVisible({ timeout: 15000 });
  });
});

// Issue #1086: the printed Service Order shows section headers in place (spanning the
// table) with their assigned position/volunteer, instead of flattening every item
// into one undivided list.
test.describe("Serving - Print Plan sections and positions", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;
  let plan: any;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "Print Sections Repro", serviceDate: "2030-04-15", serviceOrder: true, showVolunteerNames: true }]
    });
    expect(planRes.ok()).toBeTruthy();
    plan = (await planRes.json())[0];
    planId = plan.id;

    const posRes = await ctx.post(`${API}/doing/positions`, {
      ...auth,
      data: [{ planId, categoryName: "Platform", name: "Worship Leader", count: 1 }]
    });
    expect(posRes.ok()).toBeTruthy();
    const positionId = (await posRes.json())[0].id;

    // Donald Clark is a seeded demo member.
    const assignRes = await ctx.post(`${API}/doing/assignments`, {
      ...auth,
      data: [{ positionId, personId: "PER00000080", status: "Accepted" }]
    });
    expect(assignRes.ok()).toBeTruthy();

    const headersRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        { planId, sort: 1, itemType: "header", label: "Worship Set", positionId },
        { planId, sort: 2, itemType: "header", label: "Message Time" }
      ]
    });
    expect(headersRes.ok()).toBeTruthy();
    const [worshipHeader, messageHeader] = await headersRes.json();

    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        { planId, parentId: worshipHeader.id, sort: 1, itemType: "item", label: "Opening Song", seconds: 240 },
        { planId, parentId: messageHeader.id, sort: 1, itemType: "item", label: "Sermon Notes", seconds: 1800 }
      ]
    });
    expect(itemsRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { maxRetries: 1, headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("prints section headers in order with their assigned volunteer", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Opening Song")).toBeVisible({ timeout: 15000 });

    const sections = page.locator("tr.printSectionRow");
    await expect(sections).toHaveCount(2);
    await expect(sections.nth(0)).toContainText("Worship Set");
    await expect(sections.nth(0)).toContainText("Donald Clark");
    await expect(sections.nth(1)).toContainText("Message Time");

    // Each section divider sits directly above the items that belong to it.
    const texts = await page.locator("table tbody tr").allInnerTexts();
    const rowOf = (label: string) => texts.findIndex((t) => t.includes(label));
    expect(rowOf("Worship Set")).toBeGreaterThan(-1);
    expect(rowOf("Worship Set")).toBeLessThan(rowOf("Opening Song"));
    expect(rowOf("Opening Song")).toBeLessThan(rowOf("Message Time"));
    expect(rowOf("Message Time")).toBeLessThan(rowOf("Sermon Notes"));
  });

  test("hides the section volunteer when the plan does not show volunteer names", async ({ page }) => {
    const auth = { headers: { Authorization: "Bearer " + jwt } };
    const res = await ctx.post(`${API}/doing/plans`, { ...auth, data: [{ ...plan, showVolunteerNames: false }] });
    expect(res.ok()).toBeTruthy();

    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Opening Song")).toBeVisible({ timeout: 15000 });

    const sections = page.locator("tr.printSectionRow");
    await expect(sections).toHaveCount(2);
    await expect(sections.nth(0)).toContainText("Worship Set");
    await expect(sections.nth(0)).not.toContainText("Donald Clark");
  });
});

// Issue #1409: a plan with no lengths and no one assigned prints without "0:00" filler,
// without empty Time/Length columns, and without the empty serving team box, so the
// order of service takes the full page width.
test.describe("Serving - Print Plan hides empty times and team box", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;
  let fullPlanId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [
        { name: "Print Empty Columns Repro", serviceDate: "2030-06-02" },
        { name: "Print Full Columns Repro", serviceDate: "2030-06-09" }
      ]
    });
    expect(planRes.ok()).toBeTruthy();
    [planId, fullPlanId] = (await planRes.json()).map((p: any) => p.id);

    // An unfilled position must not keep the team box on the page.
    const posRes = await ctx.post(`${API}/doing/positions`, {
      ...auth,
      data: [
        { planId, categoryName: "Band", name: "Drummer", count: 1 },
        { planId: fullPlanId, categoryName: "Band", name: "Keys", count: 1 }
      ]
    });
    expect(posRes.ok()).toBeTruthy();
    const fullPositionId = (await posRes.json())[1].id;
    const assignRes = await ctx.post(`${API}/doing/assignments`, {
      ...auth,
      data: [{ positionId: fullPositionId, personId: "PER00000080", status: "Accepted" }]
    });
    expect(assignRes.ok()).toBeTruthy();

    const itemsRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        { planId, sort: 1, itemType: "item", label: "Call to Worship", description: "Pastor Clark" },
        { planId, sort: 2, itemType: "item", label: "Benediction" },
        { planId: fullPlanId, sort: 1, itemType: "item", label: "Gathering Song", seconds: 300 },
        { planId: fullPlanId, sort: 2, itemType: "item", label: "Silent Prayer" }
      ]
    });
    expect(itemsRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    const auth = { headers: { Authorization: "Bearer " + jwt } };
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { ...auth, maxRetries: 1 });
    if (fullPlanId) await ctx.delete(`${API}/doing/plans/${fullPlanId}`, { ...auth, maxRetries: 1 });
    await ctx.dispose();
  });

  test("omits 0:00 times, empty columns, and the empty team box", async ({ page }) => {
    await page.goto(`/serving/plans/print/${planId}`);
    await expect(page.getByText("Call to Worship")).toBeVisible({ timeout: 15000 });

    await expect(page.getByText("0:00")).toHaveCount(0);
    const header = page.locator("table tbody tr").first();
    await expect(header).not.toContainText("Time");
    await expect(header).not.toContainText("Length");
    await expect(page.getByText("Drummer")).toHaveCount(0);

    // The order of service fills the page width once the team box is gone.
    const tableBox = await page.locator("table").boundingBox();
    const viewport = page.viewportSize();
    expect(tableBox && viewport && tableBox.width / viewport.width).toBeGreaterThan(0.85);
  });

  test("keeps lengths and the team box when the plan has them, blanking only empty lengths", async ({ page }) => {
    await page.goto(`/serving/plans/print/${fullPlanId}`);
    await expect(page.getByText("Gathering Song")).toBeVisible({ timeout: 15000 });

    const header = page.locator("table tbody tr").first();
    await expect(header).toContainText("Time");
    await expect(header).toContainText("Length");
    await expect(page.getByText("Keys:")).toBeVisible();
    await expect(page.getByText("Donald Clark")).toBeVisible();

    const silentRow = page.locator("table tbody tr", { hasText: "Silent Prayer" });
    await expect(silentRow.locator("td").last()).toHaveText("");
    await expect(page.locator("table tbody tr", { hasText: "Gathering Song" }).locator("td").last()).toHaveText("5:00");
  });
});
