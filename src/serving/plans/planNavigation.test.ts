import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getAdjacentPlans, getLatestPlan } from "./planNavigation.ts";

const plans = [
  { id: "p3", name: "Nov 15", serviceDate: "2026-11-15T00:00:00.000Z" },
  { id: "p1", name: "Nov 1", serviceDate: "2026-11-01T00:00:00.000Z" },
  { id: "p2", name: "Nov 8", serviceDate: "2026-11-08T00:00:00.000Z" }
];

describe("getAdjacentPlans", () => {
  it("steps by service date, not list order", () => {
    const { previous, next } = getAdjacentPlans(plans, "p2");
    assert.equal(previous?.id, "p1");
    assert.equal(next?.id, "p3");
  });

  it("has no previous for the first plan and no next for the last", () => {
    assert.equal(getAdjacentPlans(plans, "p1").previous, null);
    assert.equal(getAdjacentPlans(plans, "p3").next, null);
  });

  it("orders same-day plans by name so both are reachable", () => {
    const sameDay = [...plans, { id: "p2b", name: "Nov 8 Evening", serviceDate: "2026-11-08T00:00:00.000Z" }];
    assert.equal(getAdjacentPlans(sameDay, "p2").next?.id, "p2b");
    assert.equal(getAdjacentPlans(sameDay, "p2b").previous?.id, "p2");
  });

  it("returns nothing when the current plan is not in the list", () => {
    assert.deepEqual(getAdjacentPlans(plans, "x"), { previous: null, next: null });
  });
});

describe("latest plan for copying", () => {
  it("takes the most recent eligible plan when scheduling a series", () => {
    assert.equal(getLatestPlan(plans), plans[0]);
    assert.equal(getLatestPlan(undefined), null);
    assert.equal(getLatestPlan([], { serviceDate: "2026-11-01" }), null);
    assert.equal(getLatestPlan(plans, { serviceDate: "2026-11-10" }), plans[2]);
  });

  it("selects the first match on the nearest earlier date even if the current plan is absent", () => {
    const current = { id: "new", serviceDate: "2026-11-15T00:00:00.000Z" };
    const nearest = { id: "other", serviceDate: "2026-11-14T00:00:00.000Z" };
    const duplicate = { ...nearest, id: "duplicate" };
    assert.equal(getLatestPlan([nearest, duplicate, ...plans], current), nearest);
    assert.equal(getLatestPlan([duplicate, nearest, ...plans], current), duplicate);
  });

  it("skips the current plan and plans on the same day or later", () => {
    const current = { id: "new", serviceDate: "2026-11-01T00:00:00.000Z" };
    assert.equal(getLatestPlan([{ ...current, serviceDate: "2026-08-01" }, ...plans], current), null);
    assert.equal(getLatestPlan(plans, { id: "new" }), null);
  });
});
