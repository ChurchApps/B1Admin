import { test, expect, type Page } from "@playwright/test";
import { login } from "./helpers/auth";
import { navigateToDeveloper } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";
import { confirmDelete } from "./helpers/fixtures";

// ZACCHAEUS/ZEBEDEE are the names used for testing. If you see Zacchaeus or
// Zebedee entered anywhere, it is a result of these tests.
const WEBHOOK_NAME = "Zacchaeus Test Webhook";
const WEBHOOK_NAME_EDITED = "Zebedee Test Webhook";
const WEBHOOK_URL = "https://example.com/hooks/playwright";

// Webhooks lives as a sub-tab of the Developer section on the Settings landing.
const openWebhooksPage = async (page: Page) => {
  await navigateToDeveloper(page);
  await page.getByRole("tab", { name: "Webhooks", exact: true }).click();
  await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible({ timeout: 15000 });
};

test.describe.serial("Webhooks", () => {
  let page: Page;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
    await openWebhooksPage(page);
  });

  test.afterAll(async () => {
    await page?.context().close();
  });

  // Re-runs on a non-reset local DB can leave test webhooks behind; clear them
  // so the create assertion starts from a known state. In CI the DB is fresh.
  test("cleans up leftover test webhooks", async () => {
    for (let i = 0; i < 10; i++) {
      const row = page.locator("tr").filter({ hasText: /Zacchaeus Test Webhook|Zebedee Test Webhook/ }).first();
      if (await row.count() === 0) break;
      await row.getByRole("button", { name: "Delete" }).click();
      await confirmDelete(page);
      await expect(row).toHaveCount(0, { timeout: 10000 }).catch(() => { });
    }
  });

  test("creates a webhook and reveals the signing secret once", async () => {
    await page.getByRole("button", { name: "New Webhook" }).click();

    await page.getByLabel("Name", { exact: true }).fill(WEBHOOK_NAME);
    await page.getByLabel("Payload URL", { exact: true }).fill(WEBHOOK_URL);

    // Event catalog loads async — wait for the checkbox before toggling it.
    const personCreated = page.getByLabel("person.created");
    await expect(personCreated).toBeVisible({ timeout: 10000 });
    await personCreated.check();

    const savePost = page.waitForResponse(
      (r) => r.url().includes("/webhooks") && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
    await savePost;

    // Create returns the secret exactly once, shown in a dialog.
    const secretDialog = page.locator('div[role="dialog"]:has-text("Signing Secret")');
    await expect(secretDialog).toBeVisible({ timeout: 10000 });
    await secretDialog.getByRole("button", { name: "Close" }).click();
    await expect(secretDialog).toHaveCount(0, { timeout: 10000 });

    const row = page.locator("tr").filter({ hasText: WEBHOOK_NAME });
    await expect(row).toHaveCount(1, { timeout: 10000 });
  });

  test("rejects a webhook with no events selected", async () => {
    await page.getByRole("button", { name: "New Webhook" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Zacchaeus Invalid Webhook");
    await page.getByLabel("Payload URL", { exact: true }).fill(WEBHOOK_URL);
    await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
    // Client-side validation blocks the save and surfaces an error message.
    await expect(page.getByText("Select at least one event")).toBeVisible({ timeout: 5000 });
    await page.locator("button").getByText("Cancel").click();
  });

  test("edits a webhook", async () => {
    await page.locator("tr").filter({ hasText: WEBHOOK_NAME }).first().getByText(WEBHOOK_NAME).click();
    const nameField = page.getByLabel("Name", { exact: true });
    await expect(nameField).toHaveValue(WEBHOOK_NAME, { timeout: 10000 });
    await nameField.fill(WEBHOOK_NAME_EDITED);

    const savePost = page.waitForResponse(
      (r) => r.url().includes("/webhooks") && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
    await savePost;

    // Updates do not return a secret, so no dialog — we land back on the list.
    await expect(page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED })).toHaveCount(1, { timeout: 10000 });
  });

  test("sends a test event", async () => {
    await page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED }).first().getByText(WEBHOOK_NAME_EDITED).click();
    const testButton = page.getByRole("button", { name: "Send Test Event" });
    await expect(testButton).toBeVisible({ timeout: 10000 });

    // The test route builds a synthetic payload and delivers it synchronously.
    const testPost = page.waitForResponse(
      (r) => /\/webhooks\/[^/]+\/test$/.test(r.url()) && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await testButton.click();
    await testPost;

    // The delivery log refreshes and shows the synthetic delivery for the
    // webhook's first subscribed event (person.created).
    await expect(page.locator("tr").filter({ hasText: "person.created" }).first()).toBeVisible({ timeout: 10000 });

    // Return to the list so the next test starts from the webhook list view.
    await page.locator("button").getByText("Cancel").click();
    await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible({ timeout: 10000 });
  });

  test("delivers Slack-formatted payloads for a Slack connector", async () => {
    await page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED }).first().getByText(WEBHOOK_NAME_EDITED).click();

    // Switch the connector type to Slack — a single MUI Select on the editor.
    const connectorSelect = page.getByRole("combobox", { name: /Connector Type/ });
    await expect(connectorSelect).toBeVisible({ timeout: 10000 });
    await connectorSelect.click();
    await page.getByRole("option", { name: "Slack", exact: true }).click();

    const savePost = page.waitForResponse(
      (r) => r.url().includes("/webhooks") && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
    await savePost;

    // Reopen and confirm the connector type persisted.
    await page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED }).first().getByText(WEBHOOK_NAME_EDITED).click();
    await expect(page.getByRole("combobox", { name: /Connector Type/ })).toHaveText("Slack", { timeout: 10000 });

    // A test delivery for a Slack connector carries a Slack {text} message,
    // not the raw {event,...} envelope — the test route returns the delivery.
    const testPost = page.waitForResponse(
      (r) => /\/webhooks\/[^/]+\/test$/.test(r.url()) && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await page.getByRole("button", { name: "Send Test Event" }).click();
    const delivery = await (await testPost).json();
    expect(delivery.payload).toContain('"text"');
    expect(delivery.payload).not.toContain('"occurredAt"');

    await page.locator("button").getByText("Cancel").click();
    await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible({ timeout: 10000 });
  });

  test("shows Mailchimp credential fields instead of a URL", async () => {
    await page.getByRole("button", { name: "New Webhook" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Zacchaeus Mailchimp Webhook");

    const connectorSelect = page.getByRole("combobox", { name: /Connector Type/ });
    await connectorSelect.click();
    await page.getByRole("option", { name: "Mailchimp", exact: true }).click();

    await expect(page.getByLabel("Mailchimp API Key", { exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.getByLabel("Audience ID", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Payload URL", { exact: true })).toHaveCount(0);

    // Catalog collapses to sync-capable events, pre-selected; unmapped ones disappear.
    await expect(page.getByLabel("person.created")).toBeChecked({ timeout: 10000 });
    await expect(page.getByLabel("donation.created")).toHaveCount(0);

    await page.locator("button").getByText("Cancel").click();
    await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible({ timeout: 10000 });
  });

  test("surfaces Mailchimp credential validation from the API", async () => {
    await page.getByRole("button", { name: "New Webhook" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Zacchaeus Mailchimp Webhook");

    const connectorSelect = page.getByRole("combobox", { name: /Connector Type/ });
    await connectorSelect.click();
    await page.getByRole("option", { name: "Mailchimp", exact: true }).click();

    const apiKeyField = page.getByLabel("Mailchimp API Key", { exact: true });
    await expect(apiKeyField).toBeVisible({ timeout: 10000 });

    // Malformed key (no -dcN suffix) is rejected server-side before touching Mailchimp.
    await apiKeyField.fill("bogus-key");
    await page.getByLabel("Audience ID", { exact: true }).fill("abc123");
    const savePost = page.waitForResponse(
      (r) => r.url().includes("/webhooks") && r.request().method() === "POST",
      { timeout: 15000 }
    );
    await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
    expect((await savePost).status()).toBe(400);
    await expect(page.getByText(/data center suffix/)).toBeVisible({ timeout: 10000 });
    await expect(page.locator("#section-developer").getByRole("button", { name: "Save", exact: true })).toBeEnabled();

    // No webhook row was created.
    await page.locator("button").getByText("Cancel").click();
    await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible({ timeout: 10000 });
    await expect(page.locator("tr").filter({ hasText: "Zacchaeus Mailchimp Webhook" })).toHaveCount(0);
  });

  test("deletes a webhook", async () => {
    const row = page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED }).first();
    await row.getByRole("button", { name: "Delete" }).click();
    await confirmDelete(page);
    await expect(page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED })).toHaveCount(0, { timeout: 10000 });
  });
});

test.describe("Webhooks route", () => {
  test.use({ storageState: STORAGE_STATE_PATH });

  test("/settings/webhooks opens the Developer section on the Webhooks tab", async ({ page }) => {
    await page.goto("/settings/webhooks");
    await expect(page).toHaveURL(/\/settings#webhooks$/);
    await expect(page.getByRole("tab", { name: "Webhooks", exact: true })).toHaveAttribute("aria-selected", "true", { timeout: 15000 });
    await expect(page.getByRole("button", { name: "New Webhook" })).toBeVisible();
  });
});

test("reopening a webhook right after saving shows what was saved", async ({ browser }) => {
  const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
  const page = await context.newPage();
  await login(page);
  let saved = { id: "WHKTEST0001", name: WEBHOOK_NAME, url: WEBHOOK_URL, events: ["person.created"], active: true, connectorType: "standard" };
  let wasSaved = false;
  await page.route(/\/webhooks\/WHKTEST0001\/deliveries$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/webhooks$/, async (route) => {
    if (route.request().method() === "POST") {
      saved = { ...saved, ...route.request().postDataJSON() };
      wasSaved = true;
      return route.fulfill({ json: saved });
    }
    const list = [saved];
    // Slow enough that the list would come back from its cached copy first.
    if (wasSaved) await new Promise((resolve) => setTimeout(resolve, 1500));
    return route.fulfill({ json: list });
  });

  await openWebhooksPage(page);
  const row = page.locator("tr").filter({ hasText: WEBHOOK_NAME });
  await row.getByText(WEBHOOK_NAME).click();
  const connector = page.getByRole("combobox", { name: /Connector Type/ });
  await connector.click();
  await page.getByRole("option", { name: "Slack", exact: true }).click();
  await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();

  await row.getByText(WEBHOOK_NAME).click();
  await expect(connector).toHaveText("Slack");
  await context.close();
});

test("saving a new webhook can't be repeated while the list reloads", async ({ browser }) => {
  const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
  const page = await context.newPage();
  await login(page);
  const created: Record<string, unknown>[] = [];
  await page.route(/\/webhooks$/, async (route) => {
    if (route.request().method() === "POST") {
      const webhook = { ...route.request().postDataJSON(), id: "WHKTEST000" + (created.length + 1) };
      created.push(webhook);
      return route.fulfill({ json: { ...webhook, secret: "whsec_test" } });
    }
    const list = [...created];
    if (created.length > 0) await new Promise((resolve) => setTimeout(resolve, 1500));
    return route.fulfill({ json: list });
  });

  await openWebhooksPage(page);
  await page.getByRole("button", { name: "New Webhook" }).click();
  await page.getByLabel("Name", { exact: true }).fill(WEBHOOK_NAME);
  await page.getByLabel("Payload URL", { exact: true }).fill(WEBHOOK_URL);
  await page.getByLabel("person.created").check();
  const save = page.locator("#section-developer").getByRole("button", { name: "Save", exact: true });
  await save.click();
  const secretDialog = page.locator('div[role="dialog"]:has-text("Signing Secret")');
  await secretDialog.getByRole("button", { name: "Close" }).click();

  // The dialog hides the form from the accessibility tree until it has faded out.
  await expect(save).toBeVisible();
  await expect(save).toBeDisabled({ timeout: 500 });
  await expect(page.locator("tr").filter({ hasText: WEBHOOK_NAME })).toHaveCount(1);
  expect(created).toHaveLength(1);
  await context.close();
});

test("a reload that finishes late leaves another open webhook alone", async ({ browser }) => {
  const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
  const page = await context.newPage();
  await login(page);
  const shared = { url: WEBHOOK_URL, events: ["person.created"], active: true, connectorType: "standard" };
  const list = [{ ...shared, id: "WHKTEST0001", name: WEBHOOK_NAME }, { ...shared, id: "WHKTEST0002", name: WEBHOOK_NAME_EDITED }];
  let wasSaved = false;
  let releaseReload = () => { };
  const reloadHeld = new Promise<void>((resolve) => { releaseReload = resolve; });
  await page.route(/\/webhooks\/WHKTEST000\d\/deliveries$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/webhooks$/, async (route) => {
    if (route.request().method() === "POST") {
      wasSaved = true;
      return route.fulfill({ json: route.request().postDataJSON() });
    }
    if (wasSaved) await reloadHeld;
    return route.fulfill({ json: list });
  });

  await openWebhooksPage(page);
  await page.locator("tr").filter({ hasText: WEBHOOK_NAME }).getByText(WEBHOOK_NAME).click();
  const reload = page.waitForRequest((r) => /\/webhooks$/.test(r.url()) && r.method() === "GET");
  await page.locator("#section-developer").getByRole("button", { name: "Save", exact: true }).click();
  await reload;
  await page.locator("button").getByText("Cancel").click();
  await page.locator("tr").filter({ hasText: WEBHOOK_NAME_EDITED }).getByText(WEBHOOK_NAME_EDITED).click();
  const nameField = page.getByLabel("Name", { exact: true });
  await nameField.fill("Zebedee Unsaved Webhook");

  const reloaded = page.waitForResponse((r) => /\/webhooks$/.test(r.url()) && r.request().method() === "GET");
  releaseReload();
  await (await reloaded).finished();
  // Closing the editor would follow the response within a render; give it time to go wrong.
  await page.waitForTimeout(500);
  await expect(nameField).toHaveValue("Zebedee Unsaved Webhook");
  await context.close();
});
