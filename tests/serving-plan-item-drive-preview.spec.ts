import { request as pwRequest, type APIRequestContext, type Route } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// A Google Drive file in the Order of Service showed a broken image in its preview: the stored link is
// Drive's download url, which needs the church's Drive sign-in an <img> cannot send. Google is mocked at
// the network: the download url answers like a sign-in wall, the Api's playable-link route answers with
// the authorized alt=media url, and that url serves a real PNG only when the Authorization header is sent.
const API = process.env.API_BASE || "http://localhost:8084";
const FILE_ID = "E2EDRIVEPNG1";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Authorization", "Access-Control-Allow-Methods": "GET" };

async function apiLogin(ctx: APIRequestContext): Promise<string> {
  const res = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
  expect(uc?.jwt).toBeTruthy();
  return uc.jwt as string;
}

test.describe("Order of Service preview of a Google Drive file", () => {
  let ctx: APIRequestContext;
  let jwt: string;
  let planId: string;

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    jwt = await apiLogin(ctx);
    const auth = { headers: { Authorization: "Bearer " + jwt } };

    const planRes = await ctx.post(`${API}/doing/plans`, {
      ...auth,
      data: [{ name: "E2E Drive Preview Plan", serviceDate: "2030-06-02", ministryId: "GRP0000000a", planTypeId: "PLT00000001", serviceOrder: true }]
    });
    expect(planRes.ok()).toBeTruthy();
    planId = (await planRes.json())[0].id;

    const headerRes = await ctx.post(`${API}/doing/planItems`, { ...auth, data: [{ planId, sort: 1, itemType: "header", label: "E2E Drive Header" }] });
    expect(headerRes.ok()).toBeTruthy();
    const headerId = (await headerRes.json())[0].id;

    const fileRes = await ctx.post(`${API}/doing/planItems`, {
      ...auth,
      data: [
        {
          planId,
          parentId: headerId,
          sort: 1,
          itemType: "providerFile",
          relatedId: FILE_ID,
          label: "E2E Drive Slide.png",
          providerId: "googledrive",
          providerPath: "/root",
          link: `https://drive.google.com/uc?id=${FILE_ID}&export=download`,
          thumbnailUrl: `https://lh3.googleusercontent.com/drive-storage/${FILE_ID}=s220`
        }
      ]
    });
    expect(fileRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (planId) await ctx.delete(`${API}/doing/plans/${planId}`, { headers: { Authorization: "Bearer " + jwt } });
    await ctx.dispose();
  });

  test("the preview dialog shows the Drive picture", async ({ page }) => {
    await page.route("**/lh3.googleusercontent.com/**", (route) => route.fulfill({ contentType: "image/png", body: PNG }));
    // Drive's download link without the church's sign-in: a sign-in page, not the picture.
    await page.route("**/drive.google.com/**", (route) => route.fulfill({ status: 403, contentType: "text/html", body: "<html>Sign in</html>" }));
    await page.route("**/providerProxy/getPlayableUrl", (route) => route.fulfill({ json: { url: `https://www.googleapis.com/drive/v3/files/${FILE_ID}?alt=media`, headers: { Authorization: "Bearer drive-token" } } }));
    await page.route("**/www.googleapis.com/drive/**", (route: Route) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
      if (req.headers()["authorization"] !== "Bearer drive-token") return route.fulfill({ status: 401, headers: CORS, body: "" });
      return route.fulfill({ status: 200, headers: CORS, contentType: "image/png", body: PNG });
    });

    await page.goto(`/serving/plans/${planId}/order`);
    await expect(page.getByTestId("service-order")).toBeVisible({ timeout: 20000 });

    const row = page.locator(".planItem").filter({ hasText: "E2E Drive Slide.png" });
    await expect(row).toHaveCount(1, { timeout: 15000 });
    await row.getByText("E2E Drive Slide.png").click();

    const dialog = page.getByRole("dialog");
    const img = dialog.locator('img[alt="E2E Drive Slide.png"]');
    await expect(img).toBeVisible({ timeout: 15000 });
    await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 15000 }).toBe(true);
  });
});
