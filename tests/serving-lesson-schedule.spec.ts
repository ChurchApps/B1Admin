import type { Page } from "@playwright/test";
import type { PlanInterface } from "../src/helpers/Interfaces";
import { loggedInTest as test, expect } from "./helpers/test-fixtures";

const study = "/lessons/program/study";
const weeks = ["First week", "Second week"].map((title, index) => ({ type: "folder", id: "lesson" + index, title, path: study + "/lesson" + index, isLeaf: false }));

async function openSchedule(page: Page, mode: "Schedule Lesson" | "Bulk Schedule") {
  const saved: PlanInterface[] = [];
  let loads = 0;
  await page.route("**/doing/plans/types/PLT00000002", (route) => {
    loads++;
    return route.fulfill({ json: [] });
  });
  await page.route("**/doing/plans", (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const [plan] = route.request().postDataJSON();
    saved.push(plan);
    return route.fulfill({ json: [{ ...plan, id: "plan" + saved.length }] });
  });
  await page.route("**/providerProxy/browse", (route) => {
    const { path } = route.request().postDataJSON();
    if (!path || path === study) return route.fulfill({ json: weeks });
    const index = weeks.findIndex((week) => week.path === path);
    const venue = { type: "folder", id: "venue" + index, title: index === 0 ? "Elementary" : "Preschool", path: path + "/venue" + index, isLeaf: true };
    return route.fulfill({ json: index >= 0 ? [venue] : [] });
  });
  await page.goto("/serving/planTypes/PLT00000002");
  await page.getByTestId("schedule-lesson-button").first().click();
  await page.getByRole("menuitem", { name: mode }).click();
  await page.getByRole("button", { name: "Select Lesson" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("First week", { exact: true }).click();
  await dialog.getByText("Elementary", { exact: true }).click();
  await dialog.getByRole("button", { name: "Associate Lesson" }).click();
  await expect(dialog).toBeHidden();
  return { saved, loads: () => loads };
}

test("saving one lesson keeps the lesson title and venue and refreshes the plan list once", async ({ page }) => {
  const { saved, loads } = await openSchedule(page, "Schedule Lesson");
  const before = loads();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("schedule-lesson-button").first()).toBeVisible();
  await expect.poll(loads).toBe(before + 1);
  expect(saved).toHaveLength(1);
  expect(saved[0]).toMatchObject({
    planTypeId: "PLT00000002",
    ministryId: "GRP0000000a",
    serviceOrder: true,
    providerId: "lessonschurch",
    providerPlanName: "First week",
    providerPlanId: weeks[0].path + "/venue0",
    contentType: "provider",
    contentId: "venue0"
  });
});

test("bulk scheduling uses each week's venue and keeps weekly dates", async ({ page }) => {
  const { saved } = await openSchedule(page, "Bulk Schedule");
  await expect(page.getByRole("row", { name: /Second week/ })).toContainText("Preschool");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByTestId("schedule-lesson-button").first()).toBeVisible();
  expect(saved.map((plan) => plan.providerPlanName)).toEqual(["First week", "Second week"]);
  expect(saved.map((plan) => plan.contentId)).toEqual(["venue0", "venue1"]);
  const dates = saved.map((plan) => new Date(plan.serviceDate!).getTime());
  expect(Math.round((dates[1] - dates[0]) / 86400000)).toBe(7);
});
