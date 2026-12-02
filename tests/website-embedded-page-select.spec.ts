import { request as pwRequest, type APIRequestContext, type Page } from "@playwright/test";
import { siteTest as test, expect } from "./helpers/test-fixtures";

// An Embedded Page element is an <iframe> that fills its element, so a click on it used to land
// inside the framed page and never reach the editor: the element could not be selected again and
// its Source/Height could not be changed. Clicking it in the editor must open the Embedded Page panel,
// both at the top level and inside a row.
const API = process.env.API_BASE || "http://localhost:8084";
type Saved = { id: string, elements?: Saved[] };
const auth = (jwt: string) => ({ headers: { Authorization: "Bearer " + jwt } });

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  return uc.jwt as string;
}

async function post(ctx: APIRequestContext, jwt: string, path: string, item: Record<string, unknown>): Promise<Saved> {
  const res = await ctx.post(`${API}/content${path}`, { ...auth(jwt), data: [item] });
  expect(res.status()).toBe(200);
  return (await res.json())[0];
}

// Click where a person would: the middle of the framed content.
async function clickCenter(page: Page, selector: string) {
  const frame = page.locator(selector);
  await expect(frame).toBeVisible({ timeout: 30000 });
  await frame.scrollIntoViewIfNeeded();
  const box = await frame.boundingBox();
  if (!box) throw new Error("no bounding box for " + selector);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}

test.describe("Website editor: Embedded Page selection", () => {
  test.describe.configure({ retries: 0 });

  let ctx: APIRequestContext;
  let jwt: string;
  let pageId: string;
  let topId: string;
  let nestedId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const stamp = Date.now();
    const sitePage = await post(ctx, jwt, "/pages", { title: "Zacchaeus Embedded Page " + stamp, url: "/zacchaeus-embedded-" + stamp, layout: "headerFooter" });
    pageId = sitePage.id;
    const section = await post(ctx, jwt, "/sections", { pageId, zone: "main", sort: 1, background: "#FFFFFF", textColor: "dark" });
    const top = await post(ctx, jwt, "/elements", { sectionId: section.id, elementType: "iframe", sort: 1, answersJSON: JSON.stringify({ iframeSrc: "about:blank", iframeHeight: "300" }) });
    topId = top.id;
    const row = await post(ctx, jwt, "/elements", { sectionId: section.id, elementType: "row", sort: 2, answersJSON: JSON.stringify({ columns: "6,6" }) });
    const column = row.elements?.[0];
    expect(column?.id).toBeTruthy();
    const nested = await post(ctx, jwt, "/elements", { sectionId: section.id, parentId: column?.id, elementType: "iframe", sort: 1, answersJSON: JSON.stringify({ iframeSrc: "about:blank", iframeHeight: "300" }) });
    nestedId = nested.id;
  });

  test.afterAll(async () => {
    if (pageId) await ctx.delete(`${API}/content/pages/${pageId}`, auth(jwt));
    await ctx?.dispose();
  });

  const openEditor = async (page: Page) => {
    await page.goto("/site/pages/" + pageId);
    await expect(page.locator('[data-testid="content-editor-add-button"]')).toBeVisible({ timeout: 30000 });
    // The apphelper site header overlays the top of the editor; keep it from taking the clicks.
    await page.addStyleTag({ content: "#site-app-bar { pointer-events: none; }" });
  };

  test("clicking an Embedded Page opens its Source and Height settings", async ({ page }) => {
    await openEditor(page);
    await clickCenter(page, "#el-" + topId);
    await expect(page.locator('input[name="iframeSrc"]')).toHaveValue("about:blank", { timeout: 10000 });
    await expect(page.locator('input[name="iframeHeight"]')).toHaveValue("300");
  });

  test("clicking an Embedded Page inside a row selects it, not the row", async ({ page }) => {
    await openEditor(page);
    await clickCenter(page, "#el-" + nestedId);
    await expect(page.locator('input[name="iframeSrc"]')).toHaveValue("about:blank", { timeout: 10000 });
  });
});
