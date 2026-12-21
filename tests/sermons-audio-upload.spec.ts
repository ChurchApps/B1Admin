import { sermonsTest as test, expect } from "./helpers/test-fixtures";

// A sermon's audio file can be uploaded while the sermon is being created, and the link it gets plays without signing in
// (the <audio> player and podcast apps send no token).
test.describe("Sermon audio upload", () => {
  test("uploads audio on a new sermon and serves it publicly", async ({ page, playwright }) => {
    const title = "Zacchaeus Audio Sermon " + Date.now();
    await page.locator('[data-testid="add-sermon-button"]').click();
    await page.locator("li").getByText("Add Sermon").click();
    await page.locator('[name="publishDate"]').fill("2025-12-09");
    await page.locator('[name="title"]').fill(title);
    await page.locator('[data-testid="file-upload-input"]').setInputFiles({ name: "zacchaeus.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("ID3 zacchaeus audio") });
    await page.getByRole("button", { name: "Save" }).click();

    const sermonRow = page.locator("tr").filter({ hasText: title });
    await expect(sermonRow).toHaveCount(1, { timeout: 15000 });
    await sermonRow.locator('[data-testid^="edit-sermon-"]').click();
    const audio = page.locator('[name="audioUrl"]');
    await expect(audio).toHaveValue(/\/files\/sermon\/.+\/zacchaeus\.mp3/, { timeout: 10000 });

    const anonymous = await playwright.request.newContext();
    const response = await anonymous.get(await audio.inputValue());
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe("ID3 zacchaeus audio");
    await anonymous.dispose();
  });
});
