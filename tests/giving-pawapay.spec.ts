import type { Page } from "@playwright/test";
import { settingsTest as test, expect } from "./helpers/test-fixtures";
import { login } from "./helpers/auth";
import { navigateToSettings } from "./helpers/navigation";
import { STORAGE_STATE_PATH } from "./global-setup";

// Never saved for real: the gateway POST is stubbed, so Grace's Stripe gateway is untouched.
test.describe.serial("PawaPay giving settings", () => {
  let page: Page;
  const section = () => page.locator('[data-testid="settings-giving"]');

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: STORAGE_STATE_PATH });
    page = await context.newPage();
    await login(page);
    await navigateToSettings(page);
    await page.locator('[data-testid="settings-section-giving"]').click();
    await expect(section()).toBeVisible({ timeout: 15000 });
    await section().getByTestId("small-button-edit").dispatchEvent("click");
    await section().getByRole("combobox").first().click();
    await page.getByRole("option", { name: "PawaPay" }).click();
  });

  test.afterAll(async () => {
    await page?.context().close();
  });

  test("asks for one API token and a mode, and shows the callback URL and mobile money fees", async () => {
    await expect(section().getByLabel("API Token")).toBeVisible();
    await expect(section().getByLabel("Public Key")).toHaveCount(0);
    await expect(section().getByText(/\/donate\/webhook\/pawapay\?churchId=/)).toBeVisible();
    await expect(section().getByLabel(/Flat Rate \[ Mobile Money \]/)).toBeVisible();
    await expect(section().getByLabel(/Transaction Fee \[ Mobile Money \]/)).toBeVisible();
    await expect(section().getByLabel(/\[ Credit Card \]/)).toHaveCount(0);

    await expect(page.getByTestId("gateway-test-mode")).toHaveCount(0);
    await section().getByRole("combobox", { name: "Mode" }).click();
    await page.getByRole("option", { name: /Test/ }).click();
    await expect(page.getByTestId("gateway-test-mode")).toBeVisible();
  });

  test("a refused token shows the reason and keeps the form open", async () => {
    let posted: Record<string, unknown> | undefined;
    await page.route(/\/giving\/gateways$/, (route) => {
      if (route.request().method() !== "POST") return route.continue();
      posted = route.request().postDataJSON()[0];
      return route.fulfill({ status: 400, json: { message: "PawaPay did not accept this API token." } });
    });
    await section().getByRole("combobox", { name: "Currency" }).click();
    await page.getByRole("option", { name: "ZMW" }).click();
    await section().getByLabel("API Token").fill("not-a-token");
    await section().getByRole("button", { name: "Save", exact: true }).click();
    await expect(section().getByText("PawaPay did not accept this API token.")).toBeVisible({ timeout: 10000 });
    expect(posted).toMatchObject({ provider: "PawaPay", environment: "sandbox", currency: "zmw", privateKey: "not-a-token", publicKey: "" });

    await section().getByRole("button", { name: "Cancel" }).click();
    await expect(section().getByText("Stripe").first()).toBeVisible({ timeout: 10000 });
  });
});
