import { request } from "@playwright/test";
import { donationsTest as test, expect } from "./helpers/test-fixtures";
import { siblingNav } from "./helpers/navigation";

// A bookkeeper setting up a month of batches saves one, and the form stays open with the next week's
// batch already filled in, so each further batch is one click. Plain Save still closes the form.
const API_BASE = process.env.API_BASE || "http://localhost:8084";
const STAMP = Date.now().toString().slice(-6);
const PREFIX = `Repeat ${STAMP} Week`;
const YEAR = new Date().getFullYear();

const adminAuth = async (ctx: Awaited<ReturnType<typeof request.newContext>>) => {
  const login = await ctx.post(`${API_BASE}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
  const jwt = (await login.json()).userChurches?.find((uc: { church?: { id?: string }; jwt?: string }) => uc.church?.id === "CHU00000001")?.jwt as string;
  return { headers: { Authorization: "Bearer " + jwt } };
};

test.describe("Batches: save and add another", () => {
  test.afterAll(async () => {
    const ctx = await request.newContext();
    const auth = await adminAuth(ctx);
    const all = (await (await ctx.get(`${API_BASE}/giving/donationbatches`, auth)).json()) as { id: string; name?: string }[];
    for (const b of all.filter((x) => x.name?.startsWith(PREFIX))) await ctx.delete(`${API_BASE}/giving/donationbatches/${b.id}`, auth);
    await ctx.dispose();
  });

  test("keeps the form open with next week's batch filled in", async ({ page }) => {
    await (await siblingNav(page)).getByText("Batches").click();
    await expect(page).toHaveURL(/\/donations\/batches$/);

    await expect(page.getByTestId("batches-lede")).toBeVisible({ timeout: 10000 });
    await page.getByTestId("add-batch-button").click();
    const name = page.locator('#batchBox [name="name"]');
    const date = page.locator('#batchBox [data-cy="batch-date"] input');
    await name.fill(`${PREFIX} 1`);
    await date.fill(`${YEAR}-03-01`);

    await page.getByTestId("batch-save-add-another").click();

    // The first batch is saved and listed, and the form now holds the next one.
    await expect(page.getByRole("link", { name: `${PREFIX} 1`, exact: true })).toBeVisible({ timeout: 10000 });
    await expect(name).toHaveValue(`${PREFIX} 2`);
    await expect(date).toHaveValue(`${YEAR}-03-08`);

    await page.getByTestId("batch-save-add-another").click();
    await expect(page.getByRole("link", { name: `${PREFIX} 2`, exact: true })).toBeVisible({ timeout: 10000 });
    await expect(name).toHaveValue(`${PREFIX} 3`);
    await expect(date).toHaveValue(`${YEAR}-03-15`);

    // Plain Save still saves one batch and closes the form.
    await page.locator("#batchBox").getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("link", { name: `${PREFIX} 3`, exact: true })).toBeVisible({ timeout: 10000 });
    await expect(page.locator("#batchBox")).toHaveCount(0);
    await expect(page.getByRole("link", { name: `${PREFIX} 4`, exact: true })).toHaveCount(0);

    // Editing a batch that exists offers only Save.
    await page.getByRole("button", { name: `Edit ${PREFIX} 3`, exact: true }).click();
    await expect(page.locator('#batchBox [name="name"]')).toHaveValue(`${PREFIX} 3`);
    await expect(page.getByTestId("batch-save-add-another")).toHaveCount(0);
  });
});
