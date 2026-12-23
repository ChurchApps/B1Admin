import { test, expect } from "@playwright/test";
import { login } from "./helpers/auth";

test("Live Check-in separates active rosters from pickup history and confirms broadcasts", async ({ page }) => {
  await login(page);
  const session = { groupId: "preschool", serviceTimeId: "early" };
  await page.route("**/visits/station?*", route => route.fulfill({ json: {
    rooms: [{ id: "preschool", name: "Preschool", total: 1, capacity: 2, volunteers: 0, minVolunteers: 1, times: ["early"] }],
    times: [{ id: "early", name: "9 am" }],
    visits: [
      { id: "a", personId: "PER00000029", visitSessions: [{ session }] },
      { id: "b", personId: "PER00000030", visitSessions: [{ session }], checkoutTime: "2026-12-18T11:00:00Z", checkedOutBy: "Emily Davis" }
    ],
    date: "2026-12-18"
  } }));
  let sent = 0;
  await page.route("**/checkin/broadcast**", route => {
    sent++;
    return route.fulfill({ json: { sent: 1 } });
  });
  await page.goto("/attendance");
  await page.getByTestId("attendance-live").click();
  await expect(page.getByRole("button", { name: /Preschool.*Need 1 more/ })).toBeVisible();
  await page.getByRole("tab", { name: "Evacuation roster" }).click();
  await page.getByRole("button", { name: "Freeze roster" }).click();
  await expect(page.locator("#evacuation-list")).toContainText("Olivia Davis");
  await expect(page.locator("#evacuation-list")).not.toContainText("Noah Davis");
  await page.getByRole("button", { name: "Resume live" }).click();
  await page.getByRole("button", { name: "Emergency broadcast" }).click();
  await page.getByLabel("Message").fill("Demo only");
  const submit = page.getByRole("button", { name: "Send broadcast" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("Type SEND").fill("SEND");
  await expect(submit).toBeEnabled();
  await page.getByRole("button", { name: "Cancel" }).click();
  expect(sent).toBe(0);
  await page.getByRole("tab", { name: "Pickup history" }).click();
  await expect(page.getByText("Noah Davis")).toBeVisible();
  await expect(page.getByText(/Picked up by Emily Davis/)).toBeVisible();
});

test("Live Check-in and the jump menu follow the language", async ({ page }) => {
  await login(page);
  // Stands in for a translated file: other languages are filled in after these strings land.
  await page.route("**/locales/en.json*", async route => {
    const json = await (await route.fetch()).json();
    if (!json.attendance?.liveCheckin) return route.fulfill({ json }); // the shared apphelper file
    json.attendance.liveCheckin.title = "Registro en vivo";
    json.attendance.liveCheckin.evacuationRoster = "Lista de evacuación";
    json.components.commandPalette.placeholder = "Buscar o ir a…";
    return route.fulfill({ json });
  });
  await page.goto("/attendance");
  await page.getByTestId("attendance-live").click();
  await expect(page.getByRole("heading", { name: "Registro en vivo" })).toBeVisible({ timeout: 20000 });
  await expect(page.getByRole("tab", { name: "Lista de evacuación" })).toBeVisible();
  await page.getByTestId("command-palette-open").click();
  await expect(page.getByPlaceholder("Buscar o ir a…")).toBeVisible();
});
