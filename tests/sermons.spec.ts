import { test as plainTest, type Page } from "@playwright/test";
import type { LoginUserChurchInterface, SermonInterface } from "@churchapps/helpers";
import { sermonsTest as test, expect } from "./helpers/test-fixtures";
import { login } from "./helpers/auth";
import { navigateToSermons, siblingNav } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";
import { confirmDelete } from "./helpers/fixtures";
import { loginAsVolunteer } from "./helpers/names-only-role";

// ZACCHAEUS/ZEBEDEE are the names used for testing. If you see Zacchaeus or Zebedee entered anywhere, it is a result of these tests.
test.describe("Sermons Management", () => {

  /* test('should load sermons home', async ({ page }) => {
    const sermonsHeader = page.locator('h4').getByText('Sermons');
    await sermonsHeader.click();
  }); */

  test.describe.serial("Sermons Home", () => {
    // Add sermon / add live URL aren't idempotent — a retry re-adds the row and
    // the toHaveCount(1) assertions see duplicates. Same policy as Live Stream Times.
    test.describe.configure({ retries: 0 });
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSermons(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test("should add sermon", async () => {
      const addBtn = page.locator('[data-testid="add-sermon-button"]');
      await addBtn.click();
      const sermonBtn = page.locator("li").getByText("Add Sermon");
      await sermonBtn.click();
      const date = page.locator('[name="publishDate"]');
      await date.fill("2025-12-02");
      const name = page.locator('[name="title"]');
      await name.fill("Zacchaeus Test Sermon");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedSermon = page.locator("td").getByText("Zacchaeus Test Sermon");
      await expect(validatedSermon).toHaveCount(1);
    });

    test("should edit sermon", async () => {
      const sermonRow = page.locator("tr").filter({ hasText: "Zacchaeus Test Sermon" });
      const editBtn = sermonRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const name = page.locator('[name="title"]');
      await expect(name).toHaveValue("Zacchaeus Test Sermon", { timeout: 10000 });
      const date = page.locator('[name="publishDate"]');
      await date.fill("2025-12-02");
      await name.fill("Zebedee Test Sermon");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedSermon = page.locator("td").getByText("Zebedee Test Sermon");
      await expect(validatedSermon).toHaveCount(1);
    });

    test("should search for a sermon", async () => {
      const searchBar = page.locator('[data-testid="sermon-search-input"]');
      await searchBar.fill("Zebedee Test Sermon");
      const validatedSermon = page.locator("td").getByText("Zebedee Test Sermon");
      await expect(validatedSermon).toHaveCount(1);
      // The filter persists on the page; clear it so later tests in this chain see their new rows.
      await searchBar.fill("");
    });

    test("should set a podcast audio url on a sermon", async () => {
      const sermonRow = page.locator("tr").filter({ hasText: "Zebedee Test Sermon" });
      await sermonRow.locator('[data-testid^="edit-sermon-"]').click();
      const audio = page.locator('[name="audioUrl"]');
      await expect(audio).toBeVisible({ timeout: 10000 });
      await audio.fill("https://content.churchapps.org/demo/zebedee.mp3");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(audio).toHaveCount(0, { timeout: 10000 });

      await sermonRow.locator('[data-testid^="edit-sermon-"]').click();
      await expect(page.locator('[name="audioUrl"]')).toHaveValue("https://content.churchapps.org/demo/zebedee.mp3", { timeout: 10000 });
      await page.getByRole("button", { name: "Cancel" }).click();
    });

    test("should show a copyable podcast feed url", async () => {
      const feed = page.locator('[data-testid="podcast-feed-url"]');
      await expect(feed).toBeVisible({ timeout: 10000 });
      await expect(feed).toContainText("/sermons/rss/");
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.locator('[data-testid="copy-podcast-feed-url"]').click();
      await expect(page.getByText("Podcast feed URL copied")).toBeVisible({ timeout: 10000 });
      await page.screenshot({ path: test.info().outputPath("podcast-rss-after.png"), fullPage: true });
    });

    test("should cancel editing sermon", async () => {
      const sermonRow = page.locator("tr").filter({ hasText: "Zebedee Test Sermon" });
      const editBtn = sermonRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const date = page.locator('[name="publishDate"]');
      await expect(date).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(date).toHaveCount(0);
    });

    test("should delete sermon", async () => {
      const sermonRow = page.locator("tr").filter({ hasText: "Zebedee Test Sermon" });
      const editBtn = sermonRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.getByText("Zebedee Test Sermon");
      await expect(validatedDeletion).toHaveCount(0, { timeout: 10000 });
    });

    test("should add live URL", async () => {
      const addBtn = page.locator('[data-testid="add-sermon-button"]');
      await addBtn.click();
      const urlBtn = page.locator("li").getByText("Add Permanent Live URL");
      await urlBtn.click();
      const name = page.locator('[name="title"]');
      await name.fill("Zacchaeus Test Live URL");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedUrl = page.locator("td").getByText("Zacchaeus Test Live URL");
      await expect(validatedUrl).toHaveCount(1);
    });

    test("should edit live URL", async () => {
      const urlRow = page.locator("tr").filter({ hasText: "Zacchaeus Test Live URL" });
      const editBtn = urlRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const name = page.locator('[name="title"]');
      await expect(name).toHaveValue("Zacchaeus Test Live URL", { timeout: 10000 });
      await name.fill("Zebedee Test Live URL");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedUrl = page.locator("td").getByText("Zebedee Test Live URL");
      await expect(validatedUrl).toHaveCount(1);
    });

    test("should cancel editing live URL", async () => {
      const urlRow = page.locator("tr").filter({ hasText: "Zebedee Test Live URL" });
      const editBtn = urlRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const name = page.locator('[name="title"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should delete live URL", async () => {
      const urlRow = page.locator("tr").filter({ hasText: "Zebedee Test Live URL" });
      const editBtn = urlRow.locator('[data-testid^="edit-sermon-"]');
      await editBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.getByText("Zebedee Test Live URL");
      await expect(validatedDeletion).toHaveCount(0, { timeout: 10000 });
    });

  });

  test.describe.serial("Playlists", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSermons(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    const panel = () => page.locator('[data-testid="playlists-panel"]');
    const panelEditButton = () => panel().locator('[data-testid^="edit-playlist-"]').first();

    test("should add playlist", async () => {
      const addBtn = panel().locator('[data-testid="add-playlist-button"]');
      await addBtn.click();
      const name = page.locator('[name="title"]');
      await name.fill("Zacchaeus Test Playlist");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedPlaylist = page.locator("td").getByText("Zacchaeus Test Playlist");
      await expect(validatedPlaylist).toHaveCount(1);
    });

    test("should edit playlist", async () => {
      await panelEditButton().click();
      const name = page.locator('[name="title"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      await name.fill("Zebedee Test Playlist");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedPlaylist = page.locator("td").getByText("Zebedee Test Playlist");
      await expect(validatedPlaylist).toHaveCount(1);
    });

    test("should search for a playlist", async () => {
      // The playlist search field only renders once there are more than 5 playlists.
      const searchBar = panel().locator('[data-testid="playlist-search-input"]');
      if (await searchBar.count() > 0) await searchBar.fill("Zebedee Test Playlist");
      const validatedPlaylist = panel().locator("td").getByText("Zebedee Test Playlist");
      await expect(validatedPlaylist).toHaveCount(1);
    });

    test("should cancel editing playlist", async () => {
      await panelEditButton().click();
      const name = page.locator('[name="title"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should delete playlist", async () => {
      await panelEditButton().click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.getByText("Zebedee Test Playlist");
      await expect(validatedDeletion).toHaveCount(0, { timeout: 10000 });
    });

  });

  test.describe.serial("Live Stream Times", () => {
    // Live stream services share data — a retry would create duplicate
    // "Zacchaeus Test Service" rows and break subsequent assertions.
    test.describe.configure({ retries: 0 });

    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSermons(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test.beforeEach(async () => {
      const streamHomeBtn = (await siblingNav(page)).getByText("Live Stream Times");
      await streamHomeBtn.click();
    });

    // Target the test's own row: the seeded service can sort after it, and .last() then edited and deleted the seed.
    const serviceRow = (name: string) => page.locator("#servicesBox tbody tr", { hasText: name });

    // Issue #1432: the Stream page counts Minutes Before back from when the video starts, so the chip has to as well.
    test("chat open chip counts back from the video start", async () => {
      await page.locator('[data-testid="add-service-button"]').click();

      const chatBefore = page.locator('[name="chatBefore"]');
      await expect(chatBefore).toBeVisible({ timeout: 10000 });
      const earlyStart = page.locator('[name="earlyStart"]');
      const chatChip = page.locator(".MuiTextField-root", { has: chatBefore });

      // A new service is next Sunday at 9:00 AM with both values at 10.
      await expect(chatBefore).toHaveValue("10");
      await expect(earlyStart).toHaveValue("10");
      await expect(chatChip).toContainText("8:40 AM");

      await earlyStart.fill("");
      await expect(chatChip).toContainText("8:50 AM");

      await page.locator("button").getByText("Cancel").click();
      await expect(page.locator('[name="serviceLabel"]')).toHaveCount(0);
    });

    test("should add service", async () => {
      const addBtn = page.locator('[data-testid="add-service-button"]');
      await addBtn.click();
      const name = page.locator('[name="serviceLabel"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      await name.fill("Zacchaeus Test Service");
      const saveBtn = page.locator("button").getByText("Save");
      const post = page.waitForResponse(r => r.url().includes("/streamingServices") && r.request().method() === "POST", { timeout: 15000 });
      await saveBtn.click();
      await post;
      await expect(serviceRow("Zacchaeus Test Service")).toHaveCount(1, { timeout: 10000 });
    });

    test("should edit service", async () => {
      const editBtn = serviceRow("Zacchaeus Test Service").getByRole("button", { name: "Edit" });
      await editBtn.click();
      const name = page.locator('[name="serviceLabel"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      await name.fill("Zebedee Test Service");
      const saveBtn = page.locator("button").getByText("Save");
      await saveBtn.click();
      const validatedService = page.locator("td").getByText("Zebedee Test Service");
      await expect(validatedService).toHaveCount(1);
    });

    test("should cancel editing service", async () => {
      const editBtn = serviceRow("Zebedee Test Service").getByRole("button", { name: "Edit" });
      await editBtn.click();
      const name = page.locator('[name="serviceLabel"]');
      await expect(name).toBeVisible({ timeout: 10000 });
      const cancelBtn = page.locator("button").getByText("Cancel");
      await cancelBtn.click();
      await expect(name).toHaveCount(0);
    });

    test("should delete service", async () => {
      const editBtn = serviceRow("Zebedee Test Service").getByRole("button", { name: "Edit" });
      await editBtn.click();
      const deleteBtn = page.locator("button").getByText("Delete");
      await deleteBtn.click();
      await confirmDelete(page);
      const validatedDeletion = page.getByText("Zebedee Test Service");
      await expect(validatedDeletion).toHaveCount(0, { timeout: 10000 });
    });

    test("View Your Stream opens the church's public stream in a new tab", async () => {
      const link = page.getByTestId("view-stream-link");
      await expect(link).toHaveAttribute("target", "_blank");
      const href = new URL((await link.getAttribute("href"))!, page.url());
      expect(href.hostname.split(".")[0]).toBe("grace");
      expect(href.pathname).toBe("/stream");

      // Dev defaults to staging. Keep that navigation local, including the first request from the popup.
      const local = process.env.B1APP_URL ? new URL("/stream", process.env.B1APP_URL) : null;
      if (local) expect(local.hostname).toMatch(/^(grace\.localtest\.me|localhost|127\.0\.0\.1)$/);
      const context = page.context();
      await context.route(href.href, route => {
        if (!local) return route.fulfill({ contentType: "text/html", body: "<title>Local stream fixture</title>" });
        if (href.href === local.href) return route.continue();
        return route.fulfill({ status: 302, headers: { Location: local.href } });
      }, { times: 1 });
      const opened = page.waitForEvent("popup");
      await link.click();
      const stream = await opened;
      try {
        await expect(stream).toHaveURL(local?.href || href.href);
        if (local) await expect(stream.locator("#chatSend")).toBeVisible({ timeout: 30000 });
      } finally {
        await stream.close();
      }
    });

    test("should show settings tab with sidebar tabs section and view stream link", async () => {
      await expect(page.getByRole("link", { name: "View Your Stream" })).toBeVisible({ timeout: 10000 });
      await (await siblingNav(page)).getByText("Settings", { exact: true }).first().click();
      await expect(page.getByRole("heading", { name: "Content Tabs" })).toBeVisible({ timeout: 10000 });
    });

    test("content tabs: only external links are links, and tabs reorder with named arrows", async () => {
      await page.goto("/sermons/settings");
      await expect(page.getByRole("heading", { name: "Content Tabs" })).toBeVisible({ timeout: 10000 });
      // The seeded Chat tab has no URL; it used to be a link that reloaded the page.
      await expect(page.getByTestId("stream-tab-0")).toContainText("Chat");
      await expect(page.getByTestId("stream-tab-0").getByRole("link")).toHaveCount(0);

      await page.getByRole("button", { name: "Add", exact: true }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Tab Text").fill("Zacchaeus Notes");
      await dialog.getByTestId("tab-url-input").locator("input").fill("https://example.com/notes");
      await dialog.getByRole("button", { name: "Save Tab" }).click();
      await expect(dialog).toBeHidden({ timeout: 10000 });

      const added = page.getByTestId("stream-tab-1");
      await expect(added.getByRole("link", { name: /Zacchaeus Notes/ })).toHaveAttribute("target", "_blank");
      const moved = page.waitForResponse((r) => r.url().includes("/links") && r.request().method() === "POST");
      await added.getByRole("button", { name: "Move up" }).click();
      await moved;
      await expect(page.getByTestId("stream-tab-0")).toContainText("Zacchaeus Notes", { timeout: 10000 });
      await expect(page.getByTestId("stream-tab-0").getByRole("button", { name: "Move down" })).toBeVisible();

      await page.getByTestId("stream-tab-0").getByRole("button", { name: "Edit" }).click();
      await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
      await page.getByRole("dialog").filter({ hasText: "Delete Tab" }).getByRole("button", { name: "Delete" }).click();
      await expect(page.getByText("Zacchaeus Notes")).toHaveCount(0, { timeout: 10000 });
      await expect(page.getByTestId("stream-tab-0")).toContainText("Chat");
    });

  });

  test.describe.serial("Bulk Import", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSermons(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test.beforeEach(async () => {
      await navigateToSermons(page);
      await page.locator('[data-testid="add-sermon-button"]').click();
      await page.locator('[data-testid="bulk-import-menu-item"]').click();
      await expect(page).toHaveURL(/\/sermons\/bulk/, { timeout: 10000 });
    });

    test("should show YouTube and Vimeo source cards", async () => {
      await expect(page.locator('[data-testid="import-youtube-button"]')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="import-vimeo-button"]')).toBeVisible();
    });

    test("should open YouTube import form when YouTube card is selected", async () => {
      await page.locator('[data-testid="import-youtube-button"]').click();
      const channelInput = page.locator('[name="channelId"]');
      await expect(channelInput).toBeVisible({ timeout: 10000 });
      await expect(page.locator("button").getByText("Fetch")).toBeVisible();
    });

    test("should return to source selection via the header Back button", async () => {
      await page.locator('[data-testid="import-youtube-button"]').click();
      await expect(page.locator('[name="channelId"]')).toBeVisible({ timeout: 10000 });

      // "Back to Selection" became an icon-only AppIconButton in the page header.
      const backBtn = page.locator('button[aria-label="Back"]');
      await backBtn.click();

      await expect(page.locator('[data-testid="import-youtube-button"]')).toBeVisible({ timeout: 10000 });
      await expect(page.locator('[data-testid="import-vimeo-button"]')).toBeVisible();
    });

    test("should open Vimeo import form when Vimeo card is selected", async () => {
      await page.locator('[data-testid="import-vimeo-button"]').click();
      const channelInput = page.locator('[name="channelId"]');
      await expect(channelInput).toBeVisible({ timeout: 10000 });
      await expect(page.locator("button").getByText("Fetch")).toBeVisible();
    });

    test("a failed fetch says so instead of doing nothing", async () => {
      await page.route("**/sermons/vimeoImport/**", (route) => route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { message: "forbidden" } }) }));
      await page.locator('[data-testid="import-vimeo-button"]').click();
      await page.locator('[name="channelId"]').fill("no-such-channel");
      await page.getByRole("button", { name: "Fetch" }).click();
      await expect(page.getByText("Couldn't load videos. Check the channel ID and try again.")).toBeVisible({ timeout: 10000 });
      await page.unroute("**/sermons/vimeoImport/**");
    });

    test("imports only the checked videos into the chosen playlist", async () => {
      const videos = [
        { videoType: "youtube", videoData: "vid-one", title: "Zacchaeus Import One", duration: 60, thumbnail: "" },
        { videoType: "youtube", videoData: "vid-two", title: "Zacchaeus Import Two", duration: 60, thumbnail: "" }
      ];
      await page.route("**/sermons/youtubeImport/**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(videos) }));
      let posted: SermonInterface[] = [];
      await page.route("**/content/sermons", async (route) => {
        if (route.request().method() !== "POST") return route.continue();
        posted = route.request().postDataJSON();
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(posted) });
      });
      await page.locator('[data-testid="import-youtube-button"]').click();
      await page.locator('[name="channelId"]').fill("UCtest");
      await page.getByRole("button", { name: "Fetch" }).click();
      const row = page.locator("tr", { hasText: "Zacchaeus Import Two" });
      await expect(row).toBeVisible({ timeout: 10000 });

      await page.getByLabel("Import Into Playlist").click();
      await page.getByRole("option").first().click();
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await expect(page.getByText("Check at least one video to import.")).toBeVisible();
      expect(posted).toHaveLength(0);

      await row.locator('input[type="checkbox"]').check();
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await expect(page.locator('[data-testid="import-youtube-button"]')).toBeVisible({ timeout: 10000 });
      expect(posted.map((s) => s.title)).toEqual(["Zacchaeus Import Two"]);
      expect(posted[0].playlistId).toBeTruthy();
      await page.unroute("**/sermons/youtubeImport/**");
      await page.unroute("**/content/sermons");
    });

    test("Vimeo validates the playlist and saves the checked videos in selection order", async () => {
      const videos = ["First", "Second"].map((title, index) => ({ videoType: "vimeo", videoData: String(index + 1), title }));
      await page.route("**/sermons/vimeoImport/**", route => route.fulfill({ json: videos }));
      let posted: typeof videos = [];
      await page.route("**/content/sermons", route => {
        if (route.request().method() !== "POST") return route.continue();
        posted = route.request().postDataJSON();
        return route.fulfill({ json: posted });
      });
      try {
        await page.getByTestId("import-vimeo-button").click();
        await page.getByLabel("Vimeo Channel ID").fill("staffpicks");
        await page.getByRole("button", { name: "Fetch" }).click();
        for (const title of ["Second", "First"]) {
          await page.getByRole("row", { name: title }).getByRole("checkbox").check();
        }
        const save = page.getByRole("button", { name: "Import", exact: true });
        await save.click();
        await expect(page.getByText("Please select a playlist")).toBeVisible();
        expect(posted).toHaveLength(0);
        await page.getByLabel("Import Into Playlist").click();
        await page.getByRole("option").first().click();
        await save.click();
        await expect(page.getByTestId("import-vimeo-button")).toBeVisible();
        expect(posted.map(sermon => sermon.videoData)).toEqual(["2", "1"]);
      } finally {
        await page.unroute("**/sermons/vimeoImport/**");
        await page.unroute("**/content/sermons");
      }
    });

    test("imports only new podcast episodes into the chosen playlist", async () => {
      const feed = {
        title: "Zacchaeus Cast",
        image: "",
        episodes: [
          { guid: "ep-1", title: "Zacchaeus Episode One", pubDate: "2025-11-02T00:00:00.000Z", description: "d", audioUrl: "https://example.com/one.mp3", audioType: "audio/mpeg", duration: 1200, image: "" },
          { guid: "ep-2", title: "Zacchaeus Episode Two", pubDate: "2025-11-09T00:00:00.000Z", description: "d", audioUrl: "https://example.com/two.mp3", audioType: "audio/mpeg", duration: 1300, image: "https://example.com/two.jpg" }
        ]
      };
      await page.route("**/podcast/feed**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(feed) }));
      let posted: (Omit<SermonInterface, "publishDate"> & { publishDate: string })[] = [];
      await page.route("**/content/sermons", async (route) => {
        if (route.request().method() === "GET") {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([{ id: "s1", title: "Zacchaeus Episode One", audioUrl: "https://example.com/one.mp3" }]) });
        }
        posted = route.request().postDataJSON();
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(posted) });
      });

      await expect(page.locator('[data-testid="import-podcast-button"]')).toBeVisible({ timeout: 10000 });
      await page.locator('[data-testid="import-podcast-button"]').click();
      await page.locator('[data-testid="podcast-feed-url-input"] input').fill("https://anchor.fm/s/zacchaeus/podcast/rss");
      await page.getByRole("button", { name: "Fetch" }).click();
      await expect(page.getByText("Zacchaeus Cast")).toBeVisible({ timeout: 10000 });

      const oldRow = page.locator("tr", { hasText: "Zacchaeus Episode One" });
      await expect(oldRow).toContainText("Already imported");
      await expect(oldRow.locator('input[type="checkbox"]')).toBeDisabled();
      await expect(page.locator("tr", { hasText: "Zacchaeus Episode Two" }).locator('input[type="checkbox"]')).toBeChecked();

      await page.getByLabel("Import Into Playlist").click();
      await page.getByRole("option").first().click();
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await expect(page.locator('[data-testid="import-podcast-button"]')).toBeVisible({ timeout: 10000 });

      expect(posted).toHaveLength(1);
      expect(posted[0].audioUrl).toBe("https://example.com/two.mp3");
      expect(posted[0].title).toBe("Zacchaeus Episode Two");
      expect(posted[0].duration).toBe(1300);
      expect(posted[0].thumbnail).toBe("https://example.com/two.jpg");
      expect(new Date(posted[0].publishDate).toISOString()).toBe("2025-11-09T00:00:00.000Z");
      expect(posted[0].playlistId).toBeTruthy();
      expect(posted[0].churchId).toBeTruthy();
      expect(posted[0].videoType).toBe("");
      await page.unroute("**/podcast/feed**");
      await page.unroute("**/content/sermons");
    });
  });

  // Edge-case extensions: provider validation + live-stream config gaps from
  // .notes/B1Admin-test-coverage-gaps.md §3 (sermons row).
  test.describe.serial("Sermon edit — video provider details", () => {
    let page: Page;

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
      page = await context.newPage();
      await login(page);
      await navigateToSermons(page);
    });

    test.afterAll(async () => {
      await page?.context().close();
    });

    test("opens a fresh sermon and exposes the video provider dropdown", async () => {
      const addBtn = page.locator('[data-testid="add-sermon-button"]');
      await addBtn.click();
      const openSermonOption = page.locator("li").getByText("Add Sermon");
      if (await openSermonOption.isVisible().catch(() => false)) {
        await openSermonOption.click();
      }
      await expect(page.locator('[data-testid="video-provider-select"]')).toBeVisible({ timeout: 10000 });
    });

    test("video provider dropdown exposes YouTube / Vimeo / Facebook / Custom", async () => {
      // The drawer is still open from the previous test (serial chain). If the runtime
      // reset between tests, re-open it.
      let providerSel = page.locator('[data-testid="video-provider-select"]');
      if (!(await providerSel.isVisible().catch(() => false))) {
        await page.locator('[data-testid="add-sermon-button"]').click();
        const openSermonOption = page.locator("li").getByText("Add Sermon");
        if (await openSermonOption.isVisible().catch(() => false)) await openSermonOption.click();
        providerSel = page.locator('[data-testid="video-provider-select"]');
      }
      await providerSel.click();
      for (const option of ["YouTube", "Vimeo", "Facebook"]) {
        await expect(page.locator('li[role="option"]', { hasText: new RegExp(`^${option}\\b`) })).toBeVisible({ timeout: 10000 });
      }
      await expect(page.locator('li[role="option"]', { hasText: /Custom/i })).toBeVisible();
      await page.keyboard.press("Escape");
    });

    test("switching provider to Vimeo updates the video ID input label", async () => {
      let providerSel = page.locator('[data-testid="video-provider-select"]');
      if (!(await providerSel.isVisible().catch(() => false))) {
        await page.locator('[data-testid="add-sermon-button"]').click();
        const openSermonOption = page.locator("li").getByText("Add Sermon");
        if (await openSermonOption.isVisible().catch(() => false)) await openSermonOption.click();
        providerSel = page.locator('[data-testid="video-provider-select"]');
      }
      await providerSel.click();
      await page.locator('li[role="option"]', { hasText: /^Vimeo/ }).click();
      await expect(page.locator('[data-testid="fetch-vimeo-button"]')).toBeVisible({ timeout: 10000 });
      // Cancel out so we don't pollute later tests.
      await page.locator("button").getByText("Cancel").first().click().catch(() => { });
    });

    test("publish date input is present on a new sermon", async () => {
      const addBtn = page.locator('[data-testid="add-sermon-button"]');
      await addBtn.click();
      const openSermonOption = page.locator("li").getByText("Add Sermon");
      if (await openSermonOption.isVisible().catch(() => false)) {
        await openSermonOption.click();
      }
      await expect(page.locator('[data-testid="publish-date-input"]')).toBeVisible({ timeout: 10000 });
      await page.locator("button").getByText("Cancel").first().click().catch(() => { });
    });

    test("Fetch explains when the video's details can't be loaded", async () => {
      await page.route("**/sermons/lookup**", (route) => route.fulfill({ status: 403, contentType: "application/json", body: JSON.stringify({ error: { message: "forbidden" } }) }));
      await page.locator('[data-testid="add-sermon-button"]').click();
      await page.locator("li").getByText("Add Sermon").click();
      await page.locator('[data-testid="video-data-input"] input').fill("notARealId");
      await page.locator('[data-testid="fetch-youtube-button"]').click();
      await expect(page.getByText("Couldn't fetch that video's details. Check the ID, or fill them in yourself.")).toBeVisible({ timeout: 10000 });
      await page.unroute("**/sermons/lookup**");

      await page.locator('[data-testid="add-to-playlist-link"]').click();
      await expect(page.locator('[data-testid="add-to-playlist-button"]')).toHaveText("Add");
      await page.locator("button").getByText("Cancel").first().click();
    });
  });
});

plainTest("bulk deletes selected sermons with and without a playlist and retries failures", async ({ page, request }) => {
  const api = new URL(process.env.API_BASE || "http://localhost:8084");
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(api.hostname);
  const loginResponse = await request.post(new URL("/membership/users/login", api).href, { data: { email: "demo@b1.church", password: "password" } });
  await expect(loginResponse).toBeOK();
  const { userChurches }: { userChurches: LoginUserChurchInterface[] } = await loginResponse.json();
  const demoChurch = userChurches.find(({ church }) => church.id === "CHU00000001")!;
  const churchId = demoChurch.church.id;
  const contentApi = new URL("/content/", api).href;
  const auth = { headers: { Authorization: "Bearer " + (demoChurch.apis?.find(({ keyName }) => keyName === "ContentApi")?.jwt || demoChurch.jwt) } };
  const marker = `Bulk Delete ${Date.now()}`;
  const playlistTitle = `${marker} Series`;
  const inPlaylist = `${marker} Playlist Sermon`;
  const standalone = `${marker} Standalone Sermon`;
  const unchecked = `${marker} Unchecked Sermon`;
  const permanent = `${marker} Permanent Live URL`;
  const playlistResponse = await request.post(contentApi + "playlists", { ...auth, data: [{ churchId, title: playlistTitle }] });
  await expect(playlistResponse).toBeOK();
  const [{ id: playlistId }]: { id: string }[] = await playlistResponse.json();
  let sermons: { id: string; title: string }[] = [];

  try {
    const sermonResponse = await request.post(contentApi + "sermons", {
      ...auth,
      data: [
        { churchId, title: inPlaylist, playlistId, permanentUrl: false },
        { churchId, title: standalone, permanentUrl: false },
        { churchId, title: unchecked, playlistId, permanentUrl: false },
        { churchId, title: permanent, permanentUrl: true }
      ]
    });
    await expect(sermonResponse).toBeOK();
    sermons = await sermonResponse.json();
    const playlistSermonId = sermons.find(({ title }) => title === inPlaylist)!.id;
    const standaloneId = sermons.find(({ title }) => title === standalone)!.id;
    const deleteRequests: string[] = [];
    let failStandaloneDelete = true;
    await page.route(contentApi + "sermons/*", async (route) => {
      if (route.request().method() !== "DELETE") return route.continue();
      const id = new URL(route.request().url()).pathname.split("/").pop()!;
      deleteRequests.push(id);
      if (id === standaloneId && failStandaloneDelete) return route.fulfill({ status: 403, json: { error: "Test delete failure" } });
      await route.continue();
    });

    await login(page);
    await navigateToSermons(page);
    const search = page.getByTestId("sermon-search-input");
    const selectAll = page.getByRole("checkbox", { name: "Select all visible sermons" });
    const deleteSelected = page.getByRole("button", { name: /^Delete Selected/ });
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });
    const dialog = page.getByRole("dialog");

    await search.fill(playlistTitle);
    await expect(row(inPlaylist)).toBeVisible();
    await selectAll.check();
    await expect(deleteSelected).toHaveText("Delete Selected (2)");
    await search.fill("No Playlist");
    await expect(deleteSelected).toBeHidden();
    await expect(row(standalone)).toBeVisible();
    await expect(row(permanent)).toBeVisible();
    await expect(row(permanent).getByRole("checkbox")).toHaveCount(0);

    await search.fill(marker);
    await row(inPlaylist).getByRole("checkbox").check();
    await row(standalone).getByRole("checkbox").check();
    await deleteSelected.click();
    await expect(dialog.getByText("Delete the 2 selected sermons? This cannot be undone.")).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    expect(deleteRequests).toEqual([]);
    await expect(deleteSelected).toHaveText("Delete Selected (2)");

    await deleteSelected.click();
    await confirmDelete(page);
    await expect(page.getByText("Some sermons could not be deleted. Please try again.")).toBeVisible();
    await expect(row(inPlaylist)).toHaveCount(0);
    await expect(row(standalone).getByRole("checkbox")).toBeChecked();
    expect([...deleteRequests].sort()).toEqual([playlistSermonId, standaloneId].sort());

    failStandaloneDelete = false;
    await deleteSelected.click();
    await confirmDelete(page);
    await expect(row(standalone)).toHaveCount(0);
    expect(deleteRequests.slice(2)).toEqual([standaloneId]);

    await page.reload();
    await expect(row(unchecked)).toBeVisible();
    await expect(row(permanent)).toBeVisible();
    await expect(row(inPlaylist)).toHaveCount(0);
    await expect(row(standalone)).toHaveCount(0);
    await expect(page.getByTestId("playlists-panel").getByText(playlistTitle)).toBeVisible();
  } finally {
    for (const { id } of sermons) await request.delete(contentApi + "sermons/" + id, auth);
    await request.delete(contentApi + "playlists/" + playlistId, auth);
  }
});

plainTest("moves selected sermons into a playlist and back out with No Playlist", async ({ page, request }) => {
  const api = new URL(process.env.API_BASE || "http://localhost:8084");
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(api.hostname);
  const loginResponse = await request.post(new URL("/membership/users/login", api).href, { data: { email: "demo@b1.church", password: "password" } });
  await expect(loginResponse).toBeOK();
  const { userChurches }: { userChurches: LoginUserChurchInterface[] } = await loginResponse.json();
  const demoChurch = userChurches.find(({ church }) => church.id === "CHU00000001")!;
  const churchId = demoChurch.church.id;
  const contentApi = new URL("/content/", api).href;
  const auth = { headers: { Authorization: "Bearer " + (demoChurch.apis?.find(({ keyName }) => keyName === "ContentApi")?.jwt || demoChurch.jwt) } };
  const marker = `Bulk Move ${Date.now()}`;
  const playlistTitle = `${marker} Series`;
  const inPlaylist = `${marker} Playlist Sermon`;
  const standalone = `${marker} Standalone Sermon`;
  const playlistResponse = await request.post(contentApi + "playlists", { ...auth, data: [{ churchId, title: playlistTitle }] });
  await expect(playlistResponse).toBeOK();
  const [{ id: playlistId }]: { id: string }[] = await playlistResponse.json();
  let sermons: { id: string; title: string }[] = [];

  try {
    const sermonResponse = await request.post(contentApi + "sermons", {
      ...auth,
      data: [
        { churchId, title: inPlaylist, playlistId, permanentUrl: false, videoType: "youtube", videoData: "abc123", duration: 3600 },
        { churchId, title: standalone, permanentUrl: false, videoType: "youtube", videoData: "def456", duration: 3600 }
      ]
    });
    await expect(sermonResponse).toBeOK();
    sermons = await sermonResponse.json();

    await login(page);
    await navigateToSermons(page);
    const search = page.getByTestId("sermon-search-input");
    const moveSelected = page.getByRole("button", { name: /^Move to Playlist/ });
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });

    await search.fill(marker);
    await expect(row(standalone)).toContainText("No Playlist");
    await row(inPlaylist).getByRole("checkbox").check();
    await row(standalone).getByRole("checkbox").check();
    await expect(moveSelected).toHaveText("Move to Playlist (2)");
    await moveSelected.click();
    await expect(page.getByRole("menuitem", { name: "No Playlist" })).toBeVisible();
    await page.getByRole("menuitem", { name: playlistTitle }).click();
    await expect(page.getByText(`Moved 2 sermons to ${playlistTitle}`)).toBeVisible();
    await expect(row(standalone)).toContainText(playlistTitle);
    await expect(row(inPlaylist)).toContainText(playlistTitle);
    await expect(row(standalone).getByRole("checkbox")).not.toBeChecked();
    await expect(moveSelected).toBeHidden();

    await row(inPlaylist).getByRole("checkbox").check();
    await row(standalone).getByRole("checkbox").check();
    await moveSelected.click();
    await page.getByRole("menuitem", { name: "No Playlist" }).click();
    await expect(page.getByText("Moved 2 sermons to No Playlist")).toBeVisible();
    await expect(row(inPlaylist)).toContainText("No Playlist");
    await expect(row(standalone)).toContainText("No Playlist");

    await page.reload();
    await search.fill(marker);
    await expect(row(inPlaylist)).toContainText("No Playlist");
    await expect(row(standalone)).toContainText("No Playlist");
    const saved: { id: string; videoData: string }[] = await (await request.get(contentApi + "sermons", auth)).json();
    expect(saved.find(({ id }) => id === sermons.find(({ title }) => title === inPlaylist)!.id)?.videoData).toBe("abc123");
  } finally {
    for (const { id } of sermons) await request.delete(contentApi + "sermons/" + id, auth);
    await request.delete(contentApi + "playlists/" + playlistId, auth);
  }
});

// Without Streaming Services / Edit, every Sermons page explains why instead of rendering blank.
plainTest.describe("Sermons pages without streaming permission", () => {
  plainTest.use({ storageState: { cookies: [], origins: [] } });

  plainTest("Live Stream Times, Settings and Bulk Import show a permission message", async ({ page }) => {
    await loginAsVolunteer(page);
    for (const path of ["/sermons", "/sermons/times", "/sermons/settings", "/sermons/bulk"]) {
      await page.goto(path);
      await expect(page.getByText("You don't have permission to view this page.")).toBeVisible({ timeout: 15000 });
    }
  });
});

plainTest("clicking a playlist name shows only that playlist's sermons, and the chip or a second click shows them all again", async ({ page, request }) => {
  const api = new URL(process.env.API_BASE || "http://localhost:8084");
  expect(["localhost", "127.0.0.1", "[::1]"]).toContain(api.hostname);
  const loginResponse = await request.post(new URL("/membership/users/login", api).href, { data: { email: "demo@b1.church", password: "password" } });
  await expect(loginResponse).toBeOK();
  const { userChurches }: { userChurches: LoginUserChurchInterface[] } = await loginResponse.json();
  const demoChurch = userChurches.find(({ church }) => church.id === "CHU00000001")!;
  const churchId = demoChurch.church.id;
  const contentApi = new URL("/content/", api).href;
  const auth = { headers: { Authorization: "Bearer " + (demoChurch.apis?.find(({ keyName }) => keyName === "ContentApi")?.jwt || demoChurch.jwt) } };
  const marker = `Playlist Filter ${Date.now()}`;
  const romans = `${marker} Romans`;
  const advent = `${marker} Advent`;
  const playlistResponse = await request.post(contentApi + "playlists", { ...auth, data: [{ churchId, title: romans }, { churchId, title: advent }] });
  await expect(playlistResponse).toBeOK();
  const playlists: { id: string; title: string }[] = await playlistResponse.json();
  const romansId = playlists.find(({ title }) => title === romans)!.id;
  const adventId = playlists.find(({ title }) => title === advent)!.id;
  let sermons: { id: string; title: string }[] = [];

  try {
    const sermonResponse = await request.post(contentApi + "sermons", {
      ...auth,
      data: [
        { churchId, title: `${marker} Romans Week 1`, playlistId: romansId, permanentUrl: false },
        { churchId, title: `${marker} Romans Week 2`, playlistId: romansId, permanentUrl: false },
        { churchId, title: `${marker} Advent Week 1`, playlistId: adventId, permanentUrl: false },
        { churchId, title: `${marker} Standalone`, permanentUrl: false }
      ]
    });
    await expect(sermonResponse).toBeOK();
    sermons = await sermonResponse.json();

    await login(page);
    await navigateToSermons(page);
    const row = (title: string) => page.getByRole("row").filter({ hasText: title });
    const panel = page.getByTestId("playlists-panel");
    const chip = page.getByTestId("playlist-filter-chip");
    const selectAll = page.getByRole("checkbox", { name: "Select all visible sermons" });
    await expect(row(`${marker} Standalone`)).toBeVisible();
    const total = Number((await page.getByText(/^\d+ of \d+ sermons$/).textContent())!.split(" of ")[1].split(" ")[0]);

    await panel.getByRole("button", { name: romans, exact: true }).click();
    await expect(panel.getByRole("button", { name: romans, exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(chip).toContainText(romans);
    await expect(row(`${marker} Romans Week 1`)).toBeVisible();
    await expect(row(`${marker} Romans Week 2`)).toBeVisible();
    await expect(row(`${marker} Advent Week 1`)).toHaveCount(0);
    await expect(row(`${marker} Standalone`)).toHaveCount(0);
    await expect(page.getByText(new RegExp(`^2 of ${total} sermons$`))).toBeVisible();
    await selectAll.check();
    await expect(page.getByRole("button", { name: /^Delete Selected/ })).toHaveText("Delete Selected (2)");

    await panel.getByRole("button", { name: advent, exact: true }).click();
    await expect(chip).toContainText(advent);
    await expect(page.getByRole("button", { name: /^Delete Selected/ })).toBeHidden();
    await expect(row(`${marker} Advent Week 1`)).toBeVisible();
    await expect(row(`${marker} Romans Week 1`)).toHaveCount(0);
    await expect(panel.getByRole("button", { name: romans, exact: true })).toHaveAttribute("aria-pressed", "false");

    await chip.click();
    await expect(chip).toBeHidden();
    await expect(row(`${marker} Romans Week 1`)).toBeVisible();
    await expect(row(`${marker} Standalone`)).toBeVisible();
    await expect(page.getByText(new RegExp(`^${total} of ${total} sermons$`))).toBeVisible();

    await panel.getByRole("button", { name: advent, exact: true }).click();
    await expect(row(`${marker} Romans Week 1`)).toHaveCount(0);
    await panel.getByRole("button", { name: advent, exact: true }).click();
    await expect(chip).toBeHidden();
    await expect(row(`${marker} Romans Week 1`)).toBeVisible();

    // On a phone the Playlists card comes before the sermon list (#1717).
    await page.setViewportSize({ width: 390, height: 844 });
    const panelBox = await panel.boundingBox();
    const searchBox = await page.getByTestId("sermon-search-input").boundingBox();
    expect(panelBox!.y).toBeLessThan(searchBox!.y);
  } finally {
    for (const { id } of sermons) await request.delete(contentApi + "sermons/" + id, auth);
    for (const { id } of playlists) await request.delete(contentApi + "playlists/" + id, auth);
  }
});
