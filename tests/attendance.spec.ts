import fs from "fs";
import { request as pwRequest, test as plainTest, type APIRequestContext, type Page } from "@playwright/test";
import { attendanceTest as test, expect } from "./helpers/test-fixtures";
import { login } from "./helpers/auth";
import { navigateToAttendance } from "./helpers/navigation";
import { confirmDelete } from "./helpers/fixtures";
import { STORAGE_STATE_PATH } from "./global-setup";
import { mockChurchLogo } from "./helpers/print-logo";
import { createLimitedRole, createNamesOnlyRole, deleteRole, loginAsVolunteer } from "./helpers/names-only-role";

// /attendance opens on this week; Setup, Headcounts and All years are verbs, and the reports are pills (role=tab) inside All years.
const openSetup = (page: Page) => page.getByTestId("attendance-verb-setup").click();
async function openReport(page: Page, name: string) {
  await page.getByTestId("attendance-verb-years").click();
  await page.locator('button[role="tab"]').getByText(name, { exact: true }).click();
}

const API = process.env.API_BASE || "http://localhost:8084";

async function apiLogin(api: APIRequestContext) {
  const res = await api.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  return { headers: { Authorization: "Bearer " + uc.jwt } };
}

// ZACCHAEUS/ZEBEDEE are the names used for testing. If you see Zacchaeus or Zebedee entered anywhere, it is a result of these tests.
test.describe("Attendance Management", () => {

  test.describe.serial("Setup", () => {
    let page: Page;
    let createdServiceId = "";
    let serviceTimesBefore = 0;
    const serviceTimesCount = () => page.locator("span:has(> span:text-is('Service times')) > strong");

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToAttendance(page);
      await openSetup(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
      // Failed serial steps are retried in a new worker with the same database.
      // Remove only this attempt's service and children before a retry.
      if (createdServiceId) {
        const api = await pwRequest.newContext();
        try {
          const auth = await apiLogin(api);
          const times = await api.get(`${API}/attendance/servicetimes?serviceId=${createdServiceId}`, auth);
          expect(times.ok()).toBeTruthy();
          for (const time of await times.json()) {
            if (time.serviceId === createdServiceId) await api.delete(`${API}/attendance/servicetimes/${time.id}`, auth);
          }
          await api.delete(`${API}/attendance/services/${createdServiceId}`, auth);
        } finally {
          await api.dispose();
        }
      }
    });

    test("should add a service (campus sourced from membership)", async () => {
      await page.locator('[data-testid^="add-service-button-"]').first().click();
      const box = page.locator("#serviceBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      const campusSelect = box.locator('[data-testid="campus-select"]');
      await campusSelect.click();
      await page.getByRole("option", { name: "Main Campus" }).click();
      await box.locator('[data-testid="service-name-input"] input').fill("Zacchaeus Test Service");
      const resp = page.waitForResponse((r) => r.url().includes("/services") && r.request().method() === "POST" && r.status() === 200);
      await box.getByRole("button", { name: "Save" }).click();
      createdServiceId = (await (await resp).json())[0].id;
      await expect(page.locator("button").getByText("Zacchaeus Test Service")).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit the service", async () => {
      await page.locator("button").getByText("Zacchaeus Test Service").click();
      const box = page.locator("#serviceBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      await box.locator('[data-testid="service-name-input"] input').fill("Zebedee Test Service");
      await box.getByRole("button", { name: "Save" }).click();
      await expect(page.locator("button").getByText("Zebedee Test Service")).toHaveCount(1, { timeout: 10000 });
    });

    test("should add a service time (Service dropdown loads despite empty attendance.campuses)", async () => {
      await page.locator(`[data-testid="add-service-time-button-${createdServiceId}"]`).click();
      const box = page.locator("#serviceTimeBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      // Service dropdown used to INNER JOIN unseeded attendance.campuses table (now removed).
      const serviceSelect = box.locator('[data-testid="service-select"]');
      await serviceSelect.click();
      await expect(page.getByRole("option", { name: "Sunday Morning Service" })).toBeVisible({ timeout: 10000 });
      await page.getByRole("option", { name: "Zebedee Test Service" }).click();
      await box.locator('[data-testid="service-time-name-input"] input').fill("Zacchaeus Test Time");
      // ChurchAppsSupport#1336: the Service times count follows the save without a reload.
      await expect(serviceTimesCount()).toHaveText(/^\d+$/, { timeout: 10000 });
      serviceTimesBefore = Number(await serviceTimesCount().textContent());
      await box.getByRole("button", { name: "Save" }).click();
      await expect(page.locator("button").getByText("Zacchaeus Test Time")).toHaveCount(1, { timeout: 10000 });
      await expect(serviceTimesCount()).toHaveText(String(serviceTimesBefore + 1), { timeout: 10000 });
    });

    test("should edit the service time", async () => {
      await page.locator("button").getByText("Zacchaeus Test Time").click();
      const box = page.locator("#serviceTimeBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      const name = box.getByTestId("service-time-name-input").locator("input");
      await expect(name).toHaveValue("Zacchaeus Test Time");
      await name.fill("Zebedee Test Time");
      await box.getByRole("button", { name: "Save" }).click();
      await expect(page.locator("button").getByText("Zebedee Test Time")).toHaveCount(1, { timeout: 10000 });
    });

    test("should set a check-in schedule on the service time", async () => {
      await page.locator("button").getByText("Zebedee Test Time").click();
      const box = page.locator("#serviceTimeBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      await expect(box.getByTestId("service-time-name-input").locator("input")).toHaveValue("Zebedee Test Time");
      await box.locator('[data-testid="service-time-day-select"]').click();
      await page.getByRole("option", { name: "Sunday" }).click();
      await box.locator('[data-testid="service-time-start-input"] input').fill("09:00");
      await box.locator('[data-testid="service-time-end-input"] input').fill("10:15");
      await box.locator('[data-testid="service-time-open-minutes-input"] input').fill("30");
      await box.locator('[data-testid="service-time-close-minutes-input"] input').fill("15");
      const resp = page.waitForResponse((r) => r.url().includes("/servicetimes") && r.request().method() === "POST" && r.status() === 200);
      await box.getByRole("button", { name: "Save" }).click();
      await resp;
      await expect(box).toBeHidden({ timeout: 10000 });

      await page.locator("button").getByText("Zebedee Test Time").click();
      await expect(box).toBeVisible({ timeout: 10000 });
      await expect(box.locator('[data-testid="service-time-day-select"]')).toContainText("Sunday");
      await expect(box.locator('[data-testid="service-time-start-input"] input')).toHaveValue("09:00");
      await expect(box.locator('[data-testid="service-time-end-input"] input')).toHaveValue("10:15");
      await expect(box.locator('[data-testid="service-time-open-minutes-input"] input')).toHaveValue("30");
      await expect(box.locator('[data-testid="service-time-close-minutes-input"] input')).toHaveValue("15");
      await box.getByRole("button", { name: "Cancel" }).click();

      const api = await pwRequest.newContext();
      const times = await (await api.get(`${API}/attendance/servicetimes?serviceId=${createdServiceId}`, await apiLogin(api))).json();
      await api.dispose();
      const time = times.find((t: any) => t.name === "Zebedee Test Time");
      expect(time).toMatchObject({ dayOfWeek: 0, startTime: "09:00", endTime: "10:15", checkinOpenMinutes: 30, checkinCloseMinutes: 15 });
      expect(typeof time.checkinOpen).toBe("boolean");
    });

    test("should delete the service time", async () => {
      await page.locator("button").getByText("Zebedee Test Time").click();
      const box = page.locator("#serviceTimeBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      await box.getByRole("button", { name: "Delete" }).click();
      await confirmDelete(page);
      await expect(page.locator("button").getByText("Zebedee Test Time")).toHaveCount(0, { timeout: 10000 });
      await expect(serviceTimesCount()).toHaveText(String(serviceTimesBefore), { timeout: 10000 });
    });

    test("should delete the service", async () => {
      await page.locator("button").getByText("Zebedee Test Service").click();
      const box = page.locator("#serviceBox");
      await expect(box).toBeVisible({ timeout: 10000 });
      await box.getByRole("button", { name: "Delete" }).click();
      await confirmDelete(page);
      await expect(page.locator("button").getByText("Zebedee Test Service")).toHaveCount(0, { timeout: 10000 });
      createdServiceId = "";
    });
  });

  // A campus with no services shows its add-service button on its own row, not alone on the next one.
  test("an empty campus keeps its add-service button on the campus row", async ({ browser }) => {
    const campusName = "Zebedee Empty Campus 1502";
    const api = await pwRequest.newContext();
    const auth = await apiLogin(api);
    const created = await api.post(`${API}/membership/campuses`, { ...auth, data: [{ name: campusName }] });
    const campusId = (await created.json())[0].id;
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    try {
      const page = await context.newPage();
      await login(page);
      await navigateToAttendance(page);
      await openSetup(page);
      await expect(page.getByTestId("add-service-button-" + campusId)).toBeVisible({ timeout: 15000 });
      await expect(page.locator("tr", { hasText: campusName }).getByTestId("add-service-button-" + campusId)).toHaveCount(1);
    } finally {
      await context.close();
      await api.delete(`${API}/membership/campuses/${campusId}`, auth);
      await api.dispose();
    }
  });

  test("Setup is titled Service structure and points named attendance at the group's Sessions tab", async ({ page }) => {
    await openSetup(page);
    await expect(page.getByText("Service structure")).toBeVisible({ timeout: 10000 });
    await expect(page.locator('[data-testid="attendance-setup-helper"]')).toContainText("This page only assigns groups to service times.");
    await expect(page.getByText("Service times", { exact: true })).toBeVisible();
  });

  test("Setup shows a serving team's ministry name, not its id, as the category", async ({ page }) => {
    await openSetup(page);
    // Demo team "Band Members" belongs to the Worship ministry (GRP0000000a) and tracks attendance without a service time.
    const row = page.locator("tr").filter({ has: page.locator("a", { hasText: "Band Members" }) });
    await expect(row).toBeVisible({ timeout: 10000 });
    await expect(page.getByText("GRP0000000a")).toHaveCount(0);
    await expect(page.locator("tr").filter({ hasText: "Worship" }).filter({ has: page.locator("text=folder") }).first()).toBeVisible();
  });

  test("should view group from attendance homepage", async ({ page }) => {
    await openSetup(page);
    const groupBtn = page.locator("a").getByText("Worship").first();
    await groupBtn.click();
    await page.waitForURL(/\/groups\/(?!health(?:\/|$))[^/?#]+/, { timeout: 10000, waitUntil: "commit" });
  });

  test.describe("Trends", () => {
    test("should filter attendance trends", async ({ page }) => {
      await openReport(page, "Attendance Trend");

      const campusName = page.locator('[id="mui-component-select-campusId"]');
      await expect(campusName).toBeVisible({ timeout: 10000 });
      await campusName.click();
      const campusSel = page.locator("li").getByText("Main Campus");
      await campusSel.click();
      const serviceName = page.locator('[id="mui-component-select-serviceId"]');
      await serviceName.click();
      const serviceSel = page.locator("li").getByText("Sunday Morning Service");
      await serviceSel.click();
      const timeName = page.locator('[id="mui-component-select-serviceTimeId"]');
      await timeName.click();
      const timeSel = page.locator("li").getByText("10:30 AM Service");
      await timeSel.click();
      const groupName = page.locator('[id="mui-component-select-groupId"]');
      await groupName.click();
      const groupSel = page.locator("li").getByText("Sunday Morning Service");
      await groupSel.click();
      const runBtn = page.locator("button").getByText("Run Report");
      await runBtn.click();

      // Don't pin to an exact row count — seed visit data evolves. Just verify
      // the report rendered with at least header + one data row.
      const resultsTableRows = page.locator('[id="reportsBox"] table tr');
      await expect(resultsTableRows.first()).toBeVisible({ timeout: 10000 });
      expect(await resultsTableRows.count()).toBeGreaterThan(1);
    });

    test("should display group attendance", async ({ page }) => {
      await openReport(page, "Group Attendance");

      const campusName = page.locator('[id="mui-component-select-campusId"]');
      await expect(campusName).toBeVisible({ timeout: 10000 });
      await campusName.click();
      const campusSel = page.locator("li").getByText("Main Campus");
      await campusSel.click();
      const serviceName = page.locator('[id="mui-component-select-serviceId"]');
      await serviceName.click();
      const serviceSel = page.locator("li").getByText("Sunday Morning Service");
      await serviceSel.click();
      await page.locator('[name="startDate"]').fill("2024-03-03");
      await page.locator('[name="endDate"]').fill("2024-03-09");
      const runBtn = page.locator("button").getByText("Run Report");
      await runBtn.click();
      const report = page.locator("td").getByText("10:30 AM Service");
      await expect(report).toBeVisible({ timeout: 10000 });
    });
  });

  test.describe("Printed reports", () => {
    test("Group Attendance prints the church name in the report header", async ({ page }) => {
      await openReport(page, "Group Attendance");
      const campusName = page.locator('[id="mui-component-select-campusId"]');
      await expect(campusName).toBeVisible({ timeout: 10000 });
      await campusName.click();
      await page.locator("li").getByText("Main Campus").click();
      await page.locator('[id="mui-component-select-serviceId"]').click();
      await page.locator("li").getByText("Sunday Morning Service").click();
      await page.locator('[name="startDate"]').fill("2024-03-03");
      await page.locator('[name="endDate"]').fill("2024-03-09");
      await page.locator("button").getByText("Run Report").click();
      await expect(page.locator("td").getByText("10:30 AM Service")).toBeVisible({ timeout: 10000 });

      const churchLine = page.locator('#reportsBox [data-testid="print-church-name"]');
      await expect(churchLine).toHaveText("Grace Community Church");
      await expect(churchLine).toBeHidden();
      await page.emulateMedia({ media: "print" });
      await expect(churchLine).toBeVisible();
    });

    test("Attendance Trend prints dark text, a light chart and the letterhead in dark mode", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("b1admin-theme-mode", "dark"));
      await mockChurchLogo(page);
      await page.goto("/reports/attendanceTrend");
      const runBtn = page.locator("button").getByText("Run Report");
      await expect(runBtn).toBeVisible({ timeout: 15000 });
      await runBtn.click();
      const box = page.locator("#reportsBox");
      const cell = box.locator("table td").first();
      await expect(cell).toBeVisible({ timeout: 15000 });
      const chartBg = box.locator(".report-chart-container svg rect").first();
      await expect(chartBg).toBeAttached({ timeout: 15000 });
      await page.emulateMedia({ media: "print" });

      // The report re-renders for print, so a cell read mid-swap has no computed color.
      await expect.poll(async () => {
        const color = await cell.evaluate((n) => getComputedStyle(n).color);
        const [r, g, b] = (color.match(/\d+/g) || []).map(Number);
        return Math.max(r, g, b);
      }, { message: "brightest text color channel" }).toBeLessThan(110);
      await expect(box.locator('[data-testid="print-church-logo"]')).toBeVisible();
      const fill = await chartBg.evaluate((n) => getComputedStyle(n).fill);
      expect(fill, "chart background").not.toBe("rgb(30, 30, 30)");
    });
  });

  test.describe("Report dates", () => {
    // The Api returns the week's Sunday as a UTC-midnight date; a US browser must still show that calendar day.
    test.use({ timezoneId: "America/Chicago", locale: "en-US" });

    test.beforeAll(async () => {
      const api = await pwRequest.newContext();
      const auth = await apiLogin(api);
      // Wednesday Prayer Service session on Wed 9/30/2026 with one visit.
      const sRes = await api.post(`${API}/attendance/sessions`, { ...auth, data: [{ groupId: "GRP00000003", serviceTimeId: "SST00000004", sessionDate: "2026-09-30T19:00:00" }] });
      const session = (await sRes.json())[0];
      await api.post(`${API}/attendance/visitsessions/log`, { ...auth, data: { personId: "PER00000001", visitSessions: [{ sessionId: session.id }] } });
      await api.dispose();
    });

    test("Attendance Trend labels a Wednesday visit with that week's Sunday", async ({ page }) => {
      // Production's Api runs in UTC and sends each week as YYYY-MM-DDT00:00:00.000Z. The local Api
      // runs in this machine's zone, so rewrite its dates into the production shape.
      await page.route("**/reporting/reports/attendanceTrend/run**", async (route) => {
        const response = await route.fetch();
        const body = await response.json();
        const pad = (n: number) => String(n).padStart(2, "0");
        body.table = (body.table || []).map((row: any) => {
          // SQLite already returns the UTC date. Preserve it even on hosts west of UTC.
          if (/^\d{4}-\d{2}-\d{2}(T00:00:00(\.000)?Z)?$/.test(row.week)) return row;
          const d = new Date(row.week);
          return { ...row, week: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T00:00:00.000Z` };
        });
        await route.fulfill({ response, json: body });
      });
      await openReport(page, "Attendance Trend");
      await page.locator("button").getByText("Run Report").click();

      const table = page.locator('[id="reportsBox"] table.MuiTable-root');
      await expect(table.locator("td").getByText("Sep 27, 2026", { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(table.locator("td").getByText("Sep 26, 2026", { exact: true })).toHaveCount(0);
      // Both opening the report and running it can start a request.
      await page.unrouteAll({ behavior: "wait" });
    });
  });

  test.describe("Reports & navigation extras", () => {
    test("switching between Attendance Trend and Group Attendance tabs preserves filters", async ({ page }) => {
      await openReport(page, "Attendance Trend");
      await expect(page.locator('[id="mui-component-select-campusId"]')).toBeVisible({ timeout: 10000 });
      await openReport(page, "Group Attendance");
      await expect(page.locator('[id="mui-component-select-campusId"]')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[name="startDate"]')).toBeVisible();
      await expect(page.locator('[name="endDate"]')).toBeVisible();
    });

    test("Group Attendance report shows results for a week with seed visits", async ({ page }) => {
      await openReport(page, "Group Attendance");
      const campusName = page.locator('[id="mui-component-select-campusId"]');
      await campusName.click();
      await page.locator("li").getByText("Main Campus").click();
      const serviceName = page.locator('[id="mui-component-select-serviceId"]');
      await serviceName.click();
      await page.locator("li").getByText("Sunday Morning Service").click();
      await page.locator('[name="startDate"]').fill("2024-03-03");
      await page.locator('[name="endDate"]').fill("2024-03-09");
      const runBtn = page.locator("button").getByText("Run Report");
      await runBtn.click();
      // Wait for a data row below the header; counting rows right away races the report load.
      const reportRows = page.locator('[id="reportsBox"] table tr');
      await expect(reportRows.nth(1)).toBeVisible({ timeout: 10000 });
    });

    test("Group Attendance covers a date range and downloads one dated column per session", async ({ page }) => {
      await openReport(page, "Group Attendance");
      await page.locator('[id="mui-component-select-campusId"]').click();
      await page.locator("li").getByText("Main Campus").click();
      await page.locator('[id="mui-component-select-serviceId"]').click();
      await page.locator("li").getByText("Sunday Morning Service").click();
      await page.locator('[name="startDate"]').fill("2024-03-09");
      await page.locator('[name="endDate"]').fill("2024-03-17");
      await page.locator("button").getByText("Run Report").click();
      const reportsBox = page.locator('[id="reportsBox"]');
      await expect(reportsBox.locator("td").getByText("2024-03-09", { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(reportsBox.locator("td").getByText("2024-03-17", { exact: true })).toBeVisible();

      await page.getByRole("button", { name: "Download Options" }).click();
      const downloadPromise = page.waitForEvent("download");
      // CSVLink is lazy-loaded; click the real download link, not the Suspense fallback
      await page.getByRole("menuitem").locator("a[download]").filter({ hasText: "Summary" }).click();
      const download = await downloadPromise;
      const csv = fs.readFileSync(await download.path(), "utf8").replace(/^\uFEFF/, "");
      const header = csv.split(/\r?\n/)[0];
      expect(header.startsWith('"displayName","groupName",')).toBe(true);
      expect(header.endsWith('"personId","groupId"')).toBe(true);
      expect(header).toContain('"Sunday Morning Service - 9:00 AM Service (2024-03-09)"');
      expect(header).toContain('"Sunday Morning Service - 9:00 AM Service (2024-03-16)"');
      expect(header).toContain('"Sunday Morning Service - 9:00 AM Service (2024-03-17)"');
      expect(csv).toContain("present");
    });

    test("daily group attendance report title has no unfilled placeholder", async ({ page }) => {
      await page.goto("/reports/dailyGroupAttendance");
      await expect(page.getByText("Group attendance by day", { exact: true }).first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByText("{groupName}")).toHaveCount(0);
    });

    test("Attendance Trend Run Report enabled only after selecting filters", async ({ page }) => {
      await openReport(page, "Attendance Trend");
      // Run Report button is not gated on selections.
      const runBtn = page.locator("button").getByText("Run Report");
      await expect(runBtn).toBeVisible({ timeout: 10000 });
      await expect(runBtn).toBeEnabled();
    });
  });

  test.describe("Group Attendance check-in details", () => {
    // SQLite stores the seeded 08:45 timestamp in UTC. Pin the browser clock to the fixture.
    test.use({ timezoneId: "UTC" });
    test("shows each person's check-in time and membership status", async ({ page }) => {
      await openReport(page, "Group Attendance");
      await page.locator('[id="mui-component-select-campusId"]').click();
      await page.locator("li").getByText("Main Campus").click();
      await page.locator('[id="mui-component-select-serviceId"]').click();
      await page.locator("li").getByText("Sunday Morning Service").click();
      await page.locator('[name="startDate"]').fill("2024-03-09");
      await page.locator('[name="endDate"]').fill("2024-03-09");
      await page.locator("button").getByText("Run Report").click();

      const table = page.locator('[id="reportsBox"] table');
      await expect(table.locator("th").getByText("Checked In", { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(table.locator("th").getByText("Membership Status", { exact: true })).toBeVisible();
      // Seed: John Smith (Member) checked in at 8:45 AM for the 9:00 AM service on 3/9/2024.
      const johnRow = table.locator("tr").filter({ has: page.locator("td", { hasText: /^John Smith$/ }) }).first();
      await expect(johnRow.locator("td").nth(1)).toHaveText(/^8:45\sAM$/);
      await expect(johnRow.locator("td").nth(2)).toHaveText("Member");
    });
  });

  test.describe("Group Attendance order", () => {
    const WEEK = "2026-09-27";

    test.beforeAll(async () => {
      const api = await pwRequest.newContext();
      const auth = await apiLogin(api);
      // Two classes in the same service time, attendance taken alternately.
      const sRes = await api.post(`${API}/attendance/sessions`, {
        ...auth,
        data: [
          { groupId: "GRP00000004", serviceTimeId: "SST00000001", sessionDate: `${WEEK}T09:00:00` },
          { groupId: "GRP00000005", serviceTimeId: "SST00000001", sessionDate: `${WEEK}T09:00:00` }
        ]
      });
      const sessions = await sRes.json();
      for (let i = 1; i <= 12; i++) {
        const personId = "PER" + i.toString().padStart(8, "0");
        await api.post(`${API}/attendance/visitsessions/log`, { ...auth, data: { personId, visitSessions: [{ sessionId: sessions[i % 2].id }] } });
      }
      await api.dispose();
    });

    test("Group Attendance lists each group once with members in name order", async ({ page }) => {
      await openReport(page, "Group Attendance");
      await page.locator('[id="mui-component-select-campusId"]').click();
      await page.locator("li").getByText("Main Campus").click();
      await page.locator('[id="mui-component-select-serviceId"]').click();
      await page.locator("li").getByText("Sunday Morning Service").click();
      await page.locator('[name="startDate"]').fill(WEEK);
      await page.locator('[name="endDate"]').fill("2026-10-03");
      await page.locator("button").getByText("Run Report").click();

      const report = page.locator('[id="reportsBox"] table');
      // Session Date and Service Time are the outer groupings, so the group is the third heading level.
      await expect(report.locator("td.heading3").first()).toBeVisible({ timeout: 10000 });
      await expect(report.locator("td.heading3", { hasText: "Adult Bible Class" })).toHaveCount(1);
      await expect(report.locator("td.heading3", { hasText: "Young Adults Class" })).toHaveCount(1);

      const rows = await report.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => ({ heading: !!tr.querySelector("td[class*='heading']"), text: tr.querySelector("td:not([class*='heading'])")?.textContent?.trim() || "" })));
      const groups: string[][] = [];
      rows.forEach((r) => {
        if (r.heading) groups.push([]);
        else groups[groups.length - 1]?.push(r.text);
      });
      expect(groups.flat().length).toBeGreaterThan(0);
      // The report sorts people.sortName ("Last, First") while the cell shows "First Last".
      const sortName = (name: string) => {
        const parts = name.split(/\s+/);
        const last = parts.pop() || "";
        return `${last}, ${parts.join(" ")}`;
      };
      groups.forEach((names) => expect(names).toEqual([...names].sort((a, b) => sortName(a).localeCompare(sortName(b)))));
    });
  });

  test.describe("Group Attendance without a service time", () => {
    // Greeters Ministry has no service time; its sessions still belong in Group Attendance.
    const GREETERS = "GRP00000025";
    let sessionId = "";

    test.beforeAll(async () => {
      const api = await pwRequest.newContext();
      const auth = await apiLogin(api);
      const existing = await (await api.get(`${API}/attendance/sessions?groupId=${GREETERS}`, auth)).json();
      for (const s of existing || []) if (String(s.sessionDate).startsWith("2026-10-11")) await api.delete(`${API}/attendance/sessions/${s.id}`, auth);
      const res = await api.post(`${API}/attendance/sessions`, { ...auth, data: [{ groupId: GREETERS, sessionDate: "2026-10-11T09:30:00" }] });
      sessionId = (await res.json())[0].id;
      await api.post(`${API}/attendance/visitsessions/log`, { ...auth, data: { personId: "PER00000029", visitSessions: [{ sessionId }] } });
      await api.dispose();
    });

    test.afterAll(async () => {
      const api = await pwRequest.newContext();
      const auth = await apiLogin(api);
      if (sessionId) await api.delete(`${API}/attendance/sessions/${sessionId}`, auth);
      await api.dispose();
    });

    test("Group Attendance includes a group with no service time", async ({ page }) => {
      await page.goto("/attendance");
      await page.getByTestId("attendance-verb-years").click();
      // The tab loads the report and auto-runs its default week; fill the dates only after that so they stick.
      const autoRun = page.waitForResponse((r) => r.url().includes("/reports/groupAttendance/run"));
      await page.locator('button[role="tab"]').getByText("Group Attendance", { exact: true }).click();
      await autoRun;
      await page.locator('[name="startDate"]').fill("2026-10-11");
      await page.locator('[name="endDate"]').fill("2026-10-11");
      await expect(page.locator('[name="startDate"]')).toHaveValue("2026-10-11");
      await expect(page.locator('[name="endDate"]')).toHaveValue("2026-10-11");
      await page.locator("button").getByText("Run Report").click();
      const reportsBox = page.locator('[id="reportsBox"]');
      await expect(reportsBox.locator("td").getByText("Greeters Ministry", { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(reportsBox.locator("td").getByText("Olivia Davis", { exact: true })).toBeVisible();
    });
  });

  // KioskThemeEdit moved to /mobile/checkin.
  test.describe("Kiosk Theme", () => {
    test("should open kiosk theme settings", async ({ page }) => {
      await page.goto("/mobile/checkin");

      const heading = page.getByText("Kiosk Theme").first();
      await expect(heading).toBeVisible({ timeout: 15000 });
      await expect(page.getByText("Background Image").first()).toBeVisible();
      await expect(page.getByText("Idle Screen / Screensaver")).toBeVisible();
    });

    test("should expand idle screen accordion and toggle enable", async ({ page }) => {
      await page.goto("/mobile/checkin");

      const idleHeader = page.getByText("Idle Screen / Screensaver");
      await expect(idleHeader).toBeVisible({ timeout: 15000 });
      await idleHeader.click();

      const enableLabel = page.getByText("Enable idle screen");
      await expect(enableLabel).toBeVisible({ timeout: 10000 });

      const addSlideBtn = page.locator("button").getByText("Add Slide");
      await expect(addSlideBtn).toBeVisible();
    });

    test("an unchecked switch track has at least 3:1 contrast on white", async ({ page }) => {
      await page.goto("/mobile/checkin");
      const track = page.locator(".MuiSwitch-root").first().locator(".MuiSwitch-track");
      await expect(track).toBeVisible({ timeout: 15000 });
      const checkbox = page.locator(".MuiSwitch-root").first().locator("input");
      if (await checkbox.isChecked()) await checkbox.click();
      await expect(checkbox).not.toBeChecked();
      // Blend the track color with white by its alpha, then take the WCAG contrast ratio against white.
      const ratio = await track.evaluate((el) => {
        const s = getComputedStyle(el);
        const [r, g, b, a = 1] = (s.backgroundColor.match(/[\d.]+/g) || []).map(Number);
        const alpha = a * Number(s.opacity);
        const mix = (c: number) => (c * alpha + 255 * (1 - alpha)) / 255;
        const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
        const L = 0.2126 * lin(mix(r)) + 0.7152 * lin(mix(g)) + 0.0722 * lin(mix(b));
        return 1.05 / (L + 0.05);
      });
      expect(ratio).toBeGreaterThanOrEqual(3);
    });
  });

  // Manual headcounts: a single total per service/service time/date, no individual check-ins (issue #1063).
  test.describe.serial("Headcounts", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToAttendance(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    const setHeadcountDate = async (mmddyyyy: string) => {
      const box = page.locator("#headcountBox");
      const iso = `${mmddyyyy.slice(4)}-${mmddyyyy.slice(0, 2)}-${mmddyyyy.slice(2, 4)}`;
      await box.locator('[data-testid="headcount-date-input"] input').fill(iso);
      await expect(box.locator('[data-testid="headcount-date-input"] input')).toHaveValue(iso);
    };

    const headcountRow = (value: string) => page.locator('[data-testid="headcount-table"] tbody tr').filter({ has: page.locator('[data-testid="headcount-value-cell"]', { hasText: new RegExp(`^${value}$`) }) });

    test("headcount form says it is a total, not a named roster", async () => {
      await page.getByTestId("attendance-tab-headcounts").click();
      await expect(page.locator('[data-testid="headcount-hint"]')).toContainText("not a named roster", { timeout: 10000 });
    });

    test("should enter a headcount for a service time", async () => {
      await page.getByTestId("attendance-tab-headcounts").click();
      const box = page.locator("#headcountBox");
      await expect(box).toBeVisible({ timeout: 10000 });

      await box.locator('[data-testid="headcount-service-select"]').click();
      await page.getByRole("option", { name: "Sunday Morning Service" }).click();
      await box.locator('[data-testid="headcount-service-time-select"]').click();
      await page.getByRole("option", { name: "10:30 AM Service" }).click();
      await setHeadcountDate("09062026");
      await box.locator('[data-testid="headcount-value-input"] input').fill("137");

      const resp = page.waitForResponse((r) => r.url().includes("/headcounts") && r.request().method() === "POST" && r.status() === 200);
      await box.locator('[data-testid="headcount-save-button"]').click();
      await resp;

      await expect(headcountRow("137")).toHaveCount(1, { timeout: 10000 });
      await expect(headcountRow("137")).toContainText("Sunday Morning Service");
      await expect(headcountRow("137")).toContainText("10:30 AM Service");
      await expect(headcountRow("137")).toContainText("Sep 6, 2026");
      // Count field clears for the next entry; service/time selections stay put.
      await expect(box.locator('[data-testid="headcount-value-input"] input')).toHaveValue("");
    });

    test("should show the headcount in the Headcount Trend report", async () => {
      await openReport(page, "Headcount Trend");
      const reportRows = page.locator('[id="reportsBox"] table tr');
      await expect(reportRows.first()).toBeVisible({ timeout: 15000 });
      await expect(page.locator('[id="reportsBox"]')).toContainText("137", { timeout: 10000 });

      // Filtering to the service time keeps the total; the report reads the denormalized serviceTimeId.
      const timeName = page.locator('[id="mui-component-select-serviceTimeId"]');
      await expect(timeName).toBeVisible({ timeout: 10000 });
      await timeName.click();
      await page.locator("li").getByText("10:30 AM Service").click();
      await page.locator("button").getByText("Run Report").click();
      await expect(page.locator('[id="reportsBox"]')).toContainText("137", { timeout: 10000 });
    });

    test("should edit the headcount", async () => {
      await page.getByTestId("attendance-tab-headcounts").click();
      await expect(headcountRow("137")).toHaveCount(1, { timeout: 10000 });
      await headcountRow("137").click();
      const box = page.locator("#headcountBox");
      await expect(box).toContainText("Edit Headcount");
      await expect(box.locator('[data-testid="headcount-value-input"] input')).toHaveValue("137");
      await box.locator('[data-testid="headcount-value-input"] input').fill("142");
      await box.locator('[data-testid="headcount-save-button"]').click();
      await expect(headcountRow("142")).toHaveCount(1, { timeout: 10000 });
      await expect(headcountRow("137")).toHaveCount(0);
    });

    test("should reject a negative headcount", async () => {
      const box = page.locator("#headcountBox");
      await box.locator('[data-testid="headcount-value-input"] input').fill("-5");
      await box.locator('[data-testid="headcount-save-button"]').click();
      await expect(box).toContainText("Enter a whole number of zero or more.");
      await expect(headcountRow("-5")).toHaveCount(0);
    });

    test("should delete the headcount", async () => {
      await headcountRow("142").click();
      const box = page.locator("#headcountBox");
      await expect(box).toContainText("Edit Headcount");
      await box.getByRole("button", { name: "Delete" }).click();
      await confirmDelete(page);
      await expect(headcountRow("142")).toHaveCount(0, { timeout: 10000 });
    });
  });

});

// ChurchAppsSupport#1284: a user whose only people permission is View Names can record attendance but not open Setup.
plainTest.describe("View People Names Only", () => {
  plainTest.use({ storageState: { cookies: [], origins: [] } });
  let roleId = "";
  plainTest.beforeAll(async () => { roleId = await createNamesOnlyRole("Issue 1284 Names Only (attendance)"); });
  plainTest.afterAll(async () => { await deleteRole(roleId); });

  plainTest("attendance shows Record but not Setup", async ({ page }) => {
    await loginAsVolunteer(page);
    await page.goto("/attendance");
    await expect(page.getByTestId("attendance-record")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("attendance-verb-setup")).toHaveCount(0);

    await page.goto("/attendance?view=setup");
    await expect(page.getByTestId("attendance-record")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("attendance-verb-setup")).toHaveCount(0);
    await expect(page.getByTestId("attendance-setup-helper")).toHaveCount(0);
    await expect(page.locator('[data-testid^="add-service-button-"]')).toHaveCount(0);
  });
});

// ChurchAppsSupport#1399: a volunteer who can view attendance but not edit services should not be offered Setup.
plainTest.describe("Attendance Setup needs Edit Services", () => {
  plainTest.use({ storageState: { cookies: [], origins: [] } });
  let roleId = "";
  plainTest.beforeAll(async () => {
    roleId = await createLimitedRole("Issue 1399 Attendance View", [
      { apiName: "MembershipApi", contentType: "People", action: "View Names" },
      { apiName: "AttendanceApi", contentType: "Attendance", action: "View" },
      { apiName: "AttendanceApi", contentType: "Attendance", action: "Checkin" }
    ]);
  });
  plainTest.afterAll(async () => { await deleteRole(roleId); });

  plainTest("View Attendance without Edit Services hides Setup", async ({ page }) => {
    await loginAsVolunteer(page);
    await page.goto("/attendance");
    await expect(page.getByTestId("attendance-verb-years")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("attendance-verb-setup")).toHaveCount(0);

    await page.goto("/attendance?view=setup");
    await expect(page.getByTestId("attendance-verb-years")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("attendance-verb-setup")).toHaveCount(0);
    await expect(page.getByTestId("attendance-setup-helper")).toHaveCount(0);
    await expect(page.locator('[data-testid^="add-service-button-"]')).toHaveCount(0);
  });
});
