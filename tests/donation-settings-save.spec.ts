import { loggedInTest as test, expect } from "./helpers/test-fixtures";

test("giving fees and statements share one settings save and keep gateway keys separate", async ({ page }) => {
  const settings = [{ id: "fee", keyName: "flatRateCC", value: "0.25", public: 1 }];
  const gateway = { id: "gateway", provider: "Stripe", publicKey: "test-public", currency: "usd" };
  const writes: { id?: string; keyName: string; value: string }[][] = [];
  const gatewayWrites: { privateKey?: string }[][] = [];
  await page.route("**/membership/settings", async (route) => {
    if (route.request().method() === "POST") writes.push(route.request().postDataJSON());
    await route.fulfill({ json: settings });
  });
  await page.route("**/giving/gateways", async (route) => {
    if (route.request().method() === "POST") gatewayWrites.push(route.request().postDataJSON());
    await route.fulfill({ json: [gateway] });
  });
  await page.goto("/settings#giving");
  const section = page.getByTestId("settings-giving");
  await section.getByTestId("small-button-edit").click();
  const fee = section.locator('input[name="flatRateCC"]');
  await expect(fee).toHaveValue("0.25");
  await fee.fill("0.40");
  await section.getByLabel("Secret Key").fill("fixture-secret");
  await section.getByTestId("statement-registration-input").locator("input").fill("Sample charity");
  await section.getByRole("button", { name: "Save", exact: true }).click();
  await expect(section.getByTestId("small-button-edit")).toBeVisible();
  expect(gatewayWrites).toHaveLength(1);
  expect(gatewayWrites[0][0].privateKey).toBe("fixture-secret");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toContainEqual(expect.objectContaining({ id: "fee", keyName: "flatRateCC", value: "0.40" }));
  expect(writes[0]).toContainEqual(expect.objectContaining({ keyName: "statementRegistrationNumber", value: "Sample charity" }));
  expect(JSON.stringify(writes)).not.toContain("fixture-secret");
});
