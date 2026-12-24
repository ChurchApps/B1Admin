import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Pins tests/setup/affected.mjs: screenshots, docs, translations and locale strings never run the full suite; unmapped source does.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const select = (file: string) =>
  execFileSync("node", ["tests/setup/affected.mjs", "--files", file, "--base", "HEAD", "--list"], { cwd: root, encoding: "utf8" });

test.describe("Affected test selector", () => {
  for (const file of [".pr-screenshots/before.png", "src/icon.png", "tests/README.md", "public/locales/es.json"]) {
    test(`${file} needs no browser when strings are unchanged`, () => {
      expect(select(file)).toBe("no affected browser specs\n");
    });
  }

  test("locale changes never trigger an entire suite", () => {
    expect(select("public/locales/en.json")).not.toContain("full suite");
  });

  test("review previews include both sides of moves and flag locale diffs", () => {
    const input = JSON.stringify([[{ previous_filename: "tests/before.spec.ts", filename: "tests/after.spec.ts" }, { filename: "public/locales/en.json" }]]);
    const plan = execFileSync("node", ["tests/setup/affected.mjs", "--pr-files"], { cwd: root, input, encoding: "utf8" });
    expect(JSON.parse(plan)).toEqual({ full: false, files: ["tests/after.spec.ts", "tests/before.spec.ts"], checkBranch: true });
  });

  test("shared changes keep broad coverage", () => {
    expect(select("src/helpers/not-in-any-area.ts")).toContain("(all default specs)");
  });

  test("song changes skip unrelated plans and tasks", () => {
    const out = select("src/serving/songs/SongsPage.tsx");
    expect(out).toContain("serving-song-categories.spec.ts");
    expect(out).not.toMatch(/serving-plans|serving-tasks/);
  });

  test("focused changes stay local and include edited specs", () => {
    const out = select("src/site/PagesPage.tsx,tests/dashboard.spec.ts");
    expect(out).toContain("tests/website.spec.ts");
    expect(out).toContain("tests/dashboard.spec.ts");
    expect(out).not.toMatch(/people|navigation|giving-gateway/);
  });
});
