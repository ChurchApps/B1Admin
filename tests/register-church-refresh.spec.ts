import { test, expect } from "@playwright/test";

test.use({ storageState: { cookies: [], origins: [] } });

for (const delayed of [false, true]) {
  test("church registration reaches the selected church" + (delayed ? " after a retry without creating a duplicate" : ""), async ({ page }) => {
    // Hide the fixture church until the refresh. Never register a real church or claim a person.
    let logins = 0;
    let saves = 0;
    let fixture: { church: { id: string; name: string } };
    await page.route("**/membership/users/login", async route => {
      const response = await route.fetch();
      const body = await response.json();
      fixture = body.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001");
      expect(fixture).toBeTruthy();
      logins++;
      await route.fulfill({ response, json: { ...body, userChurches: logins <= (delayed ? 2 : 1) ? [] : [fixture] } });
    });
    await page.route("**/membership/churches/search", route => route.fulfill({ json: [] }));
    await page.route("**/membership/churches/add", route => {
      saves++;
      return route.fulfill({ json: fixture.church });
    });
    await page.route("**/membership/churches/select", route => route.fulfill({ json: fixture }));
    await page.route("**/membership/people/claim/*", route => route.fulfill({ json: {} }));
    page.on("dialog", dialog => dialog.accept());
    await page.goto("/login");
    await page.locator('input[type="email"]').fill("demo@b1.church");
    await page.locator('input[type="password"]').fill("password");
    await page.locator('input[type="password"]').press("Enter");
    const dialog = page.getByRole("dialog");
    const search = dialog.locator('input[name="searchText"]');
    await search.fill("Example Church");
    await search.press("Enter");
    await dialog.getByRole("button", { name: /register a new church/i }).click();
    for (const [key, value] of Object.entries({ address1: "1 Demo Way", city: "Example", state: "TX", zip: "75001", country: "US" })) {
      await dialog.locator('input[name="' + key + '"]').fill(value);
    }
    const save = dialog.getByRole("button", { name: /save/i });
    await save.click();
    if (delayed) {
      await expect.poll(() => logins).toBe(2);
      await save.click();
    }
    await expect(dialog).toBeHidden({ timeout: 15000 });
    await expect(page.getByTestId("command-palette-open")).toBeVisible({ timeout: 15000 });
    expect(saves).toEqual(1);
    expect(logins).toEqual(delayed ? 3 : 2);
  });
}
