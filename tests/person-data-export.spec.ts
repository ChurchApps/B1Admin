import { peopleTest as test, expect } from "./helpers/test-fixtures";
import { SEED_PEOPLE, openPersonRow } from "./helpers/fixtures";
import { createLimitedRole, deleteRole, loginAsVolunteer } from "./helpers/names-only-role";

const API_BASE = process.env.API_BASE || "http://localhost:8084";

test.describe("Person data export", () => {
  test("downloads the full data packet from the record actions", async ({ page }) => {
    await openPersonRow(page, SEED_PEOPLE.DONALD);

    const exportButton = page.locator('[data-testid="export-person-data-button"]');
    await expect(exportButton).toBeVisible({ timeout: 10000 });

    const [download, response] = await Promise.all([
      page.waitForEvent("download", { timeout: 15000 }),
      page.waitForResponse((r) => r.url().includes("/gdpr/people/") && r.url().includes("/export") && r.status() === 200, { timeout: 15000 }),
      exportButton.click()
    ]);

    expect(download.suggestedFilename()).toMatch(/^person-data-.+\.json$/);

    const packet = await response.json();
    expect(packet.exportedAt).toBeTruthy();
    for (const key of [
      "person", "groups", "notes", "formSubmissions", "customFieldValues", "tasks", "subscriptions", "eventRsvps"
    ]) {
      expect(packet).toHaveProperty(key);
    }
    expect(packet).not.toHaveProperty("privateMessages");
  });
});

test.describe("Person data tools without domain admin", () => {
  let roleId = "";
  test.afterAll(async () => { await deleteRole(roleId); });

  test("staff who can edit people get neither Export Data nor Anonymize", async ({ browser }) => {
    roleId = await createLimitedRole("Zz People Editor", [{ apiName: "MembershipApi", contentType: "People", action: "View" }, { apiName: "MembershipApi", contentType: "People", action: "Edit" }]);
    const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const page = await context.newPage();
    await loginAsVolunteer(page);
    await page.goto("/people/PER00000082");
    await expect(page.getByTestId("edit-person-button")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("export-person-data-button")).toHaveCount(0);
    await page.getByTestId("edit-person-button").click();
    await expect(page.getByTestId("disable-private-messages-checkbox")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("Data Management")).toHaveCount(0);

    const login = await (await context.request.post(`${API_BASE}/membership/users/login`, { data: { email: "volunteer@b1.church", password: "password" } })).json();
    const jwt = login.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001").jwt;
    const headers = { Authorization: "Bearer " + jwt };
    expect((await context.request.get(`${API_BASE}/membership/gdpr/people/PER00000082/export`, { headers })).status()).toBe(401);
    await context.close();
  });
});
