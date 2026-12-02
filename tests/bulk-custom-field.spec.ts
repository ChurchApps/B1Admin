import { test, expect, chromium, request as pwRequest, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { login } from "./helpers/auth";
import { STORAGE_STATE_PATH } from "./global-setup";
import { navigateToPeople } from "./helpers/navigation";
import { apiLogin, deletePack, publishPack } from "./helpers/customizations";

// Issue #1015: select people in the People list, then Actions > Set Custom Field
// to set a Yes/No custom field on all of them at once. The field comes from a disposable customization pack that
// also places it on the person record (identity.details) so the bulk-set value can be checked there.
const SUFFIX = Date.now().toString();
const PACK_ID = "zz-e2e-bulk-newsletter";
const FIELD_KEY = "zz_newsletter";
const FIELD_NAME = `Zz Newsletter ${SUFFIX}`;
const PACK = {
  engine: 1,
  id: PACK_ID,
  name: "Zz E2E Bulk Newsletter",
  description: "Playwright fixture pack (tests/bulk-custom-field.spec.ts). Safe to delete.",
  version: "1.0.0",
  objects: { person: { fields: [{ key: FIELD_KEY, label: FIELD_NAME, type: "boolean" }] } },
  screens: { "person.overview": { slots: { "identity.details": [{ type: "boolean", label: `${FIELD_NAME}:`, bind: `custom.${FIELD_KEY}`, trueLabel: "Yes", falseLabel: "No" }] } } }
};
const LAST_NAME = `BulkCustom${SUFFIX}`;
const PEOPLE = [
  { first: "Priscilla", last: LAST_NAME, email: `bulk-custom-a-${SUFFIX}@example.com` },
  { first: "Aquila", last: LAST_NAME, email: `bulk-custom-b-${SUFFIX}@example.com` }
];

test.describe.serial("Bulk custom field (#1015)", () => {
  let browser: Browser;
  let page: Page;
  let api: APIRequestContext;
  let jwt: string;

  test.beforeAll(async () => {
    api = await pwRequest.newContext();
    jwt = await apiLogin(api);
    await deletePack(api, jwt, PACK_ID);
    browser = await chromium.launch();
    const ctx = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await ctx.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    if (api && jwt) await deletePack(api, jwt, PACK_ID);
    await api?.dispose();
    await browser?.close();
  });

  test("setup: a Yes/No custom field and two people", async () => {
    test.slow();
    await publishPack(api, jwt, PACK);

    for (const person of PEOPLE) {
      await navigateToPeople(page);
      await page.locator('[name="first"]').fill(person.first);
      await page.locator('[name="last"]').fill(person.last);
      await page.locator('[name="email"]').fill(person.email);
      await page.locator('[type="submit"]').click();
      await page.waitForURL(/\/people\/[^/]+/, { timeout: 20000 });
    }
  });

  test("sets the field on every selected person", async () => {
    test.slow();
    await navigateToPeople(page);
    await page.locator('input[name="searchText"]').fill(LAST_NAME);
    await page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 20000 });

    const rows = page.locator("table tbody tr").filter({ hasText: LAST_NAME });
    await expect(rows).toHaveCount(2, { timeout: 20000 });
    for (const person of PEOPLE) {
      await page.locator("table tbody tr").filter({ hasText: `${person.first} ${LAST_NAME}` }).first().getByRole("checkbox").check();
    }

    await page.getByTestId("bulk-actions-button").click();
    await page.getByTestId("bulk-action-custom-field").click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible({ timeout: 10000 });
    await dialog.getByTestId("bulk-custom-field-select").click();
    await page.getByRole("option", { name: FIELD_NAME, exact: true }).click();
    await dialog.getByTestId("bulk-custom-value-select").click();
    await page.getByRole("option", { name: "Yes", exact: true }).click();

    const saved = page.waitForResponse((r) => r.url().includes("/personfieldvalues") && r.request().method() === "POST" && r.status() === 200, { timeout: 20000 });
    await dialog.getByTestId("bulk-custom-field-apply").click();
    await saved;
    await expect(dialog).toHaveCount(0, { timeout: 10000 });

    for (const person of PEOPLE) {
      await navigateToPeople(page);
      await page.locator('input[name="searchText"]').fill(LAST_NAME);
      await page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 20000 });
      await page.locator("table tbody tr").filter({ hasText: `${person.first} ${LAST_NAME}` }).first().getByRole("link").first().click();
      await page.waitForURL(/\/people\/[^/]+/, { timeout: 20000 });
      await expect(page.getByText(`${FIELD_NAME}: Yes`, { exact: true })).toBeVisible({ timeout: 20000 });
    }
  });
});
