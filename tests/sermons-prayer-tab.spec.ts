import { request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

const API = process.env.API_BASE || "http://localhost:8084";

// Prayer is no longer offered as a stream tab. One saved earlier still opens, and can be changed or deleted.
test("Prayer is not offered for a new tab, and a saved one still opens", async ({ page }) => {
  const ctx = await request.newContext();
  const login = await (await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
  const jwt = login.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001").jwt;
  const auth = { headers: { Authorization: "Bearer " + jwt } };
  const saved = await (await ctx.post(`${API}/content/links`, { ...auth, data: [{ category: "streamingTab", linkType: "prayer", text: "Old Prayer Tab", icon: "favorite", url: "", linkData: "", sort: 90 }] })).json();
  try {
    await page.goto("/sermons/settings");
    const row = page.locator('[data-testid^="stream-tab-"]').filter({ hasText: "Old Prayer Tab" });
    await row.getByRole("button", { name: "Edit" }).click({ timeout: 20000 });
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("combobox")).toContainText("Prayer");
    await dialog.getByRole("button", { name: "Cancel" }).click();

    await page.getByRole("button", { name: "Add", exact: true }).click();
    await dialog.getByRole("combobox").click();
    await expect(page.getByRole("option", { name: "Chat" })).toBeVisible();
    await expect(page.getByRole("option", { name: "Prayer" })).toHaveCount(0);
  } finally {
    await ctx.delete(`${API}/content/links/${saved[0].id}`, auth);
    await ctx.dispose();
  }
});
