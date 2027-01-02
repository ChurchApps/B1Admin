import { loggedInTest as test, expect } from "./helpers/test-fixtures";
import { API, demoAuth } from "./helpers/demo-api";

const DESCRIPTION = "We meet on Tuesdays in the library.";

test("editing a group again in the same tab keeps its description", async ({ page, request }) => {
  const auth = await demoAuth(request);
  const name = `Description Keep ${Date.now().toString().slice(-7)}`;
  const created = await request.post(`${API}/membership/groups`, { ...auth, data: [{ name, categoryName: "Test", tags: "standard", about: DESCRIPTION }] });
  expect(created.ok()).toBeTruthy();
  const [group] = await created.json();

  try {
    await page.goto(`/groups/${group.id}`);
    const description = page.locator("#groupDetailsBox .editor-input[contenteditable=true]");

    // The first open downloads the editor; later opens mount it straight away.
    await page.getByTestId("edit-group-button").click();
    await expect(description).toHaveText(DESCRIPTION, { timeout: 15000 });
    await page.locator("#groupDetailsBox").getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(description).toHaveCount(0);

    await page.getByTestId("edit-group-button").click();
    await expect(description).toBeVisible({ timeout: 15000 });
    await page.locator('#groupDetailsBox input[name="name"]').fill(`${name} Renamed`);
    const saved = page.waitForResponse((r) => r.url().endsWith("/membership/groups") && r.request().method() === "POST");
    await page.locator("#groupDetailsBox").getByRole("button", { name: "Save", exact: true }).click();
    expect((await saved).ok()).toBeTruthy();

    const stored = await (await request.get(`${API}/membership/groups/${group.id}`, auth)).json();
    expect(stored.name).toBe(`${name} Renamed`);
    expect(stored.about).toBe(DESCRIPTION);
  } finally {
    await request.delete(`${API}/membership/groups/${group.id}`, auth);
  }
});
