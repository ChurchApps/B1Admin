import type { Page } from "@playwright/test";
import { settingsTest as test, peopleTest, expect } from "./helpers/test-fixtures";
import { openPersonRow, SEED_PEOPLE } from "./helpers/fixtures";

// ChurchAppsSupport#1814: a designed email pasted into HTML Source keeps its tables, colors and images.
const DESIGN = [
  "<style>.brand { letter-spacing: 1px; }</style>",
  "<table width=\"100%\" style=\"background-color: rgb(15, 61, 92);\"><tbody><tr>",
  "<td style=\"padding: 24px; text-align: center;\"><h1 class=\"brand\" style=\"color: rgb(245, 196, 81);\">Welcome {{firstName}}</h1></td>",
  "</tr></tbody></table>"
].join("");

const sourceBox = (page: Page) => page.getByPlaceholder("Enter HTML code...");
const emailBody = (page: Page, frame: string) => page.frameLocator(`iframe[title='${frame}']`);

const expectDesign = async (page: Page, frame: string) => {
  const body = emailBody(page, frame);
  await expect(body.locator("table")).toHaveCSS("background-color", "rgb(15, 61, 92)");
  await expect(body.locator("td")).toHaveCSS("padding-top", "24px");
  await expect(body.locator("h1")).toHaveCSS("color", "rgb(245, 196, 81)");
  await expect(body.locator("h1")).toHaveCSS("letter-spacing", "1px");
};

test("custom HTML keeps its design in the editor, the preview and after saving", async ({ page }) => {
  const name = "Branded Welcome " + Date.now().toString().slice(-6);
  await page.goto("/settings/email-templates");
  await page.getByTestId("new-email-template-button").click();
  await page.getByLabel("Template Name").fill(name);
  await page.getByLabel("Subject", { exact: true }).fill("Welcome");

  await page.getByRole("button", { name: "HTML Source" }).click();
  await sourceBox(page).fill(DESIGN);
  await page.getByRole("button", { name: "Visual Editor" }).click();

  await page.getByRole("button", { name: "Preview" }).click();
  await expectDesign(page, "Email preview");
  await expect(emailBody(page, "Email preview").locator("h1")).toHaveText("Welcome John");
  await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();

  await expectDesign(page, "Custom HTML");
  await expect(page.getByText("This email uses custom HTML. Use HTML Source to edit it.")).toBeVisible();

  // A chip clicked in HTML Source lands at the caret and leaves the source open.
  await page.getByRole("button", { name: "HTML Source" }).click();
  await expect(sourceBox(page)).toHaveValue(DESIGN);
  await sourceBox(page).evaluate((el: HTMLTextAreaElement) => { el.focus(); const at = el.value.indexOf("</h1>"); el.setSelectionRange(at, at); });
  await page.locator("div", { has: page.getByText("Insert merge field into body:", { exact: true }) }).last().getByText("Last Name", { exact: true }).click();
  const edited = DESIGN.replace("</h1>", "{{lastName}}</h1>");
  await expect(sourceBox(page)).toHaveValue(edited);

  // Saving with HTML Source still open keeps what was typed there.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const row = page.locator("tr", { hasText: name });
  await expect(row).toBeVisible({ timeout: 10000 });
  await row.getByRole("button", { name: "Edit" }).click();
  await expectDesign(page, "Custom HTML");
  await page.getByRole("button", { name: "HTML Source" }).click();
  await expect(sourceBox(page)).toHaveValue(edited);
});

peopleTest("a custom HTML template loaded into a person's email is sent unchanged", async ({ page }) => {
  const template = { id: "tplCustom01", name: "Branded Welcome", subject: "Welcome", category: "General" };
  let posted: { htmlContent?: string } | null = null;
  // Never send real email: answer the approval check, the template and the send itself locally.
  await page.route("**/emailTemplates", (route) => route.fulfill({ json: [template] }));
  await page.route("**/emailTemplates/" + template.id, (route) => route.fulfill({ json: { ...template, htmlContent: DESIGN } }));
  await page.route("**/emailTemplates/sendStatus", (route) => route.fulfill({ json: { approved: true, paused: false, remaining: 100 } }));
  await page.route("**/emailTemplates/send", async (route) => {
    posted = route.request().postDataJSON();
    await route.fulfill({ json: { recipientCount: 1, successCount: 1, failCount: 0, noEmailCount: 0, totalMembers: 1 } });
  });

  await openPersonRow(page, SEED_PEOPLE.DONALD);
  await page.getByTestId("email-person-button").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox").click();
  await page.getByRole("option", { name: "Branded Welcome" }).click();
  await expectDesign(page, "Custom HTML");
  await dialog.getByRole("button", { name: "Send Email" }).click();
  await expect(dialog.getByText("Sent to 1 of 1 recipient.")).toBeVisible({ timeout: 10000 });
  expect(posted!.htmlContent).toBe(DESIGN);
});
