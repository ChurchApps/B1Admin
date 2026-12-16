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

for (const ownProfile of [true, false]) {
  test(ownProfile ? "login maps my previous church profile to the selected church" : "login keeps a link to someone else's profile", async ({ page }) => {
    const previousId = "OLD00000001";
    const requestedId = ownProfile ? previousId : "PER00000042";
    let currentId: string;
    await page.route("**/membership/users/login", async route => {
      const response = await route.fetch();
      const body = await response.json();
      const fixture = body.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001");
      currentId = fixture.person.id;
      const previous = { church: { id: "OLD00000002", name: "Previous Church" }, person: { id: previousId } };
      await route.fulfill({ response, json: { ...body, userChurches: [previous, { ...fixture, church: { ...fixture.church, name: "Selected Church" } }] } });
    });
    const reads: string[] = [];
    await page.route("**/membership/people/*", async route => {
      const id = new URL(route.request().url()).pathname.split("/").pop()!;
      reads.push(id);
      if (id === previousId || id === "PER00000042") return route.fulfill({ json: { id, name: { display: "Example Person" } } });
      return route.continue();
    });
    await page.goto("/people/" + requestedId);
    await page.locator('input[type="email"]').fill("demo@b1.church");
    await page.locator('input[type="password"]').fill("password");
    await page.locator('input[type="password"]').press("Enter");
    const dialog = page.getByRole("dialog");
    await dialog.getByText("Previous Church", { exact: true }).waitFor();
    await dialog.getByText("Selected Church", { exact: true }).click();
    await expect(page).toHaveURL(new RegExp("/people/" + (ownProfile ? currentId! : requestedId) + "$"));
    expect(reads).not.toContain(previousId);
  });
}

test("picker and switch request the selected church using the saved user session", async ({ page }) => {
  const fixtureId = "CHU00000001";
  const otherId = "OLD00000002";
  const requested: string[] = [];
  let joins = 0;
  await page.route("**/membership/churches/select", route => {
    joins++;
    return route.abort();
  });
  await page.route("**/membership/users/login", async route => {
    const data = route.request().postDataJSON();
    expect(data.churchMode).toBe("selected");
    if (requested.length) expect(!!data.jwt && !data.password).toBeTruthy();
    requested.push(data.churchId || "");
    // Model a second listing without creating a church or minting a token for it.
    const response = await route.fetch({ postData: { ...data, churchId: fixtureId } });
    const body = await response.json();
    const fixture = body.userChurches.find((uc: { church: { id: string } }) => uc.church.id === fixtureId);
    const entry = { church: { ...fixture.church, name: "First Church" }, person: { id: fixture.person.id }, apis: [], deferred: true };
    const other = { church: { id: otherId, name: "Second Church" }, person: { id: "" }, apis: [], deferred: true };
    const first = data.churchId === fixtureId ? { ...fixture, church: entry.church } : entry;
    await route.fulfill({ response, json: { ...body, userChurches: data.churchId === otherId ? [entry] : [first, other] } });
  });
  await page.goto("/login");
  await page.locator('input[type="email"]').fill("demo@b1.church");
  await page.locator('input[type="password"]').fill("password");
  await page.locator('input[type="password"]').press("Enter");
  await page.getByRole("dialog").getByText("First Church", { exact: true }).click();
  await page.locator("#user-menu-button").click();
  await page.getByText("Switch Church", { exact: true }).click();
  await page.getByText("Second Church", { exact: true }).click();
  // A revoked link at switch time must return to the picker and never auto-join.
  await expect(page.getByRole("dialog").getByText("First Church", { exact: true })).toBeVisible();
  expect(requested).toEqual(["", fixtureId, otherId]);
  expect(joins).toBe(0);
});
