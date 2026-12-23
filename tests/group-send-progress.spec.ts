import type { Page } from "@playwright/test";
import { peopleTest as test, expect } from "./helpers/test-fixtures";
import { SEED_GROUP, openSeedGroup } from "./helpers/fixtures";

// The Api finishes a large group send in the background. Sends are stubbed so nothing leaves the machine.
const progress = (pendingCount: number) => ({ jobId: "JOB00000001", finished: pendingCount === 0, totalMembers: 310, recipientCount: 300, successCount: 300 - pendingCount, failCount: 0, pendingCount, optedOutCount: 4, noEmailCount: 6 });

async function openEmailDialog(page: Page) {
  await page.route("**/emailTemplates/sendStatus", (route) => route.fulfill({ json: { approved: true, paused: false, remaining: 1000 } }));
  await page.route("**/emailTemplates/preview/*", (route) => route.fulfill({ json: { totalMembers: 310, eligibleCount: 300, optedOutCount: 4, noEmailCount: 6 } }));
  await openSeedGroup(page, SEED_GROUP);
  const dialog = page.getByRole("dialog");
  // The group page can still be loading its panels when the button first shows, which drops the click.
  await expect(async () => {
    if (!(await dialog.isVisible())) await page.getByTestId("email-group-button").click();
    await expect(dialog).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15000 });
  await expect(dialog.getByText("4 unsubscribed from group email and will be skipped.")).toBeVisible();
  await dialog.getByLabel("Subject").fill("News");
  await dialog.getByRole("button", { name: "Church Name" }).nth(1).click();
  return dialog;
}

test.describe("Large group sends", () => {
  test("shows progress until the background send is finished", async ({ page }) => {
    let checks = 0;
    await page.route("**/emailTemplates/send", (route) => route.fulfill({ json: progress(240) }));
    await page.route("**/emailTemplates/send/JOB00000001", (route) => route.fulfill({ json: progress(++checks > 1 ? 0 : 100) }));
    const dialog = await openEmailDialog(page);
    await dialog.getByRole("button", { name: "Send Email" }).click();
    await expect(dialog.getByTestId("send-progress")).toContainText("240 to go");
    await expect(dialog.getByText("Sent to 60 of 300 recipients.")).toBeVisible();
    await expect(dialog.getByText("Sent to 300 of 300 recipients.")).toBeVisible({ timeout: 15000 });
    await expect(dialog.getByTestId("send-progress")).toHaveCount(0);
    await expect(dialog.getByTestId("email-opted-out")).toContainText("4 skipped");
  });

  test("sends the same key again when the first answer was lost", async ({ page }) => {
    const keys: string[] = [];
    await page.route("**/emailTemplates/send", async (route) => {
      keys.push(route.request().postDataJSON().sendKey);
      if (keys.length === 1) await route.abort();
      else await route.fulfill({ json: progress(0) });
    });
    const dialog = await openEmailDialog(page);
    const send = dialog.getByRole("button", { name: "Send Email" });
    await send.click();
    await expect.poll(() => keys.length).toBe(1);
    await expect(send).toBeEnabled();
    await send.click();
    await expect(dialog.getByText("Sent to 300 of 300 recipients.")).toBeVisible();
    expect(keys[0]).toMatch(/^[0-9a-f]{32}$/);
    expect(keys[1]).toBe(keys[0]);
  });
});
