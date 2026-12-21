import { loggedInTest as test, expect } from "./helpers/test-fixtures";

test.use({ viewport: { width: 320, height: 844 }, hasTouch: true });

test("B1Admin advertises its own standalone app and consumes each install prompt once", async ({ page }) => {
  const link = await page.locator('link[rel="manifest"]').evaluate((el: HTMLLinkElement) => el.href);
  const manifest = await (await page.request.get(link)).json();
  expect(manifest).toMatchObject({ short_name: "B1Admin", display: "standalone", start_url: "./", scope: "./" });
  for (const icon of manifest.icons) expect((await page.request.get(new URL(icon.src, link).href)).ok()).toBeTruthy();
  expect(await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
    prompt: async () => { document.body.dataset.prompted = "yes"; }
  })))).toBe(false);
  await page.getByRole("button", { name: "Account menu" }).click();
  const install = page.getByRole("button", { name: "Install B1Admin" });
  await install.press("Enter");
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "yes");
  await expect(install).toHaveCount(0);
});

test("iPhone installation instructions are accessible and hidden after launch from Home Screen", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "userAgent", { value: "iPhone" });
    Object.defineProperty(navigator, "standalone", { value: location.search === "?installed" });
  });
  await page.goto("/profile");
  const install = page.getByRole("button", { name: "Install B1Admin" });
  await install.click();
  const dialog = page.getByRole("dialog", { name: "Install B1Admin" });
  await expect(dialog).toHaveAccessibleDescription(/Add to Home Screen/);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(install).toBeFocused();
  await page.goto("/profile?installed");
  await expect(page.getByTestId("profile-record")).toBeVisible();
  await expect(install).toHaveCount(0);
});
