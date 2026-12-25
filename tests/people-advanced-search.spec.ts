import { peopleTest as test, expect } from "./helpers/test-fixtures";

test("canceling an attendance edit keeps the saved group and date range", async ({ page }) => {
  await page.route(/\/membership\/groups$/, route => route.fulfill({ json: [{ id: "G1", name: "Thursday Choir" }] }));
  await page.route(/\/attendancerecords\/search\?/, route => route.fulfill({ json: [{ personId: "P1" }, { personId: "P2" }] }));
  await page.route("**/people/advancedSearch", route => route.fulfill({ json: [] }));
  const search = page.locator("#peopleSearch");
  await search.getByRole("button", { name: "Advanced", exact: true }).click();
  await search.getByText("Activity", { exact: true }).click();
  await search.getByText("Member Attendance", { exact: true }).locator('xpath=preceding-sibling::span//input[@type="checkbox"]').click();
  const dialog = page.getByRole("dialog").filter({ hasText: "Member Attendance" });
  await dialog.getByRole("combobox", { name: "Type" }).click();
  await page.getByRole("option", { name: "has attended (group)" }).click();
  await dialog.getByRole("combobox", { name: "Group" }).click();
  await page.getByRole("option", { name: "Thursday Choir" }).click();
  await dialog.getByLabel("From").fill("2025-04-01");
  await dialog.getByLabel("To").fill("2025-04-30");

  const attendees = page.waitForRequest(/\/attendancerecords\/search\?/);
  const submitted = page.waitForRequest(request => request.url().endsWith("/people/advancedSearch") && request.method() === "POST");
  await dialog.getByRole("button", { name: "Save" }).click();
  const params = new URL((await attendees).url()).searchParams;
  expect(Object.fromEntries(params)).toMatchObject({ groupId: "G1", startDate: "2025-04-01", endDate: "2025-04-30" });
  expect((await submitted).postDataJSON()).toEqual([{ field: "id", operator: "in", value: "P1,P2" }]);

  const edit = search.getByRole("button", { name: "Thursday Choir" });
  await edit.click();
  await dialog.getByLabel("From").fill("2024-01-01");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await edit.click();
  await expect(dialog.getByLabel("From")).toHaveValue("2025-04-01");
  await expect(dialog.getByLabel("To")).toHaveValue("2025-04-30");
  await expect(dialog.getByRole("combobox", { name: "Group" })).toHaveText("Thursday Choir");
});
