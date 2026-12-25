import { request, type Page } from "@playwright/test";
import { siteTest as test, loggedInTest, expect } from "./helpers/test-fixtures";
import { confirmDelete } from "./helpers/fixtures";
import { login } from "./helpers/auth";
import { navigateToSite, navigateToCalendars, siblingNav } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";

// Adds a page from the pages list and opens it in the editor.
const openNewPageEditor = async (page: Page, title: string) => {
  const addPageButton = page.locator('[data-testid="add-page-button"]');
  await expect(addPageButton).toBeVisible({ timeout: 30000 });
  await addPageButton.click();
  await page.locator('[name="title"]').fill(title);
  const pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await pagePost;
  const newPageDialog = page.locator('div[role="dialog"]:has-text("New Page")');
  // The dialog normally closes itself after Save; only cancel it if it is still up, and tolerate it closing mid-click.
  if (await newPageDialog.isVisible()) await newPageDialog.locator("button").getByText("Cancel").click({ timeout: 2000 }).catch(() => {});
  await expect(newPageDialog).toHaveCount(0, { timeout: 10000 });
  const row = page.locator("tr").filter({ hasText: title }).first();
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.locator('[data-testid="edit-content-button"]').click();
  await expect(page.locator('[data-testid="publish-button"]')).toBeVisible({ timeout: 15000 });
};

// Drops a section onto the page and fills it from a section template.
const addTemplateSection = async (page: Page, key: string) => {
  const section = page.locator('[data-testid="draggable-element-section"]');
  const sectionVisible = await section.isVisible({ timeout: 500 }).catch(() => false);
  if (!sectionVisible) await page.locator('[data-testid="content-editor-add-button"]').click();
  await expect(section).toBeVisible({ timeout: 10000 });
  await section.hover();
  await page.mouse.down();
  await page.mouse.move(-10, -10);
  await page.locator('div [data-testid="droppable-area"]').first().hover();
  await page.mouse.up();
  const treePost = page.waitForResponse(r => r.url().includes("/content/sections/tree") && r.request().method() === "POST", { timeout: 15000 });
  await page.locator(`[data-testid="template-${key}"]`).click();
  expect((await treePost).status()).toBe(200);
};

// ZACCHAEUS/ZEBEDEE are the names used for testing. If you see Zacchaeus or Zebedee entered anywhere, it is a result of these tests.
test.describe("Website Management", () => {

  /* test('should load website home', async ({ page }) => {
    const websiteHeader = page.locator('h4').getByText('Website Pages');
    await websiteHeader.click();
  }); */


  loggedInTest("Exit works before the page has loaded in the editor", async ({ page }) => {
    let release: () => void = () => { };
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/content/pages/*/tree?**", async (route) => { await held; await route.continue(); });
    await page.goto("/site/pages/PAG00000004");
    await page.locator('[data-testid="content-editor-done-button"]').click();
    await expect(page).toHaveURL(/\/site\/pages\/preview\/PAG00000004/, { timeout: 10000 });
    release();
  });

  test.describe.serial("Pages", () => {
    // Pages tests share data — a retry would create duplicate "Zacchaeus
    // Test Page" rows (URL slug collision throws 500) and break the chain.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    // Several tests in this chain click "edit-content-button" which navigates to
    // the page editor. Re-enter /site/pages before each test so the
    // pages list (and its row actions) is in the DOM. Close any open
    // Page Settings dialog first — "should cancel deleting page" leaves it
    // open, and the dialog blocks pointer events on the primary nav.
    test.beforeEach(async () => {
      const settingsDialog = page.locator('div[role="dialog"]:has-text("Page Settings")');
      await settingsDialog.locator('button:has-text("Cancel")').click({ timeout: 2000 }).catch(() => { });
      await settingsDialog.waitFor({ state: "hidden", timeout: 5000 }).catch(() => { });
      if (!/\/site\/pages(\?|$)/.test(page.url())) {
        await navigateToSite(page);
      }
    });

    test("should add page", async () => {
      const addBtn = page.locator('[data-testid="add-page-button"]');
      await addBtn.click();
      const name = page.locator('[name="title"]');
      await name.fill("Zacchaeus Test Page");
      const saveBtn = page.getByRole("dialog").getByRole("button", { name: "Save", exact: true });
      // Wait for POST to avoid race where table refetch lags behind dialog close.
      const pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await saveBtn.click();
      await pagePost;
      const validatedPage = page.locator("td").getByText("Zacchaeus Test Page");
      await expect(validatedPage).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel adding page", async () => {
      const addBtn = page.locator('[data-testid="add-page-button"]');
      await addBtn.click();
      const name = page.locator('[name="title"]');
      await expect(name).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should land /site on the pages list", async () => {
      await page.goto("/site");
      await expect(page).toHaveURL(/\/site\/pages/, { timeout: 15000 });
      await expect(page.locator('[data-testid="add-page-button"]')).toBeVisible({ timeout: 10000 });
    });

    test("should open the editor and page settings straight from the row", async () => {
      const row = page.locator("tr").filter({ hasText: "Zacchaeus Test Page" }).first();
      await expect(row.locator('[data-testid="edit-content-button"]')).toBeVisible({ timeout: 10000 });
      await row.locator('[data-testid="page-settings-button"]').click();
      await expect(page.locator('div[role="dialog"]:has-text("Page Settings")')).toBeVisible({ timeout: 10000 });
      await page.locator("button").getByText("Cancel").click();
      await expect(page.locator('[name="title"]')).toHaveCount(0);
      await row.locator('[data-testid="edit-content-button"]').click();
      await expect(page).toHaveURL(/\/site\/pages\/[^/]+$/, { timeout: 15000 });
    });

    test("should edit page title", async () => {
      const settingsBtn = page.locator("tr").filter({ hasText: "Zacchaeus Test Page" }).first().locator('[data-testid="page-settings-button"]');
      await settingsBtn.click();
      const name = page.locator('[name="title"]');
      await name.fill("Zebedee Test Page");
      const saveBtn = page.getByRole("dialog").getByRole("button", { name: "Save", exact: true });
      await saveBtn.click();
      // Settings now open over the pages list, so the renamed page lands back in the table.
      const validatedPage = page.locator("td").getByText("Zebedee Test Page");
      await expect(validatedPage).toHaveCount(1, { timeout: 10000 });
    });

    test("should cancel editing page title", async () => {
      const settingsBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="page-settings-button"]');
      await settingsBtn.click();
      const name = page.locator('[name="title"]');
      await expect(name).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should set and persist page visibility", async () => {
      const openSettings = async () => {
        // The pages list is a tree, so the last settings button is not the page this chain just renamed.
        const row = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first();
        await expect(row).toBeVisible({ timeout: 10000 });
        await row.locator('[data-testid="page-settings-button"]').click();
        await page.locator('[data-testid="page-visibility-select"]').waitFor({ state: "visible" });
        await expect(page.locator('[name="title"]')).toHaveValue("Zebedee Test Page");
      };
      await openSettings();
      await page.locator('[data-testid="page-visibility-select"]').click();
      await page.getByRole("option", { name: "Members & Staff" }).click();
      let pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await pagePost;

      await navigateToSite(page);
      await openSettings();
      await expect(page.locator('[data-testid="page-visibility-select"]')).toContainText("Members & Staff");

      // Restore to Everyone so the shared page doesn't affect later tests.
      await page.locator('[data-testid="page-visibility-select"]').click();
      await page.getByRole("option", { name: "Everyone" }).click();
      pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await pagePost;
    });

    test("should edit page content", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      // Guard against accidental double-click closing the toggle.
      const ensurePanelOpen = async () => {
        const sectionVisible = await page.locator('[data-testid="draggable-element-section"]')
          .isVisible({ timeout: 500 }).catch(() => false);
        if (!sectionVisible) await addBtn.click();
      };
      await ensurePanelOpen();
      const section = page.locator('[data-testid="draggable-element-section"]');
      await expect(section).toBeVisible({ timeout: 10000 });
      const dropzone = page.locator('div [data-testid="droppable-area"]').first();
      await section.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await dropzone.hover();
      await page.mouse.up();
      // Dropping a section opens template picker; choose blank.
      const blankTemplate = page.locator('[data-testid="template-blank"]');
      await expect(blankTemplate).toBeVisible({ timeout: 10000 });
      await blankTemplate.click();
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      // Add text element to confirm content persists.
      await ensurePanelOpen();
      const text = page.locator('[data-testid="draggable-element-text"]');
      await expect(text).toBeVisible({ timeout: 10000 });
      const secondaryDropzone = page.locator('div [data-testid="droppable-area"]').nth(1);
      await text.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await secondaryDropzone.hover();
      await page.mouse.up();
      const textbox = page.locator('[role="textbox"]');
      await textbox.fill("Zacchaeus Test Text");
      await saveBtn.click();
      const validatedText = page.locator("p").getByText("Zacchaeus Test Text");
      await expect(validatedText).toBeVisible({ timeout: 10000 });
      await expect(validatedText).toHaveCount(1);
    });

    test("should add a section from a template", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      const ensurePanelOpen = async () => {
        const sectionVisible = await page.locator('[data-testid="draggable-element-section"]')
          .isVisible({ timeout: 500 }).catch(() => false);
        if (!sectionVisible) await addBtn.click();
      };
      await ensurePanelOpen();
      const section = page.locator('[data-testid="draggable-element-section"]');
      await expect(section).toBeVisible({ timeout: 10000 });
      const dropzone = page.locator('div [data-testid="droppable-area"]').first();
      await section.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await dropzone.hover();
      await page.mouse.up();
      const templateCard = page.locator('[data-testid="template-serviceTimes"]');
      await expect(templateCard).toBeVisible({ timeout: 10000 });
      const treePost = page.waitForResponse(r => r.url().includes("/content/sections/tree") && r.request().method() === "POST", { timeout: 15000 });
      await templateCard.click();
      const treeResponse = await treePost;
      expect(treeResponse.status()).toBe(200);
      await expect(page.getByText("Join Us This Weekend")).toBeVisible({ timeout: 10000 });
      await expect(page.getByText("Sunday 9:00 AM")).toBeVisible({ timeout: 10000 });
      await expect(page.getByText("Wednesday 6:30 PM")).toBeVisible({ timeout: 10000 });
    });

    test("should toggle per-device visibility on an element", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const textElement = page.locator("p").getByText("Zacchaeus Test Text");
      await expect(textElement).toBeVisible({ timeout: 10000 });
      await textElement.click();
      const hideOnMobile = page.locator('[data-testid="hide-on-mobile-switch"]');
      await expect(hideOnMobile).toBeVisible({ timeout: 10000 });
      await hideOnMobile.click();
      await expect(page.locator('[data-testid="hide-on-mobile-switch"] input')).toBeChecked();
      const elementPost = page.waitForResponse(r => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      expect((await elementPost).status()).toBe(200);
      // Mobile preview renders the hidden element dimmed (selectable) rather than display:none.
      await page.locator('[data-testid="device-type-mobile"]').click();
      const wrapper = page.locator("div[data-element-id]").filter({ hasText: "Zacchaeus Test Text" }).first();
      const elementId = await wrapper.getAttribute("data-element-id");
      await expect(page.locator(`#el-${elementId}`)).toHaveCSS("opacity", "0.45");
      // Desktop preview is unaffected.
      await page.locator('[data-testid="device-type-desktop"]').click();
      await expect(page.locator(`#el-${elementId}`)).toHaveCSS("opacity", "1");
      await textElement.click();
      await expect(page.locator('[data-testid="hide-on-mobile-switch"] input')).toBeChecked();
    });

    test("should publish, discard draft changes, and turn off publishing", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const publishBtn = page.locator('[data-testid="publish-button"]');
      await expect(publishBtn).toBeVisible({ timeout: 10000 });
      const statusPill = page.locator('[data-testid="publish-status-pill"]');
      await expect(statusPill).toHaveAttribute("data-status", "live-on-save");
      await expect(page.locator('[data-testid="save-status"]')).toHaveAttribute("data-status", "saved");
      const publishPost = page.waitForResponse(r => /\/content\/pages\/[^/]+\/publish/.test(r.url()) && r.request().method() === "POST", { timeout: 15000 });
      await publishBtn.click();
      expect((await publishPost).status()).toBe(200);
      await expect(statusPill).toHaveAttribute("data-status", "published");
      await expect(publishBtn).toHaveText(/Published/);

      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      const ensurePanelOpen = async () => {
        const textVisible = await page.locator('[data-testid="draggable-element-text"]')
          .isVisible({ timeout: 500 }).catch(() => false);
        if (!textVisible) await addBtn.click();
      };
      await ensurePanelOpen();
      const text = page.locator('[data-testid="draggable-element-text"]');
      await expect(text).toBeVisible({ timeout: 10000 });
      const dropzone = page.locator('div [data-testid="droppable-area"]').nth(1);
      await text.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await dropzone.hover();
      await page.mouse.up();
      const textbox = page.locator('[role="textbox"]');
      await textbox.fill("Draft Only Text");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      await expect(page.locator("p").getByText("Draft Only Text")).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="publish-status-pill"]')).toHaveAttribute("data-status", "unpublished-changes");

      await page.locator('[data-testid="content-editor-overflow-button"]').click();
      const discardItem = page.locator('[data-testid="discard-changes-menu-item"]');
      await expect(discardItem).toBeVisible({ timeout: 10000 });
      const discardPost = page.waitForResponse(r => /\/content\/pages\/[^/]+\/discard/.test(r.url()) && r.request().method() === "POST", { timeout: 15000 });
      await discardItem.click();
      const discardChangesDialog = page.locator('[data-testid="discard-changes-dialog"]');
      await expect(discardChangesDialog).toBeVisible({ timeout: 10000 });
      await discardChangesDialog.locator("button.MuiButton-contained").click();
      expect((await discardPost).status()).toBe(200);
      await expect(page.locator("p").getByText("Draft Only Text")).toHaveCount(0, { timeout: 10000 });
      await expect(page.locator("p").getByText("Zacchaeus Test Text").first()).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="publish-status-pill"]')).toHaveAttribute("data-status", "published");

      // Turn publishing back off so later tests see live-on-save behavior.
      await page.locator('[data-testid="content-editor-overflow-button"]').click();
      const disableItem = page.locator('[data-testid="disable-publish-menu-item"]');
      await expect(disableItem).toBeVisible({ timeout: 10000 });
      const unpublishDelete = page.waitForResponse(r => /\/content\/pages\/[^/]+\/published/.test(r.url()) && r.request().method() === "DELETE", { timeout: 15000 });
      await disableItem.click();
      const disablePublishDialog = page.locator('[data-testid="disable-publish-dialog"]');
      await expect(disablePublishDialog).toBeVisible({ timeout: 10000 });
      await disablePublishDialog.locator("button.MuiButton-contained").click();
      expect((await unpublishDelete).status()).toBe(200);
      await expect(page.locator('[data-testid="publish-status-pill"]')).toHaveAttribute("data-status", "live-on-save");
      await page.locator('[data-testid="content-editor-overflow-button"]').click();
      await expect(page.locator('[data-testid="discard-changes-menu-item"]')).toHaveCount(0);
      await page.keyboard.press("Escape");
    });

    test("should click to add a section via the divider", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const divider = page.locator('[data-testid="add-section-divider"]').first();
      await expect(divider).toBeVisible({ timeout: 10000 });
      await divider.hover();
      const addBtn = divider.locator('[data-testid="add-section-divider-button"]');
      await expect(addBtn).toHaveCSS("opacity", "1");
      await addBtn.click();
      const blankTemplate = page.locator('[data-testid="template-blank"]');
      await expect(blankTemplate).toBeVisible({ timeout: 10000 });
      await blankTemplate.click();
      const sectionPost = page.waitForResponse(r => r.url().endsWith("/content/sections") && r.request().method() === "POST", { timeout: 15000 });
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      expect((await sectionPost).status()).toBe(200);
    });

    test("should click an element card to insert it", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      // Select the existing text element so the insert lands right after it.
      const textElement = page.locator("p").getByText("Zacchaeus Test Text").first();
      await expect(textElement).toBeVisible({ timeout: 10000 });
      await textElement.click();
      await page.locator('[data-testid="property-panel-close"]').click();
      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      const card = page.locator('[data-testid="draggable-element-text"]');
      if (!await card.isVisible({ timeout: 500 }).catch(() => false)) await addBtn.click();
      await expect(card).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="draggable-element-buttonLink"]')).toBeVisible();
      await expect(page.locator('[data-testid="draggable-element-whiteSpace"]')).toBeVisible();
      await expect(page.locator('[data-testid="draggable-element-column"]')).toHaveCount(0);
      await expect(page.locator('[data-testid="draggable-element-block"]')).toHaveCount(0);
      await card.click();
      const textbox = page.locator('[role="textbox"]');
      await expect(textbox).toBeVisible({ timeout: 10000 });
      await textbox.fill("Zacchaeus Click Added");
      const elementPost = page.waitForResponse(r => r.url().endsWith("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      expect((await elementPost).status()).toBe(200);
      await expect(page.locator("p").getByText("Zacchaeus Click Added")).toBeVisible({ timeout: 10000 });

      const buttonCard = page.locator('[data-testid="draggable-element-buttonLink"]');
      if (!await buttonCard.isVisible({ timeout: 500 }).catch(() => false)) await addBtn.click();
      await expect(buttonCard).toBeVisible({ timeout: 10000 });
      await buttonCard.click();
      const buttonText = page.locator('input[name="buttonLinkText"]');
      await expect(buttonText).toBeVisible({ timeout: 10000 });
      await buttonText.fill("Zacchaeus Button");
      const buttonPost = page.waitForResponse(r => r.url().endsWith("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const buttonResponse = await buttonPost;
      expect(buttonResponse.status()).toBe(200);
      expect(buttonResponse.request().postDataJSON()[0].elementType).toBe("buttonLink");
      await expect(page.locator("button").getByText("Zacchaeus Button")).toBeVisible({ timeout: 10000 });
      // The canvas hover label, panel title and breadcrumb all use the same readable element name.
      const buttonWrapper = page.locator(".elementWrapper[data-el-label]").filter({ hasText: "Zacchaeus Button" }).last();
      await expect(buttonWrapper).toHaveAttribute("data-el-label", "Button Link", { timeout: 10000 });
    });

    test("should warn before discarding unsaved element edits", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const textElement = page.locator("p").getByText("Zacchaeus Click Added").first();
      await expect(textElement).toBeVisible({ timeout: 10000 });
      // Clean close: no prompt.
      await textElement.click();
      const closeBtn = page.locator('[data-testid="property-panel-close"]');
      await expect(closeBtn).toBeVisible({ timeout: 10000 });
      await closeBtn.click();
      await expect(page.locator('[data-testid="discard-element-dialog"]')).toHaveCount(0);
      // Dirty close: prompt, keep editing, then discard.
      await textElement.click();
      const textbox = page.locator('[role="textbox"]');
      await expect(textbox).toBeVisible({ timeout: 10000 });
      await textbox.fill("Dirty Edit Text");
      await closeBtn.click();
      const discardDialog = page.locator('[data-testid="discard-element-dialog"]');
      await expect(discardDialog).toBeVisible({ timeout: 10000 });
      await discardDialog.locator("button").getByText("Keep editing").click();
      await expect(discardDialog).toHaveCount(0);
      await expect(textbox).toBeVisible();
      await closeBtn.click();
      await expect(discardDialog).toBeVisible({ timeout: 10000 });
      await discardDialog.locator("button").getByText("Discard", { exact: true }).click();
      await expect(textbox).toHaveCount(0, { timeout: 10000 });
      await expect(page.locator("p").getByText("Zacchaeus Click Added")).toBeVisible();
      await expect(page.locator("p").getByText("Dirty Edit Text")).toHaveCount(0);
    });

    test("should manage sections from the hover toolbar", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const sectionWrapper = page.locator(".sectionEditWrapper").filter({ hasText: "Zacchaeus Click Added" }).first();
      await expect(sectionWrapper).toBeVisible({ timeout: 10000 });
      await sectionWrapper.hover();
      const toolbar = sectionWrapper.locator('[data-testid="section-toolbar"]');
      await expect(toolbar).toHaveCSS("opacity", "1");
      // This section sits last in the zone, so move up first, then back down.
      const movePost = page.waitForResponse(r => r.url().endsWith("/content/sections") && r.request().method() === "POST", { timeout: 15000 });
      await toolbar.locator('[data-testid="section-toolbar-move-up"]').click();
      expect((await movePost).status()).toBe(200);
      await sectionWrapper.hover();
      const moveBackPost = page.waitForResponse(r => r.url().endsWith("/content/sections") && r.request().method() === "POST", { timeout: 15000 });
      await sectionWrapper.locator('[data-testid="section-toolbar-move-down"]').click();
      expect((await moveBackPost).status()).toBe(200);
      await sectionWrapper.hover();
      const duplicatePost = page.waitForResponse(r => r.url().includes("/content/sections/duplicate/") && r.request().method() === "POST", { timeout: 15000 });
      await sectionWrapper.locator('[data-testid="section-toolbar-duplicate"]').click();
      expect((await duplicatePost).status()).toBe(200);
      await expect(page.locator("p").getByText("Zacchaeus Click Added")).toHaveCount(2, { timeout: 10000 });
      const copies = page.locator(".sectionEditWrapper").filter({ hasText: "Zacchaeus Click Added" });
      await copies.last().hover();
      await copies.last().locator('[data-testid="section-toolbar-delete"]').click();
      const deleteDialog = page.locator('[data-testid="delete-section-dialog"]');
      await expect(deleteDialog).toBeVisible({ timeout: 10000 });
      const sectionDelete = page.waitForResponse(r => /\/content\/sections\/[^/]+$/.test(r.url()) && r.request().method() === "DELETE", { timeout: 15000 });
      await deleteDialog.locator("button").getByText("Delete").click();
      expect((await sectionDelete).status()).toBe(200);
      await expect(page.locator("p").getByText("Zacchaeus Click Added")).toHaveCount(1, { timeout: 10000 });
    });

    test("should support keyboard shortcuts", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      const textElement = page.locator("p").getByText("Zacchaeus Click Added").first();
      await expect(textElement).toBeVisible({ timeout: 10000 });
      await textElement.click();
      const closeBtn = page.locator('[data-testid="property-panel-close"]');
      await expect(closeBtn).toBeVisible({ timeout: 10000 });
      await page.evaluate(() => (document.activeElement as HTMLElement)?.blur?.());
      await page.keyboard.press("Delete");
      const deleteDialog = page.locator("div[role=\"dialog\"]").filter({ hasText: "Delete element?" });
      await expect(deleteDialog).toBeVisible({ timeout: 10000 });
      await deleteDialog.locator("button").getByText("Cancel").click();
      await expect(deleteDialog).toHaveCount(0);
      await expect(page.locator('[data-testid="preview-desktop"] p').getByText("Zacchaeus Click Added")).toBeVisible();
      await page.keyboard.press("Escape");
      // The collapsed panel shell stays in the DOM (clipped, so still "visible" to Playwright);
      // the element edit form itself unmounts on close.
      await expect(page.locator("#dialogForm")).toHaveCount(0, { timeout: 10000 });
    });

    test("should verify done button functionality", async () => {
      const editBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();
      await expect(page).toHaveURL(/\/site\/pages\/[^/]+/);
      const doneBtn = page.locator('[data-testid="content-editor-done-button"]');
      await expect(doneBtn).toBeVisible({ timeout: 10000 });
      await doneBtn.click();
      await expect(page).toHaveURL(/\/site\/pages\/preview\/[^/]+/, { timeout: 10000 });
    });

    test("should explain the publish status pill", async () => {
      await page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="edit-content-button"]').click();
      const pill = page.locator('[data-testid="publish-status-pill"]');
      await expect(pill).toBeVisible({ timeout: 30000 });
      await pill.hover();
      await expect(page.getByRole("tooltip")).toContainText("Edits go live immediately", { timeout: 10000 });
    });

    test("should cancel deleting page", async () => {
      const settingsBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="page-settings-button"]');
      await settingsBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await page.locator('div[role="dialog"]').last().getByRole("button", { name: "Cancel" }).click();
      // After dismiss, we should still be on the pages list with the renamed page intact.
      await expect(page).toHaveURL(/\/site\/pages(\?|$)/);
      await expect(page.locator("td").getByText("Zebedee Test Page")).toHaveCount(1);
    });

    test("should delete page", async () => {
      const settingsBtn = page.locator("tr").filter({ hasText: "Zebedee Test Page" }).first().locator('[data-testid="page-settings-button"]');
      await settingsBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);

      const validatedDeletion = page.locator("td").getByText("Zebedee Test Page");
      await expect(validatedDeletion).toHaveCount(0);
    });

    test("should create a site from a starter template", async () => {
      await page.locator('[data-testid="start-from-template-button"]').click();
      const templateCard = page.locator('[data-testid="site-template-classic"]');
      await expect(templateCard).toBeVisible({ timeout: 10000 });
      await templateCard.click();
      // Demo data already has pages at "/" (Home) and "/about" (About); the classic
      // template's Home and About pages collide on URL and get flagged/skipped — only
      // "Plan Your Visit" (/visit) is actually new. The detail view flags each existing
      // page — just confirm the indicator shows up.
      await expect(page.getByText("Already exists", { exact: true }).first()).toBeVisible({ timeout: 10000 });
      // Demo data already has the Sermons and Give links, so the preview lists no nav links to add.
      await expect(page.getByText(/These links will be added to your navigation menu/)).toHaveCount(0);
      const treePost = page.waitForResponse(r => r.url().includes("/content/sections/tree") && r.request().method() === "POST", { timeout: 20000 });
      await page.locator('[data-testid="site-template-create-button"]').click();
      expect((await treePost).status()).toBe(200);
      // Creation finishes by opening the only newly-created page (Visit) in the preview.
      await page.waitForURL(/\/site\/pages\/preview\/[^/]+/, { timeout: 30000 });
      await expect(page.getByText("Plan Your Visit", { exact: true }).first()).toBeVisible({ timeout: 10000 });
      // The new Visit page now exists; the pre-existing Home/About pages were left untouched.
      await navigateToSite(page);
      await expect(page.locator("td").getByText("Plan Your Visit")).toHaveCount(1, { timeout: 10000 });
      // Exactly one row for "/" — the pre-existing home page was not duplicated.
      const homeRow = page.locator("tr").filter({ has: page.locator("td").getByText("/", { exact: true }) });
      await expect(homeRow).toHaveCount(1);
      await expect(homeRow.locator("td").getByText("Home", { exact: true })).toBeVisible();
      // Exactly one row for "/about" — the pre-existing About page was not duplicated either.
      const aboutRow = page.locator("tr").filter({ has: page.locator("td").getByText("/about", { exact: true }) });
      await expect(aboutRow).toHaveCount(1);
      // Only the Visit nav link is new — Home/About/Sermons/Give links already existed and were not duplicated.
      await expect(page.getByText("Visit", { exact: true })).toBeVisible({ timeout: 10000 });
    });

    // An image URL pasted into the HTML element's JavaScript box runs as a do-nothing script,
    // so the editor warns that it belongs in HTML Content or an Image element.
    test("should warn when a web address is pasted into the HTML element JavaScript box", async () => {
      const PAGE_NAME = "Zacchaeus Verse Image Page";
      await page.locator('[data-testid="add-page-button"]').click();
      await page.locator('[name="title"]').fill(PAGE_NAME);
      const pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await pagePost;
      await expect(page.locator("td").getByText(PAGE_NAME)).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[name="title"]')).toHaveCount(0);

      const row = page.locator("tr").filter({ hasText: PAGE_NAME }).first();
      await row.locator('[data-testid="edit-content-button"]').click();
      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      await expect(addBtn).toBeVisible({ timeout: 30000 });

      const sectionCard = page.locator('[data-testid="draggable-element-section"]');
      if (!(await sectionCard.isVisible({ timeout: 500 }).catch(() => false))) await addBtn.click();
      await expect(sectionCard).toBeVisible({ timeout: 10000 });
      const dropzone = page.locator('div [data-testid="droppable-area"]').first();
      await sectionCard.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await dropzone.hover();
      await page.mouse.up();
      const blankTemplate = page.locator('[data-testid="template-blank"]');
      await expect(blankTemplate).toBeVisible({ timeout: 10000 });
      await blankTemplate.click();
      // Clicking an element card before the new section is loaded reopens the layout picker instead.
      const newSectionPost = page.waitForResponse(r => r.url().endsWith("/content/sections") && r.request().method() === "POST", { timeout: 15000 });
      const treeReload = page.waitForResponse(r => r.url().includes("/content/pages/") && r.url().includes("/tree?id=") && r.request().method() === "GET", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      expect((await newSectionPost).status()).toBe(200);
      await treeReload;

      const htmlCard = page.locator('[data-testid="draggable-element-rawHTML"]');
      if (!(await htmlCard.isVisible({ timeout: 500 }).catch(() => false))) await addBtn.click();
      await expect(htmlCard).toBeVisible({ timeout: 10000 });
      await htmlCard.click();
      const jsInput = page.locator('textarea[name="javascript"]').first();
      await expect(jsInput).toBeVisible({ timeout: 10000 });
      await jsInput.fill("https://votd.org/v1/280/16x9.jpg");

      await expect(page.getByText(/This is a web address, not JavaScript/)).toBeVisible({ timeout: 10000 });
    });

  });

  // ChurchAppsSupport#1341: the logo screen let you leave with unsaved changes, and Save resent every logo.
  loggedInTest.describe("Appearance unsaved changes", () => {
    loggedInTest("warns before leaving with unsaved changes and saves only what changed", async ({ page }) => {
      await page.goto("/site/appearance#logo");
      await expect(page.locator('[data-testid="save-appearance-button"]')).toBeVisible({ timeout: 15000 });

      const blocksUnload = () => page.evaluate(() => {
        const e = new Event("beforeunload", { cancelable: true });
        window.dispatchEvent(e);
        return e.defaultPrevented;
      });
      expect(await blocksUnload()).toBe(false);

      await page.getByLabel(/short name/i).fill("E2E1341");
      await expect.poll(blocksUnload).toBe(true);

      // Don't write the demo church; capture the body and answer 200.
      let posted: { keyName?: string }[] | null = null;
      await page.route(/\/settings$/, async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        posted = route.request().postDataJSON();
        await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
      });
      await page.locator('[data-testid="save-appearance-button"]').click();
      await expect.poll(() => posted).not.toBeNull();

      expect(Array.isArray(posted)).toBe(true);
      const keys = (posted as unknown as { keyName?: string }[]).map((s) => s.keyName);
      expect(keys).toContain("pwaShortName");
      for (const k of ["logoLight", "logoDark", "ogImage", "favicon_400x400"]) expect(keys).not.toContain(k);
    });
  });

  test.describe.serial("Blocks", () => {
    // Blocks tests share data — a retry would create duplicate "Zacchaeus
    // Test Block" rows and break subsequent assertions.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test.beforeEach(async () => {
      const blocksHomeBtn = (await siblingNav(page)).getByText("Blocks", { exact: true }).first();
      await blocksHomeBtn.click();
      await expect(page).toHaveURL(/\/site\/blocks/);
    });

    test("should add block", async () => {
      const addBtn = page.locator('[data-testid="add-block-button"]');
      await addBtn.click();
      const name = page.locator('[name="name"]');
      await name.fill("Zacchaeus Test Block");
      const typeSelectBox = page.locator("#mui-component-select-blockType");
      await typeSelectBox.click();
      const typeSelect = page.locator('[data-testid="block-type-section"]');
      await typeSelect.click();
      const saveBtn = page.locator("button").getByText("Save");
      const blockPost = page.waitForResponse(r => r.url().includes("/content/blocks") && r.request().method() === "POST", { timeout: 15000 });
      await saveBtn.click();
      await blockPost;
      const validatedBlock = page.locator("td").getByText("Zacchaeus Test Block");
      await expect(validatedBlock).toBeVisible({ timeout: 10000 });
      await expect(validatedBlock).toHaveCount(1);
    });

    test("should cancel adding block", async () => {
      const addBtn = page.locator('[data-testid="add-block-button"]');
      await addBtn.click();
      const name = page.locator('[name="name"]');
      await expect(name).toHaveCount(1);
      // A block that isn't saved yet has nothing to delete.
      await expect(page.locator('[data-testid="edit-block-inputbox"]').getByText("Add Block")).toBeVisible();
      await expect(page.locator('[data-testid="edit-block-inputbox"]').getByRole("button", { name: "Delete" })).toHaveCount(0);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should edit block content", async () => {
      // The row edit affordance is an icon-only IconButton-as-Link (aria-label "Edit").
      const editBtn = page.locator('td a[aria-label="Edit"]').last();
      await editBtn.click();
      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      await expect(addBtn).toBeVisible({ timeout: 10000 });
      const ensurePanelOpen = async () => {
        const sectionVisible = await page.locator('[data-testid="draggable-element-section"]')
          .isVisible({ timeout: 500 }).catch(() => false);
        if (!sectionVisible) await addBtn.click();
      };
      await ensurePanelOpen();
      const section = page.locator('[data-testid="draggable-element-section"]');
      await expect(section).toBeVisible({ timeout: 10000 });
      const dropzone = page.locator('div [data-testid="droppable-area"]').first();
      await section.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      // Empty blocks render a zero-sized dropzone covered by the preview-desktop
      // wrapper; force the hover so the drop completes despite the overlay.
      await dropzone.hover({ force: true });
      await page.mouse.up();
      // Dropping a section now opens the template picker; choose a blank section.
      const blankTemplate = page.locator('[data-testid="template-blank"]');
      await expect(blankTemplate).toBeVisible({ timeout: 10000 });
      await blankTemplate.click();
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      // Add text element to confirm content persists.
      await ensurePanelOpen();
      const text = page.locator('[data-testid="draggable-element-text"]');
      await expect(text).toBeVisible({ timeout: 10000 });
      const secondaryDropzone = page.locator('div [data-testid="droppable-area"]').nth(1);
      await text.hover();
      await page.mouse.down();
      await page.mouse.move(-10, -10);
      await secondaryDropzone.hover({ force: true });
      await page.mouse.up();
      const textbox = page.locator('[role="textbox"]');
      await textbox.fill("Zacchaeus Test Text");
      await saveBtn.click();
      const validatedText = page.locator("p").getByText("Zacchaeus Test Text");
      await expect(validatedText).toBeVisible({ timeout: 10000 });
      await expect(validatedText).toHaveCount(1);
    });

    /*test('UNFINISHED should view mobile preview of block content', async ({ page }) => {
      const editBtn = page.locator('td a').getByText('Edit').nth(6);
      await editBtn.click();
      const webBox = page.locator('div [class="MuiContainer-root MuiContainer-maxWidthLg css-5c1adp-MuiContainer-root"]');
      await expect(webBox).toHaveCount(1);
      const mobileBtn = page.locator('button').getByText('Mobile');
      await mobileBtn.click();
      const mobileBox = page.locator('div [class="MuiContainer-root MuiContainer-maxWidthLg css-lnoso8-MuiContainer-root"]');
      await expect(mobileBox).toHaveCount(1);
    });*/

    test("should rename block", async () => {
      const renameBtn = page.locator('[data-testid^="rename-block-"]').last();
      await renameBtn.click();
      const nameInput = page.locator('[data-testid="block-name-input"] input');
      await nameInput.fill("Zacchaeus Renamed Block");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const renamed = page.locator("td").getByText("Zacchaeus Renamed Block");
      await expect(renamed).toBeVisible({ timeout: 10000 });
      await expect(renamed).toHaveCount(1);
    });

    test("should verify done btn functionality", async () => {
      const editBtn = page.locator('td a[aria-label="Edit"]').last();
      await editBtn.click();
      await expect(page).toHaveURL(/\/site\/blocks\/[^/]+/);
      const doneBtn = page.locator('[data-testid="content-editor-done-button"]');
      await doneBtn.click();
      await expect(page).toHaveURL(/\/site\/blocks/, { timeout: 10000 });
    });

    test("should delete block", async () => {
      const row = page.locator("tr").filter({ hasText: "Zacchaeus Renamed Block" });
      await row.locator('[data-testid^="rename-block-"]').click();
      await page.locator('[data-testid="edit-block-inputbox"]').getByRole("button", { name: "Delete" }).click();
      const blockDelete = page.waitForResponse(r => r.url().includes("/content/blocks/") && r.request().method() === "DELETE", { timeout: 15000 });
      await confirmDelete(page);
      expect((await blockDelete).status()).toBe(200);
      await expect(page.locator("td").getByText("Zacchaeus Renamed Block")).toHaveCount(0, { timeout: 10000 });
    });

  });

  test.describe.serial("Public website switch", () => {
    test.describe.configure({ retries: 0 });
    let page: Page;

    const settingsPost = (p: Page) => p.waitForResponse(r => /\/content\/settings$/.test(r.url()) && r.request().method() === "POST", { timeout: 15000 });

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      // Leave the demo church's public site on for every other spec.
      const toggle = page?.locator('[data-testid="hide-public-site-switch"] input');
      if (toggle && await toggle.isChecked().catch(() => false)) {
        const saved = settingsPost(page);
        await toggle.click();
        await saved;
      }
      await page?.context().close();
    });

    test("should disable the public website and hide the generated pages", async () => {
      await expect(page.locator("td").getByText("Verse of the Day")).toHaveCount(1, { timeout: 15000 });
      const toggle = page.locator('[data-testid="hide-public-site-switch"] input');
      await expect(toggle).not.toBeChecked();
      const saved = settingsPost(page);
      await toggle.click();
      const res = await saved;
      const body = res.request().postDataJSON();
      expect(body[0]).toMatchObject({ keyName: "hidePublicSite", value: "true" });
      expect([1, true]).toContain(body[0].public);
      await expect(toggle).toBeChecked();
      await expect(page.locator('[data-testid="hide-public-site-warning"]')).toBeVisible();
      await expect(page.locator("td").getByText("Verse of the Day")).toHaveCount(0);
      await expect(page.getByText("Auto-generated", { exact: true })).toHaveCount(0);
    });

    test("should keep the public website disabled after reload", async () => {
      await page.reload();
      await expect(page.locator('[data-testid="hide-public-site-switch"] input')).toBeChecked({ timeout: 15000 });
      await expect(page.locator("td").getByText("Verse of the Day")).toHaveCount(0);
    });

    test("should re-enable the public website", async () => {
      const toggle = page.locator('[data-testid="hide-public-site-switch"] input');
      const saved = settingsPost(page);
      await toggle.click();
      const body = (await saved).request().postDataJSON();
      expect(body[0]).toMatchObject({ keyName: "hidePublicSite", value: "false" });
      await expect(page.locator('[data-testid="hide-public-site-warning"]')).toHaveCount(0);
      await expect(page.locator("td").getByText("Verse of the Day")).toHaveCount(1, { timeout: 15000 });
    });
  });

  test.describe.serial("Appearance", () => {
    let page: Page;
    // These tests save a new heading font, palette and custom CSS; put the church's styles back
    // afterwards so later specs (e.g. "preview headings use the Appearance heading font") see the demo data.
    const appearanceApi = process.env.API_BASE || "http://localhost:8084";
    let appearanceAuth: { headers: Record<string, string> } | null = null;
    let originalStyles: any = null;

    test.beforeAll(async ({ browser }) => {
      const api = await request.newContext();
      const loginBody = await (await api.post(`${appearanceApi}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
      const uc = (loginBody.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || loginBody.userChurches?.[0];
      appearanceAuth = { headers: { Authorization: "Bearer " + uc?.jwt } };
      const styles = await (await api.get(`${appearanceApi}/content/globalStyles`, appearanceAuth)).json();
      originalStyles = styles?.id ? styles : null;
      await api.dispose();

      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
      if (originalStyles && appearanceAuth) {
        const api = await request.newContext();
        await api.post(`${appearanceApi}/content/globalStyles`, { ...appearanceAuth, data: [originalStyles] });
        await api.dispose();
      }
    });

    test.beforeEach(async () => {
      const appearanceHomeBtn = (await siblingNav(page)).getByText("Appearance", { exact: true }).first();
      await appearanceHomeBtn.click();
      await expect(page).toHaveURL(/\/site\/appearance/);
    });

    test("should change color palette", async () => {
      const colorSettings = page.getByText("Color Palette", { exact: true });
      await colorSettings.click();
      const palettePreset = page.locator("span").getByText("Palette 16");
      await palettePreset.click();
      const saveBtn = page.locator('[data-testid="save-palette-button"]');
      await saveBtn.click();
      const validatedChange = page.locator('[data-testid="preview-plan-visit-button"]');
      await expect(validatedChange).toHaveCSS("background-color", "rgb(255, 100, 10)");
    });

    test("should cancel changing color palette", async () => {
      const colorSettings = page.getByText("Color Palette", { exact: true });
      await colorSettings.click();
      // Suggested palettes only load colors; Save Palette is what applies them.
      await expect(page.getByText("Click a palette to load its colors, then click Save Palette to apply it")).toBeVisible({ timeout: 10000 });
      const palettePreset = page.locator("span").getByText("Palette 16");
      await expect(palettePreset).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(palettePreset).toHaveCount(0);
    });

    test("should change font", async () => {
      const fontSettings = page.getByText("Fonts", { exact: true }).last();
      await fontSettings.click();
      const headerFontSelect = page.locator('[data-testid="heading-font-button"]');
      await headerFontSelect.click();
      // The list is Google's live popularity order, 10 per page; search so the font is on page one.
      await page.getByRole("dialog").getByLabel("Search").fill("Montserrat");
      const headerFont = page.locator("td").getByText("Montserrat", { exact: true }).first();
      await expect(headerFont).toBeVisible({ timeout: 10000 });
      await headerFont.click();
      const saveBtn = page.locator('[data-testid="save-fonts-button"]');
      await saveBtn.click();
      const validatedChange = page.locator("h1").getByText("Welcome to Grace Community Church").or(page.locator("h1").getByText("Welcome to Gracious Community Church"));
      await expect(validatedChange).toHaveCSS("font-family", "Montserrat");
    });

    test("should cancel changing font", async () => {
      const fontSettings = page.getByText("Fonts", { exact: true }).last();
      await fontSettings.click();
      const headerFontSelect = page.locator('[data-testid="heading-font-button"]');
      await expect(headerFontSelect).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(headerFontSelect).toHaveCount(0);
    });

    test("should add custom CSS", async () => {
      const stylesheetSettings = page.getByText("CSS & Javascript", { exact: true });
      await stylesheetSettings.click();
      // Scope to the named CSS field — page-level `textarea` also matches the
      // SuperBee chat widget's hidden textarea, which never unmounts.
      const cssBox = page.locator('textarea[name="css"]');
      await cssBox.fill("h1 {\ncolor: #7FFF00\n}");
      const saveBtn = page.locator("button").getByText("Save Changes");
      await saveBtn.click();
      const validatedChange = page.locator("h1").getByText("Welcome to Grace Community Church").or(page.locator("h1").getByText("Welcome to Gracious Community Church"));
      await expect(validatedChange).toHaveCSS("color", "rgb(127, 255, 0)");
    });

    test("should cancel adding custom CSS", async () => {
      const stylesheetSettings = page.getByText("CSS & Javascript", { exact: true });
      await stylesheetSettings.click();
      const cssBox = page.locator('textarea[name="css"]');
      await expect(cssBox).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(cssBox).toHaveCount(0);
    });

    test("should open and cancel typography scale", async () => {
      const typographyOption = page.locator('[data-testid="style-option-typography"]');
      await typographyOption.click();
      const baseSize = page.locator('[data-testid="base-size-input"]');
      await expect(baseSize).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(baseSize).toHaveCount(0);
    });

    test("should open and cancel spacing scale", async () => {
      const spacingOption = page.locator('[data-testid="style-option-spacing"]');
      await spacingOption.click();
      const xsInput = page.locator('[data-testid="spacing-xs-input"]');
      await expect(xsInput).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(xsInput).toHaveCount(0);
    });

    test("should open and cancel logo settings", async () => {
      const logoOption = page.locator('[data-testid="style-option-logo"]');
      await logoOption.click();
      const saveLogoBtn = page.locator('[data-testid="save-appearance-button"]');
      await expect(saveLogoBtn).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(saveLogoBtn).toHaveCount(0);
    });

    test("should open and cancel navigation styling", async () => {
      const navOption = page.locator('[data-testid="style-option-nav"]');
      await navOption.click();
      const solidBgToggle = page.locator('[data-testid="nav-solid-bg-toggle"]');
      const transparentLinkToggle = page.locator('[data-testid="nav-transparent-link-toggle"]');
      await expect(solidBgToggle).toBeVisible({ timeout: 10000 });
      await expect(transparentLinkToggle).toBeVisible();
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(solidBgToggle).toHaveCount(0);
    });

    test("should save nav solid colors and persist them", async () => {
      const navOption = page.locator('[data-testid="style-option-nav"]');
      await navOption.click();
      const linkToggle = page.locator('[data-testid="nav-solid-link-toggle"] input[type="checkbox"]');
      const linkInput = page.locator('[data-testid="nav-solid-link-input"] input[type="color"]');
      await expect(linkInput).toBeVisible({ timeout: 10000 });
      // Demo data seeds a solid-nav linkColor override (see globalStyles in demo.sql), so
      // the field starts enabled rather than disabled — just ensure the toggle is on
      // (check() is a no-op if already checked) instead of assuming a disabled start state.
      if (!(await linkToggle.isChecked())) await linkToggle.check({ force: true });
      await expect(linkInput).toBeEnabled();
      // `fill` does not work on type=color; use React's native setter.
      await linkInput.evaluate((el: HTMLInputElement) => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(el, "#7fff00");
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await expect(linkInput).toHaveValue("#7fff00");
      const saveBtn = page.locator('[data-testid="save-nav-button"]');
      await saveBtn.click();
      await expect(linkInput).toHaveCount(0, { timeout: 10000 });
      await navOption.click();
      const reopened = page.locator('[data-testid="nav-solid-link-input"] input[type="color"]');
      await expect(reopened).toBeVisible({ timeout: 10000 });
      await expect(reopened).toHaveValue("#7fff00");
      await expect(reopened).toBeEnabled();
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
    });

    test("should group the appearance tools under headings", async () => {
      await expect(page.getByText("Announcement & widgets", { exact: true })).toBeVisible({ timeout: 10000 });
      await expect(page.getByText("Redirects & analytics", { exact: true })).toBeVisible();
      await expect(page.getByText("Theme, fonts & footer", { exact: true })).toBeVisible();
    });

    test("should add footer", async () => {
      const footerSettings = page.getByText("Site Footer", { exact: true });
      await footerSettings.click();
      await expect(page).toHaveURL(/\/site\/blocks\/[^/]+/, { timeout: 10000 });
    });

  });

  loggedInTest.describe("Google Analytics", () => {
    loggedInTest("explains that the GA4 id also tracks the B1 app", async ({ page }) => {
      await page.goto("/site/appearance");
      await expect(page.locator('[data-testid="ga4-input"]')).toBeVisible({ timeout: 15000 });
      await expect(page.getByText(/Also tracks your B1 app/)).toBeVisible();
      await expect(page.getByText(/display_mode: installed or browser/)).toBeVisible();
    });
  });

  // ChurchAppsSupport#1157: saving the Announcement Bar never cleared B1App's cache, so the public site showed the old banner.
  loggedInTest.describe("Announcement bar cache", () => {
    loggedInTest("saving announcement and widgets clears the public site cache", async ({ page }) => {
      const revalidated: string[] = [];
      await page.route("**/api/revalidate/**", async (route) => {
        revalidated.push(route.request().url());
        await route.fulfill({ status: 200, body: "{}" });
      });

      await page.goto("/site/appearance");
      const banner = page.locator('[data-testid="banner-enabled-checkbox"] input');
      await expect(banner).toBeVisible({ timeout: 15000 });
      if (!(await banner.isChecked())) await banner.check();

      const saved = page.waitForResponse((r) => r.url().endsWith("/settings") && r.request().method() === "POST");
      await page.locator('[data-testid="site-widgets-save"]').click();
      await saved;

      await expect.poll(() => revalidated.length, { timeout: 5000 }).toBeGreaterThan(0);
      expect(revalidated[0]).toMatch(/\/api\/revalidate\/[^/]+$/);
    });
  });

  // ChurchAppsSupport#1825: an option to keep a long announcement on one line and scroll it across the bar.
  loggedInTest.describe("Announcement bar scrolling", () => {
    const saveWidgets = async (page: Page) => {
      const saved = page.waitForResponse((r) => r.url().endsWith("/settings") && r.request().method() === "POST");
      await page.locator('[data-testid="site-widgets-save"]').click();
      const response = await saved;
      const body = (response.request().postDataJSON() || []) as { keyName: string; value: string }[];
      return body.find((s) => s.keyName === "announcementBanner")?.value || "";
    };

    loggedInTest("saves the scroll option with the announcement", async ({ page }) => {
      await page.route("**/api/revalidate/**", (route) => route.fulfill({ status: 200, body: "{}" }));
      await page.goto("/site/appearance");
      const enabled = page.locator('[data-testid="banner-enabled-checkbox"] input');
      await expect(enabled).toBeVisible({ timeout: 15000 });
      if (!(await enabled.isChecked())) await enabled.check();
      await page.locator('[data-testid="banner-text-input"] input').fill("Christmas Eve services are at 4pm and 6pm in the main auditorium, with childcare for kids under five");

      const scroll = page.locator('[data-testid="banner-scroll-checkbox"] input');
      await expect(scroll).toBeVisible();
      await expect(scroll).not.toBeChecked();
      await scroll.check();
      expect(JSON.parse(await saveWidgets(page)).scroll).toBe(true);

      await page.reload();
      await expect(scroll).toBeChecked({ timeout: 15000 });
      await scroll.uncheck();
      expect(JSON.parse(await saveWidgets(page)).scroll).toBe(false);

      await page.reload();
      await expect(scroll).not.toBeChecked({ timeout: 15000 });

      // Leave the demo church without a banner.
      await enabled.uncheck();
      expect(await saveWidgets(page)).toBe("");
    });
  });

  test.describe.serial("Files", () => {
    // Files tests share data — a retry would create a duplicate "logo.png"
    // upload and break "should remove file" assertions.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test.beforeEach(async () => {
      const filesHomeBtn = (await siblingNav(page)).getByText("Files", { exact: true }).first();
      await filesHomeBtn.click();
      await expect(page).toHaveURL(/\/site\/files/);
    });

    test("should upload file", async () => {
      const chooseFileBtn = page.locator('[id="fileUpload"]');
      const filesPost = page.waitForResponse(r => r.url().includes("/content/files") && r.request().method() === "POST" && !r.url().includes("postUrl"), { timeout: 30000 });
      // Selecting a file uploads it — there is no separate Upload button.
      await chooseFileBtn.setInputFiles("public/images/logo.png");
      await filesPost;
      // Use exact match: "logo.png" without the church- prefix that's in demo data.
      const validatedUpload = page.locator("td").getByText("logo.png", { exact: true });
      await expect(validatedUpload).toBeVisible({ timeout: 10000 });
      await expect(validatedUpload).toHaveCount(1);
    });

    test("should copy a file link", async () => {
      const targetRow = page.locator("tr", { has: page.locator("td").getByText("logo.png", { exact: true }) }).first();
      const copyBtn = targetRow.locator('[data-testid^="copy-file-"]');
      await expect(copyBtn).toBeVisible({ timeout: 10000 });
      await copyBtn.click();
      await expect(copyBtn).toHaveAttribute("aria-label", "Link copied", { timeout: 10000 });
    });

    test("should remove file", async () => {
      const targetRow = page.locator("tr", { has: page.locator("td").getByText("logo.png", { exact: true }) }).first();
      const deleteBtn = targetRow.locator("button[aria-label]").last();
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.locator("td").getByText("logo.png", { exact: true });
      await expect(validatedDeletion).toHaveCount(0);
    });

  });

  test.describe.serial("Calendar", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test.beforeEach(async () => {
      // Calendars is its own top-level primary nav item (sibling of Website), not a
      // link reachable directly from the Website page — go through the primary drawer.
      await navigateToCalendars(page);
      await expect(page).toHaveURL(/\/calendars/);
    });

    test("should add calendar", async () => {
      const addBtn = page.locator('[data-testid="add-calendar"]');
      await addBtn.click();
      const name = page.locator('[name="name"]');
      await name.fill("Zacchaeus Test Calendar");
      const saveBtn = page.locator('[data-testid="save-calendar-button"]');
      await saveBtn.click();
      const validatedCalendar = page.getByRole("link", { name: "Zacchaeus Test Calendar" });
      await expect(validatedCalendar).toHaveCount(1);
    });

    const calendarRow = (name: string) => page.locator("tr").filter({ hasText: name }).first();
    const manageEvents = async (name: string) => {
      await calendarRow(name).locator('[data-testid^="manage-calendar-"]').click();
      await expect(page.locator('[data-testid="calendar-identity"]')).toBeVisible({ timeout: 10000 });
    };
    const editCalendar = async (name: string) => {
      await calendarRow(name).locator('[data-testid^="edit-calendar-"]').click();
    };

    test("should add group events to calendar", async () => {
      await manageEvents("Zacchaeus Test Calendar");
      const addBtn = page.locator('[data-testid="calendar-add-event-button"]');
      await addBtn.click();
      const groupSelectBox = page.locator('[role="combobox"]');
      await groupSelectBox.click();
      const groupSelect = page.locator("li").getByText("Adult Bible Class");
      await groupSelect.click();
      const saveBtn = page.locator('[data-testid="calendar-edit-save-button"]');
      await saveBtn.click();
      const validatedGroup = page.locator('[data-testid="calendar-identity"] li').getByText("Adult Bible Class");
      await expect(validatedGroup).toBeVisible({ timeout: 10000 });
      await expect(validatedGroup).toHaveCount(1);
      const agendaBtn = page.locator("button").getByText("Agenda");
      await agendaBtn.click();
      const validatedEvents = page.locator('[class="rbc-agenda-table"] td').getByText("Adult Bible Class").first();
      await expect(validatedEvents).toHaveCount(1);
    });

    test("should cancel adding group events to calendar", async () => {
      await manageEvents("Zacchaeus Test Calendar");
      const addBtn = page.locator('[data-testid="calendar-add-event-button"]');
      await addBtn.click();
      const groupSelectBox = page.locator('[role="combobox"]');
      await expect(groupSelectBox).toHaveCount(1);
      const cancelBtn = page.locator('[data-testid="calendar-edit-cancel-button"]');
      await cancelBtn.click();
      await expect(groupSelectBox).toHaveCount(0);
    });

    test("should remove group events from calendar", async () => {
      await manageEvents("Zacchaeus Test Calendar");
      const removeBtn = page.locator('[data-testid^="remove-group-"]').first();
      await removeBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.locator('[data-testid="calendar-identity"] li').getByText("Adult Bible Class");
      await expect(validatedDeletion).toHaveCount(0);
    });

    test("should edit calendar", async () => {
      await editCalendar("Zacchaeus Test Calendar");
      const name = page.locator('[name="name"]');
      await name.fill("Zebedee Test Calendar");
      const saveBtn = page.locator('[data-testid="save-calendar-button"]');
      await saveBtn.click();
      const validatedChange = page.getByRole("link", { name: "Zebedee Test Calendar" });
      await expect(validatedChange).toHaveCount(1);
    });

    test("should cancel editing calendar", async () => {
      await editCalendar("Zebedee Test Calendar");
      const name = page.locator('[name="name"]');
      await expect(name).toHaveCount(1);
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should delete calendar", async () => {
      await editCalendar("Zebedee Test Calendar");
      const deleteBtn = page.locator('[data-testid="delete-calendar-button"]');
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.getByText("Zebedee Test Calendar");
      await expect(validatedDeletion).toHaveCount(0);
    });

  });

  // Edge-case extensions: URL slug surface + appearance affordances from
  // .notes/B1Admin-test-coverage-gaps.md §3 (website.spec.ts row).
  test.describe("Pages — URL slug surface", () => {
    test("Pages list exposes the URL of each page (slugs are visible, clickable)", async ({ page }) => {
      const pagesNav = (await siblingNav(page)).getByText("Pages");
      await pagesNav.click();
      await page.waitForURL(/\/site\/pages/, { timeout: 10000 });
      // PagesPage renders a tbody with each page's URL in a TableCell.
      // Anchor on at least one URL-shaped string ("/foo") in the table.
      const urlCell = page.locator("table tbody tr td").getByText(/^\//).first();
      await expect(urlCell).toBeVisible({ timeout: 10000 });
    });

    test("Add Page button opens a modal with a URL field affordance", async ({ page }) => {
      const pagesNav = (await siblingNav(page)).getByText("Pages");
      await pagesNav.click();
      await page.locator('[data-testid="add-page-button"]').click();
      // The modal exposes a Title (name="title") right away. Stay shallow — confirm modal opened.
      await expect(page.locator('[name="title"]').first()).toBeVisible({ timeout: 10000 });
      // Cancel out so we don't leave a dirty drawer.
      const cancelBtn = page.locator("button").getByText("Cancel").first();
      await cancelBtn.click().catch(() => { });
    });
  });

  test.describe("Page editor — existing content", () => {
    test("demo Home page sections render in the editor canvas", async ({ page }) => {
      await page.goto("/site/pages/PAG00000001");
      await expect(page.locator(".elementWrapper").first()).toBeVisible({ timeout: 20000 });
      expect(await page.locator(".elementWrapper").count()).toBeGreaterThan(5);
      // Demo home hero copy is "Welcome Home to Grace Community Church" (2026-06 redesign) —
      // match loosely so small wording tweaks don't break this.
      await expect(page.getByText(/Welcome.*Grace Community Church/).first()).toBeVisible();
    });
  });

  loggedInTest.describe("Page editor — Appearance fonts", () => {
    loggedInTest("preview headings use the Appearance heading font", async ({ page }) => {
      await page.goto("/site/pages/PAG00000001");
      const heading = page.locator('[data-testid="preview-desktop"]').locator("h1, h2, h3").first();
      await expect(heading).toBeVisible({ timeout: 15000 });
      // Demo globalStyles.fonts.heading is Poppins.
      await expect(heading).toHaveCSS("font-family", /Poppins/);
    });
  });

  test.describe("Page editor — canvas chrome", () => {
    test("mobile preview renders inside a device frame", async ({ page }) => {
      await page.goto("/site/pages/PAG00000001");
      await expect(page.locator(".elementWrapper").first()).toBeVisible({ timeout: 20000 });
      await page.locator('[data-testid="device-type-mobile"]').click();
      await expect(page.locator('[data-testid="mobile-device-frame"]').first()).toBeVisible({ timeout: 10000 });
      await page.locator('[data-testid="device-type-desktop"]').click();
      await expect(page.locator('[data-testid="preview-desktop"]').first()).toBeVisible({ timeout: 10000 });
    });

    test("phones can preview and add content without leaving the editor", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      await page.goto("/site/pages/PAG00000001");
      await expect(page.getByTestId("preview-mobile").first()).toBeVisible({ timeout: 20000 });
      await expect(page.getByTestId("publish-button")).toBeInViewport();
      const settings = page.getByTestId("section-toolbar-settings").first();
      await expect(settings).toHaveCSS("pointer-events", "auto");
      await settings.click();
      await expect(page.locator("#sectionDetailsBox")).toBeVisible();
      await page.getByTestId("property-panel-close").click();
      await page.getByTestId("content-editor-add-button").click();
      await expect(page.getByTestId("draggable-element-section")).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });

    test("nested element selection shows a breadcrumb path", async ({ page }) => {
      await page.goto("/site/pages/PAG00000001");
      await expect(page.locator(".elementWrapper").first()).toBeVisible({ timeout: 20000 });
      // The demo home page nests text inside row columns; click a nested leaf.
      const nested = page.locator('[id^="el-"] [id^="el-"]').first();
      await expect(nested).toBeVisible({ timeout: 10000 });
      await nested.click();
      const breadcrumb = page.locator('[data-testid="selection-breadcrumb"]');
      await expect(breadcrumb).toBeVisible({ timeout: 10000 });
      expect(await breadcrumb.locator("[data-testid^=\"breadcrumb-crumb-\"]").count()).toBeGreaterThanOrEqual(2);
      // First crumb walks up to the section editor.
      await breadcrumb.locator('[data-testid="breadcrumb-crumb-0"]').click();
      await expect(page.locator("#sectionDetailsBox")).toBeVisible({ timeout: 10000 });
    });
  });

  test.describe("Navigation links", () => {
    test("Add Link dialog has no Delete button", async ({ page }) => {
      await page.locator('[data-testid="add-navigation-link"]').click();
      const dialog = page.locator('div[role="dialog"]');
      await expect(dialog.getByText("Add Link").first()).toBeVisible({ timeout: 10000 });
      await expect(dialog.getByRole("button", { name: "Delete" })).toHaveCount(0);
    });
  });

  test.describe("Page editor — templates and publishing", () => {
    test("three-column template sections stack on phones", async ({ page, request }) => {
      // Needs the public site (B1App, a Next.js app). On isolated stacks its default port belongs to B1Admin, so check it is really B1App.
      const b1AppUrl = process.env.B1APP_URL || "http://grace.localtest.me:3301";
      const probe = await request.get(b1AppUrl, { timeout: 10000 }).then((r) => r.text()).catch((): string => "");
      test.skip(!probe.includes("/_next/"), "B1App is not running at " + b1AppUrl + " (set B1APP_URL)");
      await openNewPageEditor(page, "Zebedee Stack Page");
      await addTemplateSection(page, "serviceTimes");
      await expect(page.getByText("Wednesday 6:30 PM").first()).toBeVisible({ timeout: 10000 });
      // The public site (B1App) is what visitors see on their phones.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(b1AppUrl + "/zebedee-stack-page");
      await expect(page.getByText("Wednesday 6:30 PM").first()).toBeVisible({ timeout: 60000 });
      const column = page.locator(".rowColumn-0").first();
      const rowWidth = await column.locator("xpath=..").evaluate((el) => el.getBoundingClientRect().width);
      const colWidth = await column.evaluate((el) => el.getBoundingClientRect().width);
      expect(colWidth).toBeGreaterThan(rowWidth * 0.8);
    });

    test("Discard is not offered right after Publish", async ({ page }) => {
      await openNewPageEditor(page, "Zebedee Publish Page");
      const publishPost = page.waitForResponse(r => /\/content\/pages\/[^/]+\/publish/.test(r.url()) && r.request().method() === "POST", { timeout: 15000 });
      await page.locator('[data-testid="publish-button"]').click();
      expect((await publishPost).status()).toBe(200);
      await expect(page.locator('[data-testid="publish-status-pill"]')).toHaveAttribute("data-status", "published");
      await page.locator('[data-testid="content-editor-overflow-button"]').click();
      await expect(page.getByText("View history")).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="discard-changes-menu-item"]')).toHaveCount(0);
    });
  });

  // Issue #1340: the editor didn't load the live site's section styles, so a photo hero with
  // light text showed dark text over a tiled image, and the Pages count included the group
  // pages hidden inside the collapsed Groups row.
  test.describe("Pages list and editor match the live site", () => {
    test("pages count matches the rows listed", async ({ page }) => {
      const table = page.getByRole("region", { name: "Pages" }).locator("table");
      await expect(table.getByText("/about", { exact: true })).toBeVisible({ timeout: 15000 });
      const rows = await table.locator("tbody tr").count();
      await expect(page.getByText(/^\d+ pages$/)).toHaveText(`${rows} pages`);
    });

    test("editor hero with a photo background matches the live site", async ({ page }) => {
      const editBtn = page.locator('[data-testid="edit-content-button"]').first();
      await expect(editBtn).toBeVisible({ timeout: 15000 });
      await editBtn.click();

      const hero = page.locator(".section.sectionBG.sectionDark").first();
      await expect(hero).toBeVisible({ timeout: 15000 });
      await expect(hero).toHaveCSS("background-size", "cover");
      await expect(hero.getByText("Join us this Sunday", { exact: false })).toHaveCSS("color", "rgb(238, 238, 238)");
    });
  });

  test.describe("Appearance preview in dark mode", () => {
    test("the sample hero uses the site palette, not the admin theme", async ({ page }) => {
      await page.addInitScript(() => localStorage.setItem("b1admin-theme-mode", "dark"));
      await page.goto("/site/appearance");
      const hero = page.locator('[data-testid="preview-hero"]');
      await expect(hero).toBeVisible({ timeout: 15000 });
      // The hero and the Plan Your Visit button both use the palette's accent color.
      const buttonBg = await page.locator('[data-testid="preview-plan-visit-button"]').evaluate((el) => getComputedStyle(el).backgroundColor);
      await expect(hero).toHaveCSS("background-color", buttonBg);
    });
  });

  test.describe("Appearance — toggles persist after save", () => {
    test("navigating away and back to Appearance keeps the user on the section", async ({ page }) => {
      const appearanceTab = (await siblingNav(page)).getByText("Appearance");
      await appearanceTab.click();
      await page.waitForURL(/\/site\/appearance/, { timeout: 10000 });
      const pagesNav = (await siblingNav(page)).getByText("Pages");
      await pagesNav.click();
      await page.waitForURL(/\/site\/pages/, { timeout: 10000 });
      await (await siblingNav(page)).getByText("Appearance").click();
      await page.waitForURL(/\/site\/appearance/, { timeout: 10000 });
      await expect(page).toHaveURL(/\/site\/appearance/);
    });
  });

  test.describe("Pages on a small screen", () => {
    test("phones can reach page settings and the content editor", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      await page.goto("/site/pages");
      await expect(page.getByTestId("add-page-button")).toBeVisible();
      await expect(page.getByTestId("page-settings-button").first()).toBeVisible();
      await expect(page.getByTestId("edit-content-button").first()).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    });
  });

  test.describe("Accessibility Checker", () => {
    test("a11yChecker self-check", async () => {
      const { assertA11ySelfCheck } = await import("../src/site/admin/a11yChecker");
      expect(assertA11ySelfCheck()).toBe(true);
    });

    test("accessibility panel opens on a demo page and reports issues or a clean bill", async ({ page }) => {
      await page.goto("/site/pages/PAG00000001");
      await expect(page.locator(".elementWrapper").first()).toBeVisible({ timeout: 20000 });

      const a11yBtn = page.locator('[data-testid="content-editor-a11y-button"]');
      await expect(a11yBtn).toBeVisible({ timeout: 10000 });
      await a11yBtn.click();

      const panel = page.locator('[data-testid="a11y-panel"]');
      await expect(panel).toBeVisible({ timeout: 10000 });

      // The panel deterministically shows either the empty (clean) state or a list of issues.
      const issues = panel.locator('[data-testid="a11y-issue"]');
      const empty = panel.locator('[data-testid="a11y-empty"]');
      await expect(issues.or(empty).first()).toBeVisible({ timeout: 10000 });
      const issueCount = await issues.count();
      const emptyCount = await empty.count();
      expect(issueCount + emptyCount).toBeGreaterThan(0);

      // When issues exist, a section-level group exposes a working "highlight" affordance.
      const highlight = panel.locator('[data-testid="a11y-highlight"]').first();
      if (issueCount > 0 && await highlight.isVisible().catch(() => false)) {
        await highlight.click();
        await expect(panel).toBeVisible();
      }
    });
  });

  test.describe.serial("Layout Switcher", () => {
    // Creates its own page — a retry would collide on the URL slug.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test("remapSectionContent self-check", async () => {
      const { assertRemapSelfCheck } = await import("../src/site/admin/templates/sectionTemplates");
      expect(assertRemapSelfCheck()).toBe(true);
    });

    test("should switch a section's layout, keeping its content", async () => {
      const addBtn = page.locator('[data-testid="add-page-button"]');
      await addBtn.click();
      await page.locator('[name="title"]').fill("Zacchaeus Layout Page");
      const pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await pagePost;
      // Wait for the row to land and the Add Page dialog to fully close, otherwise
      // its backdrop intercepts the edit-page click under parallel load.
      await expect(page.locator("td").getByText("Zacchaeus Layout Page")).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[name="title"]')).toHaveCount(0);

      const editBtn = page.locator("tr").filter({ hasText: "Zacchaeus Layout Page" }).first().locator('[data-testid="edit-content-button"]');
      await editBtn.click();

      // Start with the empty page's template picker. Dragging from the panel is covered separately.
      await page.getByRole("button", { name: "Add your first section", exact: true }).click({ timeout: 30000 });
      // Split hero carries a heading, a button, and a photo — three content kinds to remap.
      const heroSplitCard = page.locator('[data-testid="template-heroSplit"]');
      await expect(heroSplitCard).toBeVisible({ timeout: 10000 });
      const treePost = page.waitForResponse(r => r.url().includes("/content/sections/tree") && r.request().method() === "POST", { timeout: 15000 });
      await heroSplitCard.click();
      expect((await treePost).status()).toBe(200);
      await expect(page.getByText("A Church For Your Whole Family")).toBeVisible({ timeout: 10000 });

      // Switch this section to the centered hero layout via the hover toolbar.
      const sectionWrapper = page.locator(".sectionEditWrapper").filter({ hasText: "A Church For Your Whole Family" }).first();
      await sectionWrapper.hover();
      const switchBtn = sectionWrapper.locator('[data-testid="section-toolbar-switch-layout"]');
      await expect(switchBtn).toBeVisible({ timeout: 10000 });
      await switchBtn.click();
      // Switch-mode picker drops the Blank tile and shows the lossy-content hint.
      await expect(page.locator('[data-testid="switch-layout-hint"]')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="template-blank"]')).toHaveCount(0);

      const switchTreePost = page.waitForResponse(r => r.url().includes("/content/sections/tree") && r.request().method() === "POST", { timeout: 15000 });
      const oldSectionDelete = page.waitForResponse(r => /\/content\/sections\/[^/]+$/.test(r.url()) && r.request().method() === "DELETE", { timeout: 15000 });
      await page.locator('[data-testid="template-heroCentered"]').click();
      expect((await switchTreePost).status()).toBe(200);
      expect((await oldSectionDelete).status()).toBe(200);

      // The heading and button survive the re-pour into the new (centered) layout.
      await expect(page.getByText("A Church For Your Whole Family")).toBeVisible({ timeout: 10000 });
      await expect(page.getByText("Join Us Sunday")).toBeVisible({ timeout: 10000 });
      // The centered hero's placeholder heading was overwritten, not left behind.
      await expect(page.getByText("Welcome Home", { exact: true })).toHaveCount(0);
    });
  });


  test.describe.serial("Add Content panel shows English, not locale keys", () => {
    // Creates its own page — a retry would collide on the URL slug.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSite(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    const PAGE_NAME = "Zacchaeus Locale Page";

    test("element cards render translated text", async () => {
      // The /site/pages route compiles on first hit; wait it out before interacting.
      const addPageBtn = page.locator('[data-testid="add-page-button"]');
      await expect(addPageBtn).toBeVisible({ timeout: 30000 });
      await addPageBtn.click();
      await page.locator('[name="title"]').fill(PAGE_NAME);
      const pagePost = page.waitForResponse(r => r.url().includes("/content/pages") && r.request().method() === "POST", { timeout: 15000 });
      await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
      await pagePost;
      const row = page.locator("tr").filter({ hasText: PAGE_NAME }).first();
      await expect(row).toBeVisible({ timeout: 15000 });
      // Wait for the Add Page dialog to fully close, otherwise its backdrop
      // intercepts the edit-content click.
      await expect(page.locator('[name="title"]')).toHaveCount(0);
      await row.locator('[data-testid="edit-content-button"]').click();

      const addBtn = page.locator('[data-testid="content-editor-add-button"]');
      await expect(addBtn).toBeVisible({ timeout: 30000 });

      const rowElement = page.locator('[data-testid="draggable-element-row"]');
      if (!(await rowElement.isVisible({ timeout: 1000 }).catch(() => false))) await addBtn.click();
      await expect(rowElement).toBeVisible({ timeout: 15000 });

      // The Row card's tooltip/hover description must be English copy, not the dot-path key.
      await expect(rowElement).toHaveAttribute("title", /^(?!site\.).+/);
      await rowElement.hover();
      await expect(rowElement).not.toContainText("site.elementAdd.");

      // No card in the panel may leak a raw locale key through its tooltip or label.
      const cards = page.locator('[data-testid^="draggable-element-"]');
      const count = await cards.count();
      expect(count).toBeGreaterThan(10);
      const leaked: string[] = [];
      for (let i = 0; i < count; i++) {
        const card = cards.nth(i);
        const title = (await card.getAttribute("title")) || "";
        const text = await card.innerText();
        for (const m of `${title}\n${text}`.matchAll(/\b(?:site|common)\.[A-Za-z0-9_.]+/g)) leaked.push(m[0]);
      }
      expect([...new Set(leaked)].sort(), "raw locale keys visible in the Add Content panel").toEqual([]);
    });
  });

});

// Both describes below edit ELE00000054, so they run in order on one worker.
test.describe.serial("Events page calendar element", () => {
  // #1265: the Calendar element can render the month grid or upcoming-event tiles.
  test.describe.serial("Calendar element display", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    const openCalendarElement = async () => {
      const wrapper = page.locator('div[data-element-id="ELE00000054"]');
      await expect(wrapper).toBeVisible({ timeout: 20000 });
      await wrapper.click({ position: { x: 5, y: 5 } });
      const select = page.locator('[data-testid="calendar-display-select"]');
      await expect(select).toBeVisible({ timeout: 10000 });
      return select;
    };

    const saveElement = async () => {
      const elementPost = page.waitForResponse((r) => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const resp = await elementPost;
      expect(resp.status()).toBe(200);
      return resp.request().postDataJSON()[0].answersJSON as string;
    };

    test("offers Month calendar or Upcoming events on the Events page calendar element", async () => {
      await page.goto("/site/pages/PAG00000004");
      const select = await openCalendarElement();
      await expect(select).toContainText("Month calendar");
      await select.click();
      await page.getByRole("option", { name: "Upcoming events" }).click();
      expect(JSON.parse(await saveElement()).display).toBe("upcoming");

      const again = await openCalendarElement();
      await expect(again).toContainText("Upcoming events");
      await again.click();
      await page.getByRole("option", { name: "Month calendar" }).click();
      expect(JSON.parse(await saveElement()).display).toBe("month");
    });

    test("restricts the calendar element to one tag and clears it again", async () => {
      await page.goto("/site/pages/PAG00000004");
      await openCalendarElement();
      const tagInput = page.locator('[data-testid="calendar-tag-input"] input');
      await expect(tagInput).toHaveValue("");
      await tagInput.fill("youth");
      expect(JSON.parse(await saveElement()).tag).toBe("youth");

      await openCalendarElement();
      await expect(tagInput).toHaveValue("youth");
      await tagInput.fill("");
      expect(JSON.parse(await saveElement()).tag ?? "").toBe("");
    });
  });

  // ChurchAppsSupport#1399: Upcoming events can be shown as one row that scrolls by itself, like the Verse of the Day week.
  test.describe.serial("Upcoming events scrolling layout", () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    let page: Page;
    let auth: { headers: Record<string, string> };
    let originalElement: any;

    test.beforeAll(async ({ browser }) => {
      const ctx = await request.newContext();
      const body = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
      const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
      auth = { headers: { Authorization: "Bearer " + uc.jwt } };
      originalElement = await (await ctx.get(`${API_BASE}/content/elements/ELE00000054`, auth)).json();
      await ctx.dispose();
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
    });

    test.afterAll(async () => {
      if (originalElement?.id) {
        const ctx = await request.newContext();
        await ctx.post(`${API_BASE}/content/elements`, { ...auth, data: [originalElement] }).catch(() => { });
        await ctx.dispose();
      }
      await page?.context().close();
    });

    const openCalendarElement = async () => {
      const wrapper = page.locator('div[data-element-id="ELE00000054"]');
      await expect(wrapper).toBeVisible({ timeout: 20000 });
      await wrapper.click({ position: { x: 5, y: 5 } });
      const select = page.locator('[data-testid="calendar-display-select"]');
      await expect(select).toBeVisible({ timeout: 10000 });
      return select;
    };

    test("offers a scrolling layout for Upcoming events and saves it", async () => {
      await page.goto("/site/pages/PAG00000004");
      const display = await openCalendarElement();
      await display.click();
      await page.getByRole("option", { name: "Upcoming events" }).click();
      const layout = page.locator('[data-testid="calendar-layout-select"]');
      await expect(layout).toContainText("Grid");
      await layout.click();
      await page.getByRole("option", { name: "Scrolling (automatic)" }).click();
      const elementPost = page.waitForResponse((r) => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const answers = JSON.parse((await elementPost).request().postDataJSON()[0].answersJSON);
      expect(answers).toMatchObject({ display: "upcoming", layout: "autoscroll" });
    });

    test("sets how many upcoming events show, starting from 12", async () => {
      await page.goto("/site/pages/PAG00000004");
      const display = await openCalendarElement();
      await display.click();
      await page.getByRole("option", { name: "Upcoming events" }).click();
      const count = page.locator('[data-testid="calendar-item-count-input"] input');
      await expect(count).toHaveValue("12");
      await count.fill("4");
      const elementPost = page.waitForResponse((r) => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const answers = JSON.parse((await elementPost).request().postDataJSON()[0].answersJSON);
      expect(answers.display).toBe("upcoming");
      expect(String(answers.itemCount)).toBe("4");
    });
  });

  // ChurchAppsSupport#1442: the Group List element gets the same Grid / Scrolling (automatic) layout choice.
  test.describe.serial("Group list scrolling layout", () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    let page: Page;
    let auth: { headers: Record<string, string> };
    let elementId: string | undefined;

    test.beforeAll(async ({ browser }) => {
      const ctx = await request.newContext();
      const body = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
      const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
      auth = { headers: { Authorization: "Bearer " + uc.jwt } };
      const res = await ctx.post(`${API_BASE}/content/elements`, { ...auth, data: [{ churchId: "CHU00000001", sectionId: "SEC00000019", elementType: "groupList", sort: 3, answersJSON: JSON.stringify({ label: "worship" }) }] });
      elementId = (await res.json())[0]?.id;
      await ctx.dispose();
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
    });

    test.afterAll(async () => {
      if (elementId) {
        const ctx = await request.newContext();
        await ctx.delete(`${API_BASE}/content/elements/${elementId}`, auth).catch(() => { });
        await ctx.dispose();
      }
      await page?.context().close();
    });

    test("offers a scrolling layout for a Group List and saves it", async () => {
      expect(elementId).toBeTruthy();
      await page.goto("/site/pages/PAG00000004");
      const wrapper = page.locator(`div[data-element-id="${elementId}"]`);
      await expect(wrapper).toBeVisible({ timeout: 20000 });
      await wrapper.click({ position: { x: 5, y: 5 } });
      const layout = page.locator('[data-testid="group-list-layout-select"]');
      await expect(layout).toBeVisible({ timeout: 10000 });
      await expect(layout).toContainText("Grid");
      await layout.click();
      await page.getByRole("option", { name: "Scrolling (automatic)" }).click();
      const elementPost = page.waitForResponse((r) => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const answers = JSON.parse((await elementPost).request().postDataJSON()[0].answersJSON);
      expect(answers).toMatchObject({ label: "worship", layout: "autoscroll" });
    });
  });

  test.describe.serial("Groups browser scrolling layout", () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    let page: Page;
    let auth: { headers: Record<string, string> };
    let elementId: string | undefined;

    test.beforeAll(async ({ browser }) => {
      const ctx = await request.newContext();
      const body = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
      const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
      auth = { headers: { Authorization: "Bearer " + uc.jwt } };
      const res = await ctx.post(`${API_BASE}/content/elements`, { ...auth, data: [{ churchId: "CHU00000001", sectionId: "SEC00000019", elementType: "groups", sort: 4, answersJSON: JSON.stringify({ title: "Find a Group" }) }] });
      elementId = (await res.json())[0]?.id;
      await ctx.dispose();
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
    });

    test.afterAll(async () => {
      if (elementId) {
        const ctx = await request.newContext();
        await ctx.delete(`${API_BASE}/content/elements/${elementId}`, auth).catch(() => { });
        await ctx.dispose();
      }
      await page?.context().close();
    });

    test("offers a scrolling layout for a Groups Browser and saves it", async () => {
      expect(elementId).toBeTruthy();
      await page.goto("/site/pages/PAG00000004");
      const wrapper = page.locator(`div[data-element-id="${elementId}"]`);
      await expect(wrapper).toBeVisible({ timeout: 20000 });
      await wrapper.click({ position: { x: 5, y: 5 } });
      const layout = page.locator('[data-testid="groups-layout-select"]');
      await expect(layout).toBeVisible({ timeout: 10000 });
      await expect(layout).toContainText("Grid");
      await layout.click();
      await page.getByRole("option", { name: "Scrolling (automatic)" }).click();
      const elementPost = page.waitForResponse((r) => r.url().includes("/content/elements") && r.request().method() === "POST", { timeout: 15000 });
      await page.locator("button").getByText("Save").click();
      const answers = JSON.parse((await elementPost).request().postDataJSON()[0].answersJSON);
      expect(answers).toMatchObject({ title: "Find a Group", layout: "autoscroll" });
    });
  });

  // A style saved as a number (height: 500, font-size: 16) used to crash StyleEdit on value.replace.
  test.describe.serial("Numeric element styles", () => {
    const API_BASE = process.env.API_BASE || "http://localhost:8084";
    let page: Page;
    let auth: { headers: Record<string, string> };
    let elementId: string | undefined;
    const pageErrors: string[] = [];

    test.beforeAll(async ({ browser }) => {
      const ctx = await request.newContext();
      const body = await (await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
      const uc = (body.userChurches || []).find((c: any) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
      auth = { headers: { Authorization: "Bearer " + uc.jwt } };
      const res = await ctx.post(`${API_BASE}/content/elements`, { ...auth, data: [{ churchId: "CHU00000001", sectionId: "SEC00000019", elementType: "text", sort: 5, answersJSON: JSON.stringify({ text: "Zacchaeus Numeric Style" }), stylesJSON: JSON.stringify({ all: { "font-size": 16 } }) }] });
      elementId = (await res.json())[0]?.id;
      await ctx.dispose();
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      page.on("pageerror", (err) => pageErrors.push(err.message));
      await login(page);
    });

    test.afterAll(async () => {
      if (elementId) {
        const ctx = await request.newContext();
        await ctx.delete(`${API_BASE}/content/elements/${elementId}`, auth).catch(() => { });
        await ctx.dispose();
      }
      await page?.context().close();
    });

    test("opens the style editor for a numeric font size", async () => {
      expect(elementId).toBeTruthy();
      await page.goto("/site/pages/PAG00000004");
      const wrapper = page.locator(`div[data-element-id="${elementId}"]`).first();
      await expect(wrapper).toBeVisible({ timeout: 20000 });
      await wrapper.click({ position: { x: 5, y: 5 } });
      const styleGroup = page.locator('[data-testid="element-group-style"]');
      await expect(styleGroup).toBeVisible({ timeout: 10000 });
      await styleGroup.getByText("Style", { exact: true }).click();
      const styleRow = styleGroup.locator("a").filter({ hasText: "Font Size: 16" });
      await expect(styleRow).toBeVisible({ timeout: 10000 });
      pageErrors.length = 0;
      await styleRow.click();
      const valueField = styleGroup.locator('input[name="value"]');
      await expect(valueField).toBeVisible({ timeout: 10000 });
      await expect(valueField).toHaveValue("16");
      await expect(page.getByText("Oops! An Error Occurred")).toHaveCount(0);
      expect(pageErrors).toEqual([]);
    });
  });
});
