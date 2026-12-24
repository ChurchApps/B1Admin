import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { navigateTo, openPrimaryNav } from "./helpers/navigation";

// Primary sections plus one representative secondary route per menu.
// The area suites exercise the remaining destinations.
test.describe("Primary Navigation", () => {
  test("opens Sunday", async ({ page }) => {
    await navigateTo(page, "dashboard");
    await expect(page).toHaveURL(/\/dashboard|\/$/);
    await expect(page.getByTestId("sunday-home")).toBeVisible();
  });

  test("opens People", async ({ page }) => {
    await navigateTo(page, "people");
    await expect(page).toHaveURL(/\/people/);
  });

  test("opens Donations", async ({ page }) => {
    await navigateTo(page, "donations");
    await expect(page).toHaveURL(/\/donations/);
  });

  test("opens Serving", async ({ page }) => {
    await navigateTo(page, "serving");
    await expect(page).toHaveURL(/\/serving/);
  });

  test("opens Sermons", async ({ page }) => {
    await navigateTo(page, "sermons");
    await expect(page).toHaveURL(/\/sermons/);
  });

  test("opens Website (Pages)", async ({ page }) => {
    await navigateTo(page, "website");
    await expect(page).toHaveURL(/\/site\/pages/);
  });

  test("opens Mobile", async ({ page }) => {
    await navigateTo(page, "mobile");
    await expect(page).toHaveURL(/\/mobile/);
  });

  test("opens Settings", async ({ page }) => {
    await navigateTo(page, "settings");
    await expect(page).toHaveURL(/\/settings/);
  });

  test("main menu opens", async ({ page }) => {
    await openPrimaryNav(page);
    await expect(page.getByTestId("command-palette").locator(".om-hit").first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe("Secondary Navigation", () => {
  test("opens Groups via People", async ({ page }) => {
    await navigateTo(page, "groups");
    await expect(page).toHaveURL(/\/groups/);
  });

  test("opens Calendars via Website", async ({ page }) => {
    await navigateTo(page, "calendars");
    await expect(page).toHaveURL(/\/calendars/);
  });

  test("opens Songs via Serving", async ({ page }) => {
    await navigateTo(page, "songs");
    await expect(page).toHaveURL(/\/serving\/songs/);
  });

  test("opens Blocks via Website", async ({ page }) => {
    await navigateTo(page, "blocks");
    await expect(page).toHaveURL(/\/site\/blocks/);
  });

  test("opens Batches via Donations", async ({ page }) => {
    await navigateTo(page, "batches");
    await expect(page).toHaveURL(/\/donations\/batches/);
  });

  test("opens Live Stream Times via Sermons", async ({ page }) => {
    await navigateTo(page, "liveStreamTimes");
    await expect(page).toHaveURL(/\/sermons\/times/);
  });

  test("opens Labels via Mobile", async ({ page }) => {
    await navigateTo(page, "labels");
    await expect(page).toHaveURL(/\/mobile\/checkin\/labels/);
  });
});
