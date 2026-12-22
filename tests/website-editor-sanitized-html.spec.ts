import { test, expect, type Page } from "@playwright/test";

// The website editor runs on the admin origin, so HTML a church typed into an element must not run there.
// The fixture page renders the real element wrapper; nothing is saved and no account or API is used.
type EditorElements = { fired: string[]; storedBefore: string; stored: () => string };
const read = (page: Page) => page.evaluate(() => {
  const state = (window as unknown as { editorElements: EditorElements }).editorElements;
  return { fired: state.fired, storedBefore: state.storedBefore, stored: state.stored() };
});

test.describe("Website editor sanitizes church-authored HTML", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/*", (route) => {
      const host = new URL(route.request().url()).hostname;
      return host === "127.0.0.1" || host === "localhost" ? route.continue() : route.abort();
    });
    await page.goto("/tests/fixtures/editor-elements/index.html");
    await expect(page.getByTestId("edit-plainTable")).toContainText("Smith & Jones");
  });

  for (const name of ["text", "textWithPhoto", "card", "faq", "iconFeature", "markdownTable"]) {
    test(`${name} drops scripts and event handlers and keeps formatting`, async ({ page }) => {
      for (const mode of ["display", "edit"]) {
        const rendered = page.getByTestId(`${mode}-${name}`);
        await expect(rendered.locator("b", { hasText: `Bold ${name}` })).toHaveCount(1);
        await expect(rendered.locator("a", { hasText: `Link ${name}` })).toHaveAttribute("href", `https://example.test/${name}`);
        await expect(rendered.locator(`img[alt="${name}"]`)).toHaveCount(1);
        await expect(rendered.locator("script")).toHaveCount(0);
        await expect(rendered.locator("[onerror], [onclick]")).toHaveCount(0);
        await rendered.locator("span", { hasText: `Click ${name}` }).last().dispatchEvent("click");
      }
      expect((await read(page)).fired).toEqual([]);
    });
  }

  // DOMPurify rewrites "&" only in a string that also has a "<", so the second cell needs both.
  test("a plain table shows its cells exactly as typed", async ({ page }) => {
    for (const mode of ["display", "edit"]) {
      await expect(page.getByTestId(`${mode}-plainTable`).locator("td")).toHaveText(["Smith & Jones", "Tom & Ann <b>team</b>"]);
    }
  });

  test("the stored answers are left as the church wrote them", async ({ page }) => {
    const { stored, storedBefore } = await read(page);
    expect(stored).toBe(storedBefore);
    expect(stored).toContain("<script>");
    expect(stored).toContain("onerror=");
  });
});
