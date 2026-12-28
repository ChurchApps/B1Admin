import { test, expect, type Page } from "@playwright/test";
import { createLimitedRole, deleteRole, loginAsVolunteer, trackDenied } from "./helpers/names-only-role";

// The Registrations and Calendars permissions open their own pages without Content Edit.
const EVENT_ID = "EVT00000001";

test.use({ storageState: { cookies: [], origins: [] } });
test.describe.configure({ mode: "serial" });

const menu = (page: Page, url: string) => page.locator(`header a[href="${url}"], .MuiDrawer-root a[href="${url}"]`);

const withRole = async (contentType: string, action: string, run: () => Promise<void>) => {
  const roleId = await createLimitedRole(`${contentType} ${action} only`, [{ apiName: "ContentApi", contentType, action }]);
  try {
    await run();
  } finally {
    await deleteRole(roleId);
  }
};

test("Registrations View opens the roster without edit controls", async ({ page }) => {
  await withRole("Registrations", "View", async () => {
    await loginAsVolunteer(page);
    const denied = trackDenied(page);
    await page.goto("/registrations");
    await expect(page.getByTestId("registrations-search")).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("registrations-add-from-calendars")).toHaveCount(0);
    await page.goto(`/registrations/${EVENT_ID}`);
    await expect(page.getByTestId("registration-capacity")).toBeVisible({ timeout: 20000 });
    await expect(page.getByRole("button", { name: "Add Attendee" })).toHaveCount(0);
    await expect(page.getByTestId("registration-settings-button")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(denied).toEqual([]);
  });
});

test("Content Edit still opens event settings, and says why the roster is hidden", async ({ page }) => {
  await withRole("Content", "Edit", async () => {
    await loginAsVolunteer(page);
    const denied = trackDenied(page);
    await page.goto(`/registrations/${EVENT_ID}`);
    await expect(page.getByTestId("permission-denied")).toContainText("who has registered", { timeout: 20000 });
    await page.getByTestId("registration-settings-button").click();
    await expect(page.getByTestId("registration-enabled-switch")).toBeVisible();
    await expect(page.getByTestId("coupons-accordion")).toHaveCount(0);
    await page.waitForLoadState("networkidle");
    expect(denied).toEqual([]);
  });
});

test("Calendars Admin opens approvals from the menu", async ({ page }) => {
  await withRole("Calendars", "Admin", async () => {
    await loginAsVolunteer(page);
    await page.goto("/calendars/approvals");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("permission-denied")).toHaveCount(0);
    await expect(menu(page, "/registrations")).toHaveCount(0);
  });
});
