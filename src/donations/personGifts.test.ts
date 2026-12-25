import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { giftAmount, personLedger } from "./personGifts.ts";

describe("person giving ledger", () => {
  it("uses each allocated fund amount, including zero, in the original order", () => {
    const first = { id: "gift", donationDate: "2025-06-30", amount: 100, fund: { id: "a", name: "First", amount: 65 } };
    const second = { ...first, fund: { id: "b", name: "Second", amount: 35 } };
    const zero = { ...first, fund: { id: "c", name: "Third", amount: 0 } };
    const refund = { id: "refund", donationDate: "2025-07-01", amount: -20 };
    const ledger = personLedger([first, refund, second, zero], 7);
    assert.deepEqual(ledger.dataYears, [2025, 2024]);
    assert.deepEqual(ledger.byYear.get(2024), [first, second, zero]);
    assert.deepEqual(ledger.byYear.get(2025), [refund]);
    assert.equal(ledger.lifetime, 80);
    assert.equal(giftAmount(zero), 0);
  });

  it("keeps an undated amount in the lifetime total without creating an extra year", () => {
    const donation = { id: "day", donationDate: "2024-01-01T00:00:00Z", amount: 50 };
    const ledger = personLedger([{ amount: 20 }, donation, {}], 1);
    assert.equal(ledger.lifetime, 70);
    assert.deepEqual(ledger.dataYears, [2024]);
    assert.deepEqual(ledger.byYear.get(2024), [donation]);
  });
});
