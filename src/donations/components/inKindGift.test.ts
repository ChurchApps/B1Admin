import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isNoAmountInKind, statementMethod } from "./inKindGift.ts";

describe("isNoAmountInKind", () => {
  it("is true only for an In-Kind gift with an empty or zero amount", () => {
    assert.equal(isNoAmountInKind("In-Kind", undefined), true);
    assert.equal(isNoAmountInKind("In-Kind", 0), true);
    assert.equal(isNoAmountInKind("In-Kind", 25), false);
    assert.equal(isNoAmountInKind("Check", 0), false);
    assert.equal(isNoAmountInKind(undefined, 0), false);
  });

  it("is false for a negative amount, which still counts toward totals", () => {
    assert.equal(isNoAmountInKind("In-Kind", -25), false);
  });
});

describe("statementMethod", () => {
  it("names the item on an In-Kind gift with no amount", () => {
    assert.equal(statementMethod("In-Kind", "Upright piano", 0), "In-Kind - Upright piano");
    assert.equal(statementMethod("In-Kind", undefined, 0), "In-Kind");
  });

  it("prints the check number on a check gift that has one", () => {
    assert.equal(statementMethod("Check", "1042", 0), "Check - 1042");
    assert.equal(statementMethod("Check", "1042", 50), "Check - 1042");
    assert.equal(statementMethod("Check", " 1042 ", 50), "Check - 1042");
    assert.equal(statementMethod("Check", "1042", 50, "Cheque"), "Cheque - 1042");
    assert.equal(statementMethod("Check", undefined, 50), "Check");
    assert.equal(statementMethod("Check", "  ", 50), "Check");
  });

  it("does not repeat the number on the receipt, which passes the joined text", () => {
    assert.equal(statementMethod("Check - 1042", "1042", 50), "Check - 1042");
  });

  it("leaves the details off every other gift", () => {
    assert.equal(statementMethod("In-Kind", "Upright piano", 500), "In-Kind");
    assert.equal(statementMethod("Card", "4242", 50), "Card");
  });
});
