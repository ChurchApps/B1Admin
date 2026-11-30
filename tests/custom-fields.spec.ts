import { test, expect, chromium, request as pwRequest, type APIRequestContext, type Browser, type Page } from "@playwright/test";
import { login } from "./helpers/auth";
import { STORAGE_STATE_PATH } from "./global-setup";
import { navigateToPeople } from "./helpers/navigation";
import { openPersonRow, SEED_PEOPLE } from "./helpers/fixtures";
import { apiLogin, deletePack, publishPack } from "./helpers/customizations";

// Person custom fields come from customization packs (Settings → Customizations): a pack defines the field and
// places it on the edit form and the person record. Each describe publishes its own disposable "zz-e2e-…" pack
// through the Api and deletes it (purging the field and its values) before and after.
const isCustomValuesSave = (r: { url: () => string; request: () => { method: () => string } }) =>
  r.request().method() === "POST" && new URL(r.url()).pathname.endsWith("/customfieldvalues");

// A pack with one person field, edited in person.edit custom.sections and shown in person.overview identity.details.
const personFieldPack = (packId: string, key: string, label: string, type: string, display: string, input: string) => ({
  engine: 1,
  id: packId,
  name: `Zz E2E ${label}`,
  description: "Playwright fixture pack (tests/custom-fields.spec.ts). Safe to delete.",
  version: "1.0.0",
  objects: { person: { fields: [{ key, label, type }] } },
  screens: {
    "person.overview": { slots: { "identity.details": [{ type: display, label, bind: `custom.${key}` }] } },
    "person.edit": { slots: { "custom.sections": [{ bind: `custom.${key}`, input, grid: { xs: 12, sm: 6 } }] } }
  }
});

// P-2 Custom fields as first-class schema: define a field, set a value on a person (round-trip), then filter by it
// in Advanced Search.
const FIELD_PACK = "zz-e2e-p2-shirt-size";
const FIELD_KEY = "zz_p2_shirt_size";
const FIELD_NAME = "Zz Playwright Shirt Size";
const FIELD_VALUE = "Large";

test.describe.serial("Custom Fields (P-2)", () => {
  let browser: Browser;
  let page: Page;
  let api: APIRequestContext;
  let jwt: string;

  test.beforeAll(async () => {
    api = await pwRequest.newContext();
    jwt = await apiLogin(api);
    await deletePack(api, jwt, FIELD_PACK);
    browser = await chromium.launch();
    const ctx = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await ctx.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    if (api && jwt) await deletePack(api, jwt, FIELD_PACK);
    await api?.dispose();
    await browser?.close();
  });

  test("admin can define a custom field with a customization pack", async () => {
    await publishPack(api, jwt, personFieldPack(FIELD_PACK, FIELD_KEY, FIELD_NAME, "text", "text", "text"));
    await page.goto("/settings#customizations");
    await expect(page.getByTestId(`pack-row-${FIELD_PACK}`)).toBeVisible({ timeout: 15000 });
  });

  test("a value set through the edit form shows in Personal Details", async () => {
    await navigateToPeople(page);
    await openPersonRow(page, SEED_PEOPLE.DONALD);

    await page.getByTestId("edit-person-button").click();
    const form = page.locator("#personDetailsBox");
    const input = form.getByTestId("custom-slot-person-edit-custom-sections").getByTestId(`custom-input-${FIELD_KEY}`);
    await expect(input).toBeVisible({ timeout: 10000 });
    await input.fill(FIELD_VALUE);
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 10000 });
    await form.getByRole("button", { name: "Save" }).click();
    expect((await saved).status()).toBe(200);

    // Value appears in the read-only Personal Details section, where the pack placed it...
    const details = page.getByTestId("custom-slot-person-overview-identity-details");
    await expect(details).toContainText(FIELD_NAME, { timeout: 10000 });
    await expect(details.getByText(FIELD_VALUE, { exact: true })).toBeVisible({ timeout: 10000 });

    // ...and persists across a reload.
    await page.reload();
    await expect(page.getByTestId("custom-slot-person-overview-identity-details").getByText(FIELD_VALUE, { exact: true })).toBeVisible({ timeout: 10000 });
  });

  test("advanced search filters people by the custom field", async () => {
    await navigateToPeople(page);
    await page.locator("#peopleSearch").getByRole("button", { name: "Advanced", exact: true }).click();

    // Expand the Custom Fields accordion so its filter list (incl. the new field) loads.
    await page.getByRole("button", { name: /Custom Fields/ }).click();
    const filterRow = page.locator("div").filter({ hasText: FIELD_NAME }).locator('input[type="checkbox"]').last();
    await filterRow.check();

    const searched = page.waitForResponse((r) => r.url().includes("/people/advancedSearch") && r.status() === 200, { timeout: 10000 }).catch((): null => null);
    // The row's value input sits alongside its operator select; fill by placeholder-agnostic text field.
    await page.getByRole("textbox").filter({ hasNot: page.locator('[name="searchText"]') }).last().fill(FIELD_VALUE);
    await searched;

    await expect(page.locator("table tbody tr").filter({ hasText: SEED_PEOPLE.DONALD })).toBeVisible({ timeout: 10000 });
  });
});

// Issue #1193: a custom field (e.g. a "Date Joined" Date field) can be turned on as
// a People list column from the column chooser's Custom tab.
const DATE_PACK = "zz-e2e-date-joined";
const DATE_FIELD_KEY = "zz_date_joined";
const DATE_FIELD_NAME = `Zz Date Joined ${Date.now()}`;
// A first-page person no other spec edits, so the parallel P-2 describe (Donald) never races this one.
const COLUMN_PERSON = "Elizabeth Anderson";

test.describe.serial("Custom field as a People list column", () => {
  let browser: Browser;
  let page: Page;
  let api: APIRequestContext;
  let jwt: string;

  test.beforeAll(async () => {
    api = await pwRequest.newContext();
    jwt = await apiLogin(api);
    await deletePack(api, jwt, DATE_PACK);
    browser = await chromium.launch();
    const ctx = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await ctx.newPage();
    await login(page);
  });

  test.afterAll(async () => {
    if (api && jwt) await deletePack(api, jwt, DATE_PACK);
    await api?.dispose();
    await browser?.close();
  });

  test("setup: a Date custom field set on Elizabeth Anderson", async () => {
    await publishPack(api, jwt, personFieldPack(DATE_PACK, DATE_FIELD_KEY, DATE_FIELD_NAME, "date", "date", "date"));
    // The page loaded /customizations/active at login (cached for 5 minutes); the pack was published through the
    // Api behind its back, so reload for the app to pick up the new person.edit custom.sections input.
    await page.reload();

    await navigateToPeople(page);
    await openPersonRow(page, COLUMN_PERSON);
    await page.getByTestId("edit-person-button").click();
    const form = page.locator("#personDetailsBox");
    const input = form.getByTestId("custom-slot-person-edit-custom-sections").getByTestId(`custom-input-${DATE_FIELD_KEY}`);
    await expect(input).toBeVisible({ timeout: 10000 });
    await input.fill("2024-05-01");
    const saved = page.waitForResponse(isCustomValuesSave, { timeout: 10000 });
    await form.getByRole("button", { name: "Save" }).click();
    expect((await saved).status()).toBe(200);
  });

  test("the custom field can be shown as a column in the People list", async () => {
    await navigateToPeople(page);
    await page.getByTestId("people-view-table").click();
    await page.getByTestId("columns-button").click();
    const dialog = page.locator("#fieldsMenu");
    await dialog.getByRole("tab", { name: "Custom" }).click();
    await dialog.getByRole("checkbox", { name: `Optional column ${DATE_FIELD_NAME}` }).check();
    await dialog.getByRole("button", { name: "Close" }).click();

    await expect(page.locator("#peopleTable thead")).toContainText(DATE_FIELD_NAME, { timeout: 10000 });
    const row = page.locator("#peopleTable tbody tr").filter({ hasText: COLUMN_PERSON }).first();
    await expect(row).toContainText("5/1/2024", { timeout: 10000 });
  });
});

// Person-field columns must survive an empty /forms response that resolves after
// /personfields (a church with no person forms, or a user without forms.admin).
test.describe("Custom field columns with no person forms", () => {
  const STUB_FIELD_NAME = "Zz Stub Baptism Date";

  test("an empty forms response arriving last keeps the custom column", async ({ page }) => {
    let personFieldsServed = 0;
    let formsServed = 0;
    await page.route("**/membership/personfields", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      await route.fulfill({ json: [{ id: "zzStubField", name: STUB_FIELD_NAME, fieldType: "date" }] });
      personFieldsServed++;
    });
    await page.route("**/membership/forms**", async (route) => {
      if (route.request().method() !== "GET") return route.continue();
      const servedBefore = personFieldsServed;
      for (let i = 0; i < 100 && personFieldsServed <= servedBefore; i++) await new Promise((resolve) => setTimeout(resolve, 100));
      await new Promise((resolve) => setTimeout(resolve, 300));
      await route.fulfill({ json: [] });
      formsServed++;
    });
    await page.route("**/membership/personfieldvalues/field/**", (route) => route.fulfill({ json: [] }));

    await login(page);
    await navigateToPeople(page);
    await page.getByTestId("people-view-table").click();
    await page.getByTestId("columns-button").click();
    const dialog = page.locator("#fieldsMenu");
    await dialog.getByRole("tab", { name: "Custom" }).click();
    const checkbox = dialog.getByRole("checkbox", { name: `Optional column ${STUB_FIELD_NAME}` });
    await expect.poll(() => formsServed, { timeout: 15000 }).toBeGreaterThanOrEqual(2);
    await expect(checkbox).toBeVisible({ timeout: 10000 });
    await checkbox.check();
    await dialog.getByRole("button", { name: "Close" }).click();

    await expect(page.locator("#peopleTable thead")).toContainText(STUB_FIELD_NAME, { timeout: 10000 });
  });
});

// ChurchAppsSupport#1481: a church edits its own Title list (Settings → Customizations, where the retired Custom
// Fields section's titles card moved), and the Title box on the person editor offers that list.
test.describe.serial("Custom Fields Titles list", () => {
  const TITLE = "Deacon";
  let browser: Browser;
  let page: Page;

  const removeTitle = async (title: string) => {
    const loaded = page.waitForResponse((r) => /\/membership\/settings$/.test(r.url()) && r.request().method() === "GET", { timeout: 15000 }).catch((): null => null);
    await page.goto("/settings#customizations");
    await loaded;
    const card = page.locator("#section-customizations").getByTestId("titles-card");
    if (!(await card.waitFor({ timeout: 10000 }).then(() => true).catch(() => false))) return;
    const chip = card.getByTestId(`title-chip-${title}`);
    if (!(await chip.isVisible().catch(() => false))) return;
    await chip.locator(".MuiChip-deleteIcon").click();
    const saved = page.waitForResponse((r) => r.url().includes("/membership/settings") && r.request().method() === "POST", { timeout: 10000 }).catch((): null => null);
    await card.getByTestId("save-titles-button").click();
    await saved;
  };

  test.beforeAll(async () => {
    browser = await chromium.launch();
    const ctx = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await ctx.newPage();
    await login(page);
    await removeTitle(TITLE);
  });

  test.afterAll(async () => {
    await removeTitle(TITLE).catch(() => { });
    await browser.close();
  });

  test("admin adds a title to the church's title list", async () => {
    await page.goto("/settings#customizations");
    const card = page.locator("#section-customizations").getByTestId("titles-card");
    await expect(card).toBeVisible({ timeout: 15000 });
    await expect(card.getByTestId("title-chip-Mr")).toBeVisible();

    await card.getByTestId("new-title-input").fill(TITLE);
    await card.getByTestId("add-title-button").click();
    await expect(card.getByTestId(`title-chip-${TITLE}`)).toBeVisible();
    await card.getByTestId("save-titles-button").click();
    await expect(card.getByTestId("titles-saved")).toBeVisible({ timeout: 10000 });

    await page.reload();
    await expect(page.getByTestId("titles-card").getByTestId(`title-chip-${TITLE}`)).toBeVisible({ timeout: 15000 });
  });

  test("the person editor's Title box offers the church's titles", async () => {
    await navigateToPeople(page);
    await openPersonRow(page, SEED_PEOPLE.DONALD);
    await page.getByTestId("edit-person-button").click();
    const title = page.locator("#prefix");
    await expect(title).toBeVisible({ timeout: 10000 });
    await title.fill("");
    await title.click();
    await expect(page.getByRole("option", { name: TITLE, exact: true })).toBeVisible({ timeout: 10000 });
  });
});
