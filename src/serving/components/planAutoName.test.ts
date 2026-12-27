import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planNameForDate } from "./planAutoName.ts";

const day = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12, 0, 0);
const first = day(2027, 1, 3);
const rename = (name: string, date = day(2027, 1, 10), locale = "en-US") => planNameForDate(name, first, date, locale);

describe("planNameForDate", () => {
  it("keeps the format the date was typed in", () => {
    assert.equal(rename("Jan 3, 2027"), "Jan 10, 2027");
    assert.equal(rename("Jan 03, 2027", day(2027, 2, 7)), "Feb 07, 2027");
    assert.equal(rename("January 3, 2027"), "January 10, 2027");
    assert.equal(rename("January 3, 2027", day(2027, 2, 7)), "February 7, 2027");
    assert.equal(rename("January 03, 2027"), "January 10, 2027");
    assert.equal(rename("January 03, 2027", day(2027, 2, 7)), "February 07, 2027");
    assert.equal(rename("Sunday, January 3, 2027"), "Sunday, January 10, 2027");
    assert.equal(rename("Sunday, January 3, 2027", day(2027, 1, 6)), "Wednesday, January 6, 2027");
    assert.equal(rename("1/3/2027"), "1/10/2027");
    assert.equal(rename("01/03/2027"), "01/10/2027");
    assert.equal(rename("2027-01-03"), "2027-01-10");
  });

  it("keeps the text around the date", () => {
    assert.equal(rename("Jan 3, 2027 - Communion"), "Jan 10, 2027 - Communion");
    assert.equal(rename("Worship 1/3/2027"), "Worship 1/10/2027");
  });

  it("leaves a name without the first date alone", () => {
    assert.equal(rename("Christmas Eve"), "Christmas Eve");
    assert.equal(rename("11/3/2027"), "11/3/2027");
    assert.equal(rename("Jan 4, 2027"), "Jan 4, 2027");
    assert.equal(rename(""), "");
  });

  it("finds a whole date after a partial match", () => {
    assert.equal(rename("11/3/2027 and 1/3/2027"), "11/3/2027 and 1/10/2027");
  });

  it("follows a day-first region", () => {
    assert.equal(rename("3 January 2027", undefined, "en-GB"), "10 January 2027");
    assert.equal(rename("3 Jan 2027", undefined, "en-GB"), "10 Jan 2027");
    assert.equal(rename("03/01/2027", undefined, "en-GB"), "10/01/2027");
  });

  it("falls back to en-US for a bad locale", () => {
    assert.equal(rename("Jan 3, 2027", undefined, "not a locale"), "Jan 10, 2027");
  });
});
