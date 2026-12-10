import { request } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Website > Files accepts several files from one Choose Files pick and uploads each in turn.
async function filesApi() {
  const apiBase = process.env.API_BASE || "http://localhost:8084";
  const ctx = await request.newContext();
  const login = await (await ctx.post(`${apiBase}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
  const jwt = login.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001").jwt;
  const headers = { Authorization: "Bearer " + jwt };
  return {
    list: async (): Promise<{ id: string; fileName: string }[]> => (await (await ctx.get(`${apiBase}/content/files`, { headers })).json()) || [],
    remove: async (id: string) => { await ctx.delete(`${apiBase}/content/files/${id}`, { headers }); },
    dispose: () => ctx.dispose()
  };
}

test("uploads several files at once on the Website Files page", async ({ page }) => {
  const api = await filesApi();
  const stamp = Date.now();
  const names = [`multi-a-${stamp}.txt`, `multi-b-${stamp}.txt`];
  try {
    await page.goto("/site/files");
    await expect(page.getByTestId("choose-file-btn")).toHaveText(/Choose Files/);
    await page.getByTestId("file-upload-input").setInputFiles(names.map((name) => ({ name, mimeType: "text/plain", buffer: Buffer.from("hello " + name) })));
    const table = page.getByTestId("files-table-body");
    for (const name of names) await expect(table.getByText(name)).toBeVisible({ timeout: 20000 });
    await expect(page.getByTestId("file-upload-error")).toHaveCount(0);
  } finally {
    for (const f of (await api.list()).filter((f) => names.includes(f.fileName))) await api.remove(f.id);
    await api.dispose();
  }
});
