import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { contributionRows, groupByPerson, indexStatementDonations, statementCsv, statementDetails, statementDonations } from "./statementDonations.ts";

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

describe("giving statement details", () => {
  const donations = [
    { id: "a", personId: "p1", donationDate: "2026-05-06", memo: 'Thank you, "Pat"', notes: "staff only" },
    { id: "b", personId: "p1", donationDate: "2026-01-01", method: "Check", methodDetails: "123" },
    { id: "c", personId: "p2", donationDate: "2026-02-01" },
    { id: "d", donationDate: "2026-02-01" }
  ];
  const allocations = [
    { donationId: "a", fundId: "camp", amount: 20 },
    { donationId: "c", fundId: "general", amount: 40 },
    { donationId: "missing", fundId: "general", amount: 500 },
    { donationId: "b", fundId: "general", amount: 10 },
    { donationId: "a", fundId: "general", amount: 5 },
    { donationId: "b", fundId: "general", amount: -2 },
    { donationId: "d", fundId: "unlisted", amount: 12 }
  ];

  it("keeps all parts of split gifts and deducts refunds without exposing internal notes", () => {
    const rows = contributionRows(donations, allocations, funds);
    assert.equal(rows.length, 6);
    assert.equal(rows[0].memo, donations[0].memo);
    assert.equal("notes" in rows[0], false);
    assert.equal(rows[0].taxDeductible, false);
    assert.equal(rows[5].fund, undefined);
    assert.equal(rows[5].taxDeductible, true);
    const byPerson = groupByPerson(rows);
    assert.deepEqual([...byPerson.keys()], ["p1", "p2"]);
    const first = statementDetails(byPerson.get("p1") || []);
    assert.equal(first.totalContributions, 33);
    assert.deepEqual(first.fundTotals, [{ fund: "Camp", total: 20 }, { fund: "General", total: 13 }]);
    assert.equal(statementDetails(byPerson.get("p2") || []).totalContributions, 40);
  });

  it("sorts print-all details by date without changing the original donation or fund order", () => {
    const rows = groupByPerson(contributionRows(donations, allocations, funds)).get("p1") || [];
    const sorted = statementDetails(rows, "date");
    assert.deepEqual(sorted.contributions.map((row) => row.amount), [10, -2, 20, 5]);
    assert.deepEqual(sorted.fundTotals.map((row) => row.fund), ["Camp", "General"]);
    assert.deepEqual(statementDetails(rows).contributions.map((row) => row.amount), [20, 10, 5, -2]);
    assert.deepEqual(statementDetails([]), { contributions: [], totalContributions: 0, fundTotals: [] });
  });

  it("writes one CSV line per allocation in donation order and quotes commas, quotes and line breaks", () => {
    const { byPerson, byDonation } = indexStatementDonations(donations, allocations);
    const csv = statementCsv(byPerson.get("p1") || [], byDonation, new Map([["camp", "Summer\nCamp"], ["general", "General"]]));
    assert.equal(csv, [
      "amount,donationDate,fundName,method,methodDetails,memo",
      '20,2026-05-06,"Summer\nCamp",,,"Thank you, ""Pat"""',
      '5,2026-05-06,General,,,"Thank you, ""Pat"""',
      "10,2026-01-01,General,Check,123,",
      "-2,2026-01-01,General,Check,123,"
    ].join("\n"));
  });
});
