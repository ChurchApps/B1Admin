import { loggedInTest as test, expect } from "./helpers/test-fixtures";

// A day deleted from a recurring event is stored as an exception date. The Availability page
// must free the room on that day instead of expanding the repeat rule over it.
test.use({ timezoneId: "UTC" });

const now = new Date();
const thisMonth = (day: number, hour: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), day, hour));

const dailyBooking = {
  id: "EBD1",
  eventId: "EVD1",
  roomId: "RMD1",
  status: "approved",
  setupMinutes: 0,
  teardownMinutes: 0,
  eventTitle: "Deleted Day Test",
  roomName: "Deleted Day Hall",
  eventStart: thisMonth(8, 14).toISOString(),
  eventEnd: thisMonth(8, 15).toISOString(),
  eventRecurrenceRule: "FREQ=DAILY;COUNT=7",
  eventExceptionDates: [thisMonth(11, 14).toISOString()]
};

test.describe("Availability deleted occurrences", () => {
  test("does not show the room booked on a day deleted from the series", async ({ page }) => {
    await page.route(/\/content\/eventBookings\/calendar/, (route) => route.fulfill({ json: [dailyBooking] }));
    await page.goto("/calendars/availability");
    const booked = page.locator(".rbc-month-view .rbc-event", { hasText: "Deleted Day Test" });
    await expect(booked.first()).toBeVisible({ timeout: 15000 });
    // Seven days in the series, one deleted.
    await expect(booked).toHaveCount(6);
  });
});
