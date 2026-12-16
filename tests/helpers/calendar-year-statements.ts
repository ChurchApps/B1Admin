import { loggedInTest, expect } from "./test-fixtures";

// The settings suite changes the demo church to a July year in parallel. These
// cases need January–December so their headings and March gifts stay together.
export const calendarYearTest = loggedInTest.extend({
  page: async ({ page }, use) => {
    await page.route("**/membership/settings/public/CHU00000001", async route => {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.fulfill({ response, json: { ...await response.json(), statementYearStartMonth: "1" } });
    });
    await use(page);
    // Opening Giving settings can trigger a final settings fetch during teardown.
    await page.unrouteAll({ behavior: "wait" });
  }
});

export { expect };
