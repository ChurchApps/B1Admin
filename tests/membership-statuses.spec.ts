import { test, expect, chromium, request as pwRequest, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { login } from "./helpers/auth";
import { STORAGE_STATE_PATH } from "./global-setup";
import { navigateToPeople } from "./helpers/navigation";
import { openPersonRow, SEED_PEOPLE } from "./helpers/fixtures";
import { API, apiAuth, apiLogin } from "./helpers/customizations";

// ChurchAppsSupport#1745: a church adds its own membership statuses (each behaving like a built-in) and hides
// built-ins it does not use (Settings → Customizations → Membership Statuses). The person editor offers the
// church's statuses, leaves hidden ones out, and still shows a person's current status when it is hidden.
const CUSTOM = "Op Shop Volunteer";
const PATRICIA_ID = "PER00000062"; // Patricia Moore, a Member in the demo seed

test.describe.serial("Membership statuses", () => {
  let browser: Browser;
  let page: Page;
  let api: APIRequestContext;
  let jwt: string;

  const resetData = async () => {
    await api.post(`${API}/membership/settings`, { ...apiAuth(jwt), data: [{ keyName: "membershipStatuses", value: "", public: 1 }] });
    await api.post(`${API}/membership/people/bulk-update`, { ...apiAuth(jwt), data: { personIds: [PATRICIA_ID], updates: { membershipStatus: "Member" } } });
  };

  test.beforeAll(async () => {
    api = await pwRequest.newContext();
    jwt = await apiLogin(api);
    await resetData();
    browser = await chromium.launch();
    const ctx = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await ctx.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    await resetData().catch(() => { });
    await browser?.close();
    await api?.dispose();
  });

  test("admin adds a status that behaves like Guest and hides Staff and Member", async () => {
    await page.goto("/settings#customizations");
    const card = page.locator("#section-customizations").getByTestId("membership-statuses-card");
    await expect(card).toBeVisible({ timeout: 15000 });

    // Guest and Visitor are given to new people automatically, so they cannot be hidden.
    await expect(card.getByTestId("status-shown-Guest")).toBeDisabled();
    await expect(card.getByTestId("status-shown-Visitor")).toBeDisabled();

    await card.getByTestId("new-status-name-input").fill(CUSTOM);
    await card.getByTestId("add-status-button").click();
    await expect(card.getByTestId("custom-status-name-0")).toHaveValue(CUSTOM);
    await expect(card.getByTestId("custom-status-base-0")).toHaveValue("Guest");

    await card.getByTestId("status-shown-Staff").uncheck();
    await card.getByTestId("status-shown-Member").uncheck();
    await card.getByTestId("save-membership-statuses-button").click();
    await expect(card.getByTestId("membership-statuses-saved")).toBeVisible({ timeout: 10000 });

    await page.reload();
    const reloaded = page.getByTestId("membership-statuses-card");
    await expect(reloaded.getByTestId("custom-status-name-0")).toHaveValue(CUSTOM, { timeout: 15000 });
    await expect(reloaded.getByTestId("status-shown-Staff")).not.toBeChecked();
  });

  test("the person editor offers the church's status, hides Staff and keeps a person's hidden status", async () => {
    await navigateToPeople(page);
    await openPersonRow(page, SEED_PEOPLE.DONALD);
    await page.getByTestId("edit-person-button").click();
    const status = page.getByTestId("membership-status-select");
    await expect(status).toBeVisible({ timeout: 10000 });
    // Donald is a Member; Member is hidden but stays selected so saving never changes it.
    await expect(status.getByRole("combobox")).toHaveText("Member");
    await status.getByRole("combobox").click();
    const listbox = page.getByRole("listbox");
    await expect(listbox.getByRole("option", { name: CUSTOM, exact: true })).toBeVisible({ timeout: 10000 });
    await expect(listbox.getByRole("option", { name: "Member", exact: true })).toBeVisible();
    await expect(listbox.getByRole("option", { name: "Staff", exact: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
  });

  test("a person set to the church's status shows it on their record", async () => {
    await navigateToPeople(page);
    await openPersonRow(page, SEED_PEOPLE.PATRICIA);
    await page.getByTestId("edit-person-button").click();
    const form = page.locator("#personDetailsBox");
    const status = form.getByTestId("membership-status-select");
    await expect(status).toBeVisible({ timeout: 10000 });
    await status.getByRole("combobox").click();
    await page.getByRole("listbox").getByRole("option", { name: CUSTOM, exact: true }).click();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(form).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByText(CUSTOM, { exact: true }).first()).toBeVisible({ timeout: 10000 });
  });

  test("a status someone still has cannot be deleted", async () => {
    await page.goto("/settings#customizations");
    const card = page.getByTestId("membership-statuses-card");
    await expect(card.getByTestId("custom-status-delete-0")).toBeDisabled({ timeout: 15000 });
    await expect(card.getByTestId("custom-status-row-0")).toContainText("In use: 1");
  });
});
