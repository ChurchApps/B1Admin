import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { indexStatementDonations, statementDonations } from "./statementDonations.ts";

const funds = [{ id: "general", name: "General", taxDeductible: true }, { id: "camp", name: "Camp", taxDeductible: false }, { id: "legacy", name: "Legacy" }];

describe("statementDonations", () => {
  it("drops a gift made only to non-deductible funds", () => {
    const donations = [{ id: "d1" }, { id: "d2" }];
    const fundDonations = [{ donationId: "d1", fundId: "general" }, { donationId: "d2", fundId: "camp" }];
    assert.deepEqual(statementDonations(donations, fundDonations, funds).map((d) => d.id), ["d1"]);
  });

  it("keeps a split gift that is partly deductible, a gift with no fund rows, and funds without the flag", () => {
    const donations = [{ id: "split" }, { id: "none" }, { id: "legacy" }, { id: "removed" }];
    const fundDonations = [
      { donationId: "split", fundId: "camp" },
      { donationId: "split", fundId: "general" },
      { donationId: "legacy", fundId: "legacy" },
      { donationId: "removed", fundId: "deleted-fund" }
    ];
    assert.deepEqual(statementDonations(donations, fundDonations, funds).map((d) => d.id), ["split", "none", "legacy", "removed"]);
  });
});

describe("indexStatementDonations", () => {
  it("keeps split lines together in gift order without including rows for filtered gifts", () => {
    const gifts = [{ id: "split", personId: "a" }, { id: "other", personId: "b" }, { id: "later", personId: "a" }];
    const rows = [
      { donationId: "later", amount: 10 },
      { donationId: "split", amount: 15 },
      { donationId: "excluded", amount: 80 },
      { donationId: "split", amount: 20 }
    ];
    const { byPerson, byDonation, totalAmount } = indexStatementDonations(gifts, rows);
    assert.deepEqual(byPerson.get("a"), [gifts[0], gifts[2]]);
    assert.deepEqual(byDonation.get("split"), [rows[1], rows[3]]);
    assert.deepEqual(byDonation.get("other"), []);
    assert.equal(byDonation.has("excluded"), false);
    assert.equal(totalAmount, 45);
  });

  it("counts anonymous gifts in the summary without creating a donor file", () => {
    const { byPerson, totalAmount } = indexStatementDonations([{ id: "anon" }], [{ donationId: "anon", amount: 25 }]);
    assert.equal(byPerson.size, 0);
    assert.equal(totalAmount, 25);
  });
});
