import type { Page } from "@playwright/test";
import { settingsTest, peopleTest, expect } from "./helpers/test-fixtures";
import { SEED_PEOPLE, openPersonRow } from "./helpers/fixtures";

// Everything that would reach Meta is stubbed; the saved provider and its templates come from these routes.
const STARTERS = [{ key: "notice", name: "b1_church_notice", category: "UTILITY" }, { key: "announcement", name: "b1_church_announcement", category: "MARKETING" }];
const WELCOME = { id: "T1", name: "welcome", language: "en", category: "UTILITY", status: "APPROVED", body: "Hi {{1}}, thanks for visiting {{2}}." };
const ANNOUNCEMENT = { id: "T2", name: "b1_church_announcement", language: "en", category: "MARKETING", status: "APPROVED", body: "Message from Grace: {{1}}\n\nReply STOP to stop these messages." };

async function stubTemplates(page: Page, templates: unknown[]) {
  await page.route("**/texting/status", (route) => route.fulfill({ json: { enabled: true, channel: "whatsapp" } }));
  await page.route("**/texting/whatsapp/number", (route) => route.fulfill({ json: { displayNumber: "+234 803 000 0000", verifiedName: "Grace Church", status: "CONNECTED" } }));
  await page.route("**/texting/whatsapp/templates", (route) => route.fulfill({ json: { templates, starters: STARTERS, languages: ["en", "fr", "pt_PT", "sw"] } }));
}

async function openTextDialog(page: Page) {
  await openPersonRow(page, SEED_PEOPLE.DONALD);
  await page.getByRole("button", { name: "Send text message" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible({ timeout: 15000 });
  return dialog;
}

settingsTest.describe("WhatsApp texting settings", () => {
  settingsTest("a church registers its number, and sees why Meta refused", async ({ page }) => {
    const pins: string[] = [];
    let status = "PENDING";
    await stubTemplates(page, []);
    await page.route("**/texting/providers", (route) => route.fulfill({ json: [{ id: "TXP00000001", provider: "WhatsApp", apiKey: "********", apiSecret: "********", fromNumber: "2000", enabled: true }] }));
    await page.route("**/texting/whatsapp/number", (route) => route.fulfill({ json: { displayNumber: "+234 803 000 0000", verifiedName: "Grace Church", status } }));
    await page.route("**/texting/whatsapp/number/register", async (route) => {
      pins.push(route.request().postDataJSON().pin);
      if (pins.length === 1) return route.fulfill({ status: 400, json: { error: "133005: Two-step verification PIN mismatch" } });
      status = "CONNECTED";
      await route.fulfill({ json: { success: true } });
    });

    await page.locator('[data-testid="settings-section-texting"]').click();
    await page.getByTestId("settings-texting").getByTestId("small-button-edit").click();
    const panel = page.getByTestId("whatsapp-number");
    const register = panel.getByRole("button", { name: "Register number" });
    await expect(panel.getByText("Not connected")).toBeVisible({ timeout: 10000 });
    await panel.getByLabel("6-digit PIN").fill("12345");
    await expect(register).toBeDisabled();
    await panel.getByLabel("6-digit PIN").fill("111111");
    await register.click();
    await expect(panel.getByText("133005: Two-step verification PIN mismatch")).toBeVisible();
    await panel.getByLabel("6-digit PIN").fill("012345");
    await register.click();
    await expect(panel.getByText("The number is registered with Meta.")).toBeVisible();
    await expect(panel.getByText("Connected", { exact: true })).toBeVisible();
    await expect(register).toHaveCount(0);
    expect(pins).toEqual(["111111", "012345"]);
    await panel.getByRole("button", { name: "Register again" }).click();
    await expect(register).toBeDisabled();
  });

  settingsTest("a church enters its own account and submits a general template", async ({ page }) => {
    let provider: any = { id: "TXP00000001", provider: "twilio", apiKey: "********", apiSecret: "********", fromNumber: "+12175550000", enabled: true };
    const templates: unknown[] = [];
    let submitted: any = null;
    await stubTemplates(page, templates);
    await page.route("**/texting/providers", async (route) => {
      if (route.request().method() === "POST") {
        provider = route.request().postDataJSON()[0];
        await route.fulfill({ json: [provider] });
      } else await route.fulfill({ json: [{ ...provider, apiKey: "********", apiSecret: "********" }] });
    });
    await page.route("**/texting/whatsapp/templates", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      submitted = route.request().postDataJSON();
      templates.push({ ...ANNOUNCEMENT, language: submitted.language, status: "PENDING" });
      await route.fulfill({ json: { status: "PENDING" } });
    });

    await page.locator('[data-testid="settings-section-texting"]').click();
    const section = page.getByTestId("settings-texting");
    await section.getByTestId("small-button-edit").click();
    await section.getByRole("combobox").click();
    await page.getByRole("option", { name: "WhatsApp" }).click();
    // Nothing of the Twilio account may carry over.
    await expect(section.getByLabel("Access Token")).toHaveValue("");
    await expect(section.getByLabel("Phone Number ID")).toHaveValue("");
    await section.getByLabel("Access Token").fill("demo-token");
    await section.getByLabel("WhatsApp Business Account ID").fill("1000");
    await section.getByLabel("Phone Number ID").fill("2000");
    await section.locator("button").getByText("Save").click();
    await expect(section.getByRole("combobox")).toHaveCount(0, { timeout: 10000 });
    expect(provider).toMatchObject({ provider: "WhatsApp", apiKey: "demo-token", apiSecret: "1000", fromNumber: "2000" });

    await section.getByTestId("small-button-edit").click();
    await expect(page.getByTestId("texting-verify-token").locator("input")).toHaveValue(/^[a-f0-9]{32}$/, { timeout: 10000 });
    await section.getByLabel("Language").click();
    await page.getByRole("option", { name: "Kiswahili" }).click();
    const starter = page.getByTestId("whatsapp-starter-announcement");
    await starter.getByRole("button", { name: "Submit to Meta" }).click();
    await expect(starter.getByText("In review")).toBeVisible();
    await expect(starter.getByRole("button", { name: "Submit to Meta" })).toHaveCount(0);
    expect(submitted).toEqual({ starter: "announcement", language: "sw" });
  });
});

peopleTest.describe("WhatsApp send dialog", () => {
  peopleTest("fills in an approved template, with merge fields in its blanks", async ({ page }) => {
    let payload: any = null;
    await stubTemplates(page, [WELCOME, ANNOUNCEMENT]);
    await page.route("**/texting/sendPerson", async (route) => {
      payload = route.request().postDataJSON();
      await route.fulfill({ json: { recipientCount: 1, successCount: 1, failCount: 0 } });
    });
    const dialog = await openTextDialog(page);
    await expect(dialog.getByTestId("whatsapp-announcement-notice")).toBeVisible();
    await dialog.getByLabel("WhatsApp template").click();
    await page.getByRole("option", { name: /welcome/ }).click();
    await expect(dialog.getByLabel("Message", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
    await dialog.getByLabel("Blank: 1").focus();
    await dialog.getByRole("button", { name: "First Name" }).click();
    await dialog.getByLabel("Blank: 2").fill("Grace");
    await expect(dialog.getByTestId("whatsapp-template-preview")).toHaveText("Hi {{firstName}}, thanks for visiting Grace.");
    await dialog.getByRole("button", { name: "Send" }).click();
    await expect(dialog.getByText("Sent to 1 of 1 recipient.")).toBeVisible();
    expect(payload?.message).toBe("Hi {{firstName}}, thanks for visiting Grace.");
  });

  peopleTest("only allows free text once the general announcement is approved", async ({ page }) => {
    await stubTemplates(page, [{ ...ANNOUNCEMENT, status: "PENDING" }]);
    const dialog = await openTextDialog(page);
    await expect(dialog.getByTestId("whatsapp-no-templates")).toBeVisible();
    await expect(dialog.getByLabel("Message", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
  });
});
