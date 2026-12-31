import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextBatch } from "./nextBatch.ts";

// Support #1891: "Save and add another" fills in the next week's batch.
describe("nextBatch", () => {
  it("moves the date one week on, across a month and a year", () => {
    assert.equal(nextBatch("", "2027-03-01").date, "2027-03-08");
    assert.equal(nextBatch("", "2027-01-29").date, "2027-02-05");
    assert.equal(nextBatch("", "2026-12-27").date, "2027-01-03");
  });

  it("counts a trailing number up", () => {
    assert.equal(nextBatch("Week 1", "2027-03-07").name, "Week 2");
    assert.equal(nextBatch("Week 9", "2027-03-07").name, "Week 10");
    assert.equal(nextBatch("Batch 01", "2027-03-07").name, "Batch 02");
  });

  it("counts Week 1 up even when the batch is dated the 1st", () => {
    assert.equal(nextBatch("Week 1", "2027-08-01").name, "Week 2");
  });

  it("moves a date at the end of the name with the batch", () => {
    assert.equal(nextBatch("Sunday AM - 2026-01-26", "2026-01-26", "en").name, "Sunday AM - 2026-02-02");
    assert.equal(nextBatch("Kollekte 5. Jan.", "2026-01-05", "de").name, "Kollekte 12. Jan.");
    assert.equal(nextBatch("Week 15", "2027-08-05", "en").name, "Week 16");
    assert.equal(nextBatch("Sunday Offering - Jan 5", "2027-01-05", "en").name, "Sunday Offering - Jan 12");
    assert.equal(nextBatch("Offering January 29", "2027-01-29", "en").name, "Offering February 5");
  });

  it("keeps a name with no trailing number, or a numeric date, as typed", () => {
    assert.equal(nextBatch("", "2027-03-07").name, "");
    assert.equal(nextBatch("Sunday Offering", "2027-03-07").name, "Sunday Offering");
    assert.equal(nextBatch("Offering 3/7", "2027-03-07").name, "Offering 3/7");
    assert.equal(nextBatch("Offering 2027-03-01", "2027-03-07").name, "Offering 2027-03-01");
  });

  it("leaves an empty date empty", () => {
    assert.deepEqual(nextBatch("Week 1", ""), { name: "Week 2", date: "" });
  });
});
