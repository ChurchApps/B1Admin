import { test, expect, request as pwRequest, type APIRequestContext, type Page } from "@playwright/test";

// ChurchAppsSupport#1829: a Kingdom Funding church sets a separate fee for bank (ACH) gifts beside the card fee.
// /gateways answers with a Kingdom Funding gateway in the page only; the demo gateway is not changed.
test.describe.serial("Kingdom Funding ACH fee settings", () => {
  test.describe.configure({ retries: 0 });
  const API = process.env.API_BASE || "http://localhost:8084";
  const achKeys = ["flatRateKFACH", "transFeeKFACH"];
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };

  const deleteSettings = async () => {
    const settings = await (await ctx.get(`${API}/membership/settings`, auth)).json();
    for (const s of (settings || []).filter((r: { keyName?: string }) => achKeys.includes(r.keyName || ""))) await ctx.delete(`${API}/membership/settings/${s.id}`, auth);
  };

  const openGivingEdit = async (page: Page) => {
    await page.route(/\/giving\/gateways$/, async (route) => {
      if (route.request().method() !== "GET") return route.fulfill({ json: [] });
      await route.fulfill({ json: [{ id: "GAT00000003", churchId: "CHU00000001", provider: "KingdomFunding", publicKey: "tok_test", payFees: true, currency: "usd" }] });
    });
    await page.goto("/settings");
    await page.getByTestId("settings-section-giving").click({ timeout: 30000 });
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await page.locator('[data-testid="settings-giving"] [data-testid="small-button-edit"]').dispatchEvent("click");
    await expect(section.getByLabel(/Flat Rate \[ Kingdom Funding \]/)).toBeVisible({ timeout: 10000 });
    return section;
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    await deleteSettings();
  });

  test.afterAll(async () => {
    await deleteSettings();
    await ctx.dispose();
  });

  test("ACH fee fields start empty beside the card fee, with a note on how fees apply", async ({ page }) => {
    const section = await openGivingEdit(page);
    await expect(section.getByLabel(/Flat Rate \[ Kingdom Funding ACH \]/)).toHaveValue("");
    await expect(section.getByLabel(/Transaction Fee \[ Kingdom Funding ACH \]/)).toHaveValue("");
    await expect(section.getByText(/Leave the ACH fields empty to charge the card fee/)).toBeVisible();
    await expect(section.getByText(/3% adds \$3\.09 to a \$100 gift/)).toBeVisible();
  });

  test("a $1.00 flat ACH fee with 0% saves and reloads", async ({ page }) => {
    let section = await openGivingEdit(page);
    await section.getByLabel(/Flat Rate \[ Kingdom Funding ACH \]/).fill("1");
    await section.getByLabel(/Transaction Fee \[ Kingdom Funding ACH \]/).fill("0");
    const save = page.waitForResponse((r) => /\/membership\/settings$/.test(r.url()) && r.request().method() === "POST" && (r.request().postData() || "").includes("flatRateKFACH"));
    await section.getByRole("button", { name: "Save" }).click();
    expect((await save).ok()).toBeTruthy();

    const saved = await (await ctx.get(`${API}/membership/settings/public/CHU00000001`)).json();
    expect(saved.flatRateKFACH).toBe("1");
    expect(saved.transFeeKFACH).toBe("0");

    section = await openGivingEdit(page);
    await expect(section.getByLabel(/Flat Rate \[ Kingdom Funding ACH \]/)).toHaveValue("1");
    await expect(section.getByLabel(/Transaction Fee \[ Kingdom Funding ACH \]/)).toHaveValue("0");
    await expect(section.getByLabel(/Flat Rate \[ Kingdom Funding \]/)).not.toHaveValue("1");
  });
});

// ChurchAppsSupport#1866: the help page says Save on Giving refreshes the Stripe connection, so it must reach the Api
// even when nothing changed. The gateway calls are answered in the page; the demo gateway is not changed.
test("Saving Giving settings with no changes still refreshes the Stripe connection", async ({ page }) => {
  const gateway = { id: "GAT00000004", churchId: "CHU00000001", provider: "Stripe", publicKey: "pk_test", payFees: true, currency: "usd" };
  const posts: Record<string, unknown>[][] = [];
  await page.route(/\/giving\/gateways$/, async (route) => {
    if (route.request().method() === "POST") posts.push(route.request().postDataJSON());
    await route.fulfill({ json: [gateway] });
  });
  await page.goto("/settings");
  await page.getByTestId("settings-section-giving").click({ timeout: 30000 });
  const section = page.locator('[data-testid="settings-giving"]');
  await expect(section).toBeVisible({ timeout: 15000 });
  await section.locator('[data-testid="small-button-edit"]').dispatchEvent("click");
  await expect(section.getByLabel("Public Key")).toHaveValue("pk_test", { timeout: 10000 });
  await expect(section.getByLabel("Secret Key")).toHaveValue("");
  await section.getByRole("button", { name: "Save" }).click();
  await expect(section.getByRole("button", { name: "Save" })).toHaveCount(0, { timeout: 15000 });

  expect(posts).toHaveLength(1);
  expect(posts[0][0]).toMatchObject({ id: "GAT00000004", provider: "Stripe", publicKey: "pk_test" });
  expect(posts[0][0].privateKey).toBeUndefined();
});

// Without its signing key every Kingdom Funding payment update is rejected, so Giving settings say when it is missing.
// The gateway is answered in the page; the demo gateway is not changed.
test.describe("Kingdom Funding missing webhook key warning", () => {
  const openGivingEdit = async (page: Page, gateway: Record<string, unknown>) => {
    await page.route(/\/giving\/gateways$/, (route) => route.fulfill({ json: [{ id: "GAT00000005", churchId: "CHU00000001", publicKey: "tok_loaded", payFees: true, currency: "usd", ...gateway }] }));
    await page.goto("/settings");
    await page.getByTestId("settings-section-giving").click({ timeout: 30000 });
    const section = page.locator('[data-testid="settings-giving"]');
    await expect(section).toBeVisible({ timeout: 15000 });
    await section.locator('[data-testid="small-button-edit"]').dispatchEvent("click");
    // The loaded key in the form means the gateway has arrived, so a missing warning is not just a slow page.
    await expect(section.locator('input[name="publicKey"]')).toHaveValue("tok_loaded", { timeout: 10000 });
    return section.getByTestId("webhook-key-missing");
  };

  for (const provider of ["kingdomfunding", "KingdomFunding"]) {
    test(`warns when the ${provider} gateway has no webhook key`, async ({ page }) => {
      const warning = await openGivingEdit(page, { provider, webhookKeyConfigured: false });
      await expect(warning).toBeVisible();
      await expect(warning).toContainText("The webhook key is missing");
    });
  }

  for (const [name, gateway] of [
    ["a different provider without a key", { provider: "Stripe", webhookKeyConfigured: false }],
    ["a Kingdom Funding gateway that does not report the key", { provider: "kingdomfunding" }],
    ["a Kingdom Funding gateway with its key set", { provider: "kingdomfunding", webhookKeyConfigured: true }]
  ] as const) {
    test(`does not warn for ${name}`, async ({ page }) => {
      const warning = await openGivingEdit(page, gateway);
      await expect(warning).toHaveCount(0);
    });
  }
});
