import { request as pwRequest, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// Forms can ask for a file (a driver's licence, a Blue Card): the "File Upload" question takes one PDF, JPG or PNG.
// Files are kept privately in the church's own Google Drive, Dropbox or OneDrive, so the question type is offered only
// once one is connected. Staff open an uploaded file from the submission through a link minted on click.
const API = process.env.API_BASE || "http://localhost:8084";
const FORM_NAME = "Kids Volunteer Application Spec";
const DONALD_CLARK = "PER00000080";
const FILE_QUESTION = "Driver's Licence";

async function openFieldTypes(page: Page): Promise<Locator> {
  await page.locator("#questionBox").getByLabel("Field Type").click();
  const listbox = page.locator('[role="listbox"]');
  await listbox.waitFor({ state: "visible", timeout: 10000 });
  return listbox;
}

test.describe.serial("File Upload form questions", () => {
  let ctx: APIRequestContext;
  let auth: { headers: { Authorization: string } };
  let formId = "";
  let blueCardQuestionId = "";

  const removeStorage = async () => {
    const res = await ctx.get(`${API}/content/storage/providers`, auth);
    const rows: { id: string; provider: string }[] = res.ok() ? await res.json() : [];
    for (const row of rows.filter((r) => r.provider === "dropbox")) await ctx.delete(`${API}/content/storage/providers/${row.id}`, auth);
  };

  test.beforeAll(async () => {
    ctx = await pwRequest.newContext();
    const loginRes = await ctx.post(`${API}/membership/users/login`, { data: { email: "demo@b1.church", password: "password" } });
    expect(loginRes.ok()).toBeTruthy();
    const body = await loginRes.json();
    const uc = (body.userChurches || []).find((c: { church?: { id?: string } }) => c.church?.id === "CHU00000001") || body.userChurches?.[0];
    auth = { headers: { Authorization: "Bearer " + uc.jwt } };
    await removeStorage();

    const formRes = await ctx.post(`${API}/membership/forms`, { ...auth, data: [{ name: FORM_NAME, contentType: "person" }] });
    formId = (await formRes.json())?.[0]?.id;
    expect(formId).toBeTruthy();
    const qRes = await ctx.post(`${API}/membership/questions`, { ...auth, data: [{ formId, title: "Blue Card", fieldType: "Textbox", sort: 1 }] });
    blueCardQuestionId = (await qRes.json())?.[0]?.id;
    expect(blueCardQuestionId).toBeTruthy();
    // An answer as an earlier upload left it: the stored value is the file name.
    const subRes = await ctx.post(`${API}/membership/formsubmissions`, {
      ...auth,
      data: [{ formId, contentType: "person", contentId: DONALD_CLARK, submittedBy: DONALD_CLARK, answers: [{ questionId: blueCardQuestionId, value: "blue-card.pdf" }] }]
    });
    expect(subRes.ok()).toBeTruthy();
    const typeRes = await ctx.post(`${API}/membership/questions`, { ...auth, data: [{ id: blueCardQuestionId, formId, title: "Blue Card", fieldType: "File Upload", sort: 1 }] });
    expect(typeRes.ok()).toBeTruthy();
  });

  test.afterAll(async () => {
    if (formId) await ctx.delete(`${API}/membership/forms/${formId}`, auth);
    await removeStorage();
    await ctx?.dispose();
  });

  test("the question type is not offered until the church connects storage", async ({ page }) => {
    await page.goto(`/forms/${formId}`);
    await page.getByRole("button", { name: "Add question" }).click();
    const listbox = await openFieldTypes(page);
    await expect(listbox.getByRole("option", { name: "Payment" })).toBeVisible();
    await expect(listbox.getByRole("option", { name: "File Upload" })).toHaveCount(0);
  });

  test("with Dropbox connected, a File Upload question can be added and says where files go", async ({ page }) => {
    const connectRes = await ctx.post(`${API}/content/storage/providers`, { ...auth, data: [{ provider: "dropbox", enabled: true }] });
    expect(connectRes.ok()).toBeTruthy();

    await page.goto(`/forms/${formId}`);
    await page.getByRole("button", { name: "Add question" }).click();
    const listbox = await openFieldTypes(page);
    await listbox.getByRole("option", { name: "File Upload" }).click();
    await listbox.waitFor({ state: "hidden", timeout: 10000 });
    await expect(page.getByTestId("file-upload-helper")).toHaveText("Files are saved to your church's connected storage (Dropbox). Only staff who manage this form can open them.");

    await page.locator('[data-testid="question-title-input"] input').fill(FILE_QUESTION);
    await page.locator("#questionBox button", { hasText: /^Save$/ }).click();
    await page.locator("#questionBox").waitFor({ state: "hidden", timeout: 15000 });
    await expect(page.locator("table tbody tr").filter({ hasText: FILE_QUESTION }).first()).toBeVisible({ timeout: 10000 });

    await expect.poll(async () => {
      const res = await ctx.get(`${API}/membership/questions/?formId=${formId}`, auth);
      const questions: { title: string; fieldType: string }[] = await res.json();
      return questions.find((q) => q.title === FILE_QUESTION)?.fieldType;
    }, { timeout: 10000 }).toBe("File Upload");
  });

  test("submissions show the uploaded file's name as a link to open it", async ({ page }) => {
    await page.goto(`/forms/${formId}`);
    await page.getByText("Form Submissions", { exact: true }).first().click();
    await expect(page.getByText("Form Submission Results")).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId(`form-file-link-${blueCardQuestionId}`).first()).toHaveText("blue-card.pdf");
  });
});
