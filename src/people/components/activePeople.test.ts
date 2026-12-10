import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { criteriaNameStatus, isActivePerson } from "./activePeople.ts";

describe("isActivePerson", () => {
  it("hides Inactive and Deceased in any case", () => {
    assert.equal(isActivePerson({ membershipStatus: "Inactive" }), false);
    assert.equal(isActivePerson({ membershipStatus: "deceased" }), false);
  });
  it("keeps other statuses and people with no status", () => {
    assert.equal(isActivePerson({ membershipStatus: "Member" }), true);
    assert.equal(isActivePerson({ membershipStatus: "Visitor" }), true);
    assert.equal(isActivePerson({}), true);
  });
});

describe("criteriaNameStatus", () => {
  it("is false with no criteria or a name-only search", () => {
    assert.equal(criteriaNameStatus(null), false);
    assert.equal(criteriaNameStatus([{ field: "displayName", operator: "contains", value: "Clark" }]), false);
    assert.equal(criteriaNameStatus({ lastName: { field: "lastName", operator: "equals", value: "Clark" } }), false);
  });
  it("is true for a condition list or advanced filter on membership status", () => {
    assert.equal(criteriaNameStatus([{ field: "membershipStatus", operator: "equals", value: "Inactive" }]), true);
    assert.equal(criteriaNameStatus({ membershipStatus: { field: "membershipStatus", operator: "in", value: "[\"Inactive\"]" } }), true);
  });
  it("finds a membership status rule in a server-evaluated list, including nested groups", () => {
    assert.equal(criteriaNameStatus(null, { match: "any", conditions: [{ provider: "person", field: "lastName", value: "x" }] }), false);
    assert.equal(criteriaNameStatus(null, { match: "any", conditions: [], groups: [{ match: "all", conditions: [{ provider: "person", field: "membershipStatus", value: "Inactive" }] }] }), true);
  });
});
