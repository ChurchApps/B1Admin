import { readFileSync } from "fs";
import { deflateSync } from "zlib";
import { request } from "@playwright/test";
import { groupsTest as test, expect } from "./helpers/test-fixtures";
import { openSeedGroup } from "./helpers/fixtures";

// Self-hosted installs keep files on disk (FILE_STORE=disk, as the local demo Api does), where there
// is no presigned S3 slot. Uploading through the gallery dialog must still land the image.
// Group photos are 16:9, which the gallery files under "1.78".
const FOLDER = "1.78";

async function galleryApi() {
  const apiBase = process.env.API_BASE || "http://localhost:8084";
  const ctx = await request.newContext();
  const login = await (await ctx.post(`${apiBase}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } })).json();
  const jwt = login.userChurches.find((uc: { church: { id: string } }) => uc.church.id === "CHU00000001").jwt;
  const headers = { Authorization: "Bearer " + jwt };
  return {
    list: async (): Promise<string[]> => (await (await ctx.get(`${apiBase}/content/gallery/${FOLDER}`, { headers })).json()).images || [],
    remove: async (img: string) => { await ctx.delete(`${apiBase}/content/gallery/${FOLDER}/${img.split("/").pop()}`, { headers }); },
    dispose: () => ctx.dispose()
  };
}

// Both upload tests count the images in one shared folder.
test.describe.configure({ mode: "serial" });

test("uploads a group photo through the gallery on disk storage", async ({ page }) => {
  const api = await galleryApi();
  const before = await api.list();
  try {
    await openSeedGroup(page);
    await page.getByTestId("edit-group-button").click();
    await page.getByTestId("change-photo-button").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Upload" }).click();
    await dialog.locator("#fileUpload").setInputFiles("public/images/logo.png");
    await expect(dialog.locator(".cropper-container")).toBeVisible({ timeout: 10000 });
    // The cropper hands back its image after a short debounce; Update before that is a no-op.
    await expect(async () => {
      const requested = page.waitForRequest((r) => r.url().includes("/content/gallery/requestUpload"), { timeout: 1000 });
      await dialog.locator("#cropperBox").getByRole("button", { name: "Update" }).click({ timeout: 1000 });
      await requested;
    }).toPass({ timeout: 15000 });

    await expect(dialog.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true", { timeout: 15000 });
    await expect(page.getByText(/upload failed/i)).toHaveCount(0);
    await expect.poll(async () => (await api.list()).length, { timeout: 15000 }).toBe(before.length + 1);
    const added = (await api.list()).find((img) => !before.includes(img))!;
    const tile = dialog.locator(`img[src$="${added}"]`);
    await expect(tile).toBeVisible({ timeout: 15000 });
    await expect.poll(() => tile.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  } finally {
    for (const img of (await api.list()).filter((i) => !before.includes(i))) await api.remove(img);
    await api.dispose();
  }
});

// A tiny valid PNG (2x1, opaque), so the batch path can decode and fit it to the dialog's shape.
const tinyPng = (r: number) => {
  const crcTable = Array.from({ length: 256 }, (_v, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf: Buffer) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, sum]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(32, 0); ihdr.writeUInt32BE(18, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(32 * 3, r)]);
  const raw = Buffer.concat(Array.from({ length: 18 }, () => row));
  return Buffer.concat([
    Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a
    ]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))
  ]);
};

test("uploads several photos at once through the gallery", async ({ page }) => {
  const api = await galleryApi();
  const before = await api.list();
  try {
    await openSeedGroup(page);
    await page.getByTestId("edit-group-button").click();
    await page.getByTestId("change-photo-button").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("tab", { name: "Upload" }).click();
    await expect(dialog.getByTestId("gallery-multi-upload-button")).toBeVisible();
    await dialog.getByTestId("gallery-multi-upload-input").setInputFiles([
      { name: "logo.png", mimeType: "image/png", buffer: readFileSync("public/images/logo.png") },
      { name: "batch-red.png", mimeType: "image/png", buffer: tinyPng(200) },
      { name: "batch-blue.png", mimeType: "image/png", buffer: tinyPng(40) }
    ]);

    await expect(dialog.getByRole("tab", { name: "Gallery" })).toHaveAttribute("aria-selected", "true", { timeout: 20000 });
    await expect(page.getByText(/could not be uploaded|upload failed/i)).toHaveCount(0);
    await expect.poll(async () => (await api.list()).length, { timeout: 15000 }).toBe(before.length + 3);
    const added = (await api.list()).filter((img) => !before.includes(img));
    for (const img of added) {
      const tile = dialog.locator(`img[src$="${img}"]`);
      await expect(tile).toBeVisible({ timeout: 15000 });
      await expect.poll(() => tile.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
    }
  } finally {
    for (const img of (await api.list()).filter((i) => !before.includes(i))) await api.remove(img);
    await api.dispose();
  }
});

test("shared template photos are searchable and open in the gallery cropper", async ({ page }) => {
  await openSeedGroup(page);
  await page.getByTestId("edit-group-button").click();
  await page.getByTestId("change-photo-button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Stock Photos" }).click();
  const photos = dialog.getByTestId("template-stock-photos");
  await expect(photos.getByRole("button")).toHaveCount(12);
  await photos.locator("img").evaluateAll(images => Promise.all(images.map(img => (img as HTMLImageElement).decode())));
  await dialog.getByRole("textbox").fill("choir");
  await expect(photos.getByRole("button")).toHaveCount(1);
  await photos.getByRole("button", { name: /parish choir/ }).click();
  await expect(dialog.getByRole("tab", { name: "Upload" })).toHaveAttribute("aria-selected", "true");
  await expect(dialog.locator(".cropper-container")).toBeVisible();
  await expect(dialog.locator(".cropper-canvas img")).toHaveAttribute("src", /chapel-choir\.webp/);
});
