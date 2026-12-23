import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { login } from "./helpers/auth";

// Issue 834: a locale sync wrote English text into nl.json, and later syncs only add missing keys, so Dutch
// users kept seeing English. A phrase of three or more words must not equal its English source.
// Missing keys are fine: en.json gains keys between syncs.
// Agency name and web address, a texting provider's name, and Latin filler for the font preview.
const SAME_TEXT = ["donations.statementLegal.cra", "settings.textingSettingsEdit.textInChurch", "site.fontEdit.previewBody", "site.fontEdit.previewBody2"];

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const flatten = (obj: object, prefix = "", out: Record<string, string> = {}) => {
  for (const [key, value] of Object.entries(obj)) {
    if (value && typeof value === "object") flatten(value, prefix + key + ".", out);
    else out[prefix + key] = String(value);
  }
  return out;
};

const load = (lang: string) => flatten(JSON.parse(readFileSync(path.join(root, `public/locales/${lang}.json`), "utf8")));
const wordCount = (text: string) => text.replace(/\{+[^{}]*\}+/g, " ").split(/\s+/).filter((word) => /\p{L}{2}/u.test(word)).length;

test.describe("Dutch labels", () => {
  test("nl.json has no phrases left in English", () => {
    const en = load("en");
    const nl = load("nl");
    const untranslated = Object.keys(en).filter((k) => nl[k] === en[k] && wordCount(en[k]) >= 3 && !SAME_TEXT.includes(k));
    expect(untranslated).toEqual([]);
  });

  test.describe("in a Dutch browser", () => {
    test.use({ locale: "nl-NL" });

    test("the headcount form is in Dutch", async ({ page }) => {
      const title = load("nl")["attendance.headcountEntry.title"];
      await login(page);
      await page.goto("/attendance?view=headcount");
      await expect(page.locator("#headcountBox").getByText(title, { exact: true })).toBeVisible({ timeout: 15000 });
      await expect(page.locator("body")).not.toContainText("Enter Headcount");
    });
  });
});
