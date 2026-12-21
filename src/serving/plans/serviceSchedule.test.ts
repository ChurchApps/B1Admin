import assert from "node:assert/strict";
import { it } from "node:test";
import { coverage, serviceException, serviceSchedule } from "./serviceSchedule.ts";

it("keeps declines in response history but opens the position for a replacement", () => {
  const positions = [{ id: "sound", count: 1 }];
  const declined = { positionId: "sound", personId: "a", status: "Declined" };
  assert.equal(coverage(positions, [declined]).totalFilled, 0);
  const team = coverage(positions, [declined, { ...declined, personId: "b", status: "Unconfirmed" }]);
  assert.equal(team.totalFilled, 1);
  assert.equal(team.assigned("sound")[0].personId, "b");
});

it("keeps totals, nested exclusions and estimated durations specific to each service", () => {
  const order = [{ id: "main", seconds: 2880 }, { id: "section", itemType: "header", children: [{ id: "baptism", seconds: 360 }] }];
  const rules = [{ timeId: "early", planItemId: "section", excluded: true }];
  const early = serviceSchedule(order, rules, "early");
  assert.equal(early.total, 2880);
  assert.equal(early.seconds.get("section"), 0);
  assert.ok(early.excluded.has("baptism"));
  const late = serviceSchedule(order, rules, "late");
  assert.equal(late.total, 3240);
  const services = [{ label: "9 AM", schedule: early }, { label: "11 AM", schedule: late }];
  assert.equal(serviceException(services, "main"), undefined);
  assert.equal(serviceException(services, "baptism"), "11 AM");
  assert.equal(serviceException(services.slice(0, 1), "section"), "");
  assert.equal(serviceSchedule([{ id: "image" }], [], undefined, () => 300).estimated, true);
});
