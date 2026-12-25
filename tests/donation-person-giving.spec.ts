import { loggedInTest as test, expect } from "./helpers/test-fixtures";

const personId = "PER00000001";
const ledger = "/people/" + personId;
const methodsPath = "/giving/paymentmethods/personid/" + personId;
const card = { id: "card", provider: "stripe", type: "card", name: "Visa", last4: "4321" };

const bank = { id: "bank", object: "bank_account", bank_name: "Savings", last4: "8765" };
const nested = [{ cards: { data: [card] }, banks: { data: [bank] } }];

for (const format of ["flat", "nested"]) {
  test(`a person's giving page reuses the record and displays ${format} payment methods`, async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (request) => {
      if (request.method() === "GET") requests.push(new URL(request.url()).pathname);
    });
    await page.route("**/giving/gateways", (route) => route.fulfill({ json: [{ id: "gateway", provider: "stripe", currency: "usd" }] }));
    await page.route("**" + methodsPath, (route) => route.fulfill({ json: format === "flat" ? [card] : nested }));
    await page.goto(ledger);
    await page.getByTestId("person-giving-all").click();
    await page.getByTestId("giving-payment-methods").click();
    await expect(page.getByRole("cell").filter({ hasText: "4321" })).toBeVisible();
    if (format === "nested") await expect(page.getByRole("cell").filter({ hasText: "8765" })).toBeVisible();
    for (const path of ["/membership/people/" + personId, "/giving/gateways", methodsPath]) {
      expect(requests.filter((url) => url === path), path).toHaveLength(1);
    }
  });
}

test("a church without a gateway uses its public currency and skips payment methods", async ({ page }) => {
  let methodRequests = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === methodsPath) methodRequests++;
  });
  await page.route("**/giving/gateways", (route) => route.fulfill({ json: [] }));
  await page.route("**/membership/settings/public/*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...await response.json(), currency: "EUR" } });
  });
  await page.goto(ledger);
  await page.getByTestId("person-giving-all").click();
  await expect(page.getByTestId("giving-payment-methods")).toBeVisible();
  await expect(page.getByRole("cell").filter({ hasText: "€" }).first()).toBeVisible();
  await expect(page.getByTestId("giving-give")).toHaveCount(0);
  expect(methodRequests).toBe(0);
});
