import { request, type APIRequestContext } from "@playwright/test";
import { siteTest as test, expect } from "./helpers/test-fixtures";

// A church that has never saved an Appearance gets the Api's default style back (no id).
// Starting from a template must theme the site with the template's colors and fonts then,
// and must not claim the church's "current" colors will be kept.
const API = process.env.API_BASE || "http://localhost:8084";
const SITE_NAME = "Template Theme";
const SITE_SUBDOMAIN = "templatetheme";

let api: APIRequestContext;
let auth: { headers: Record<string, string> };
type Style = { id?: string; siteId?: string; palette?: string; fonts?: string };
let originalStyles: Style | null = null;

async function deleteTestSite() {
  const sites = await (await api.get(`${API}/membership/sites`, auth)).json();
  for (const s of (Array.isArray(sites) ? sites : []).filter((s: { id: string; subDomain: string }) => s.subDomain === SITE_SUBDOMAIN)) {
    const styles = await (await api.get(`${API}/content/globalStyles?siteId=${s.id}`, auth)).json();
    if (styles?.id && styles.siteId === s.id) await api.delete(`${API}/content/globalStyles/${styles.id}`, auth);
    await api.delete(`${API}/membership/sites/${s.id}`, auth);
  }
}

test.describe("Start From a Template on a site with no saved appearance", () => {
  test.describe.configure({ retries: 0 });

  test.beforeAll(async () => {
    api = await request.newContext();
    const loginBody = await (await api.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
    const uc = (loginBody.userChurches || []).find((c: { church?: { id: string } }) => c.church?.id === "CHU00000001") || loginBody.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc?.jwt } };
    await deleteTestSite();
    // Clear the church's saved appearance so it looks like a brand new church.
    const styles = await (await api.get(`${API}/content/globalStyles`, auth)).json();
    originalStyles = styles?.id ? styles : null;
    if (originalStyles) await api.delete(`${API}/content/globalStyles/${originalStyles.id}`, auth);
    await api.post(`${API}/membership/sites`, { ...auth, data: [{ name: SITE_NAME, subDomain: SITE_SUBDOMAIN }] });
  });

  test.afterAll(async () => {
    await deleteTestSite();
    if (originalStyles) {
      const { id: _id, ...restored } = originalStyles;
      await api.post(`${API}/content/globalStyles`, { ...auth, data: [restored] });
    }
    await api.dispose();
  });

  test("applies the template's colors and fonts", async ({ page }) => {
    await page.locator('[data-testid="site-switcher"]').click();
    await page.getByRole("option", { name: SITE_NAME }).click();
    await expect(page).toHaveURL(/[?&]site=/, { timeout: 10000 });
    const siteId = new URL(page.url()).searchParams.get("site");

    await page.locator('[data-testid="start-from-template-button"]').click();
    await page.locator('[data-testid="site-template-hearth"]').click();
    await expect(page.getByRole("heading", { name: "Hearth", exact: true })).toBeVisible();
    await expect.soft(page.getByText("Your current site colors and fonts will be kept.")).toHaveCount(0);

    const stylePost = page.waitForResponse(r => r.url().includes("/content/globalStyles") && r.request().method() === "POST", { timeout: 30000 });
    await page.locator('[data-testid="site-template-create-button"]').click();
    await stylePost;

    const saved = await (await api.get(`${API}/content/globalStyles?siteId=${siteId}`, auth)).json();
    expect(JSON.parse(saved.palette)).toMatchObject({ light: "#fffbf2", lightAccent: "#f7e7d4", accent: "#913b25", darkAccent: "#74311d", dark: "#3c2119" });
    expect(JSON.parse(saved.fonts)).toEqual({ heading: "Playfair Display", body: "Lato" });
  });
});
