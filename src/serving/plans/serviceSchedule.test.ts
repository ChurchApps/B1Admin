import assert from "node:assert/strict";
import { it } from "node:test";
import { coverage, positionRoster, serviceException, serviceSchedule, serviceTimesOnly } from "./serviceSchedule.ts";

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

it("counts only active assignments up to each position's capacity", () => {
  const sound = { id: "sound", count: 1 };
  const usher = { id: "usher", count: 2 };
  const team = coverage([sound, usher], [
    { positionId: "sound", personId: "a", status: "Accepted" },
    { positionId: "sound", personId: "b", status: "Unconfirmed" },
    { positionId: "usher", personId: "c", status: "Declined" },
    { positionId: "usher", personId: "d" },
    { positionId: "usher" }
  ]);
  assert.equal(team.active.length, 3);
  assert.equal(team.totalFilled, 2);
  assert.equal(team.filled([usher]), 1);
  assert.deepEqual(team.assigned("sound").map(a => a.personId), ["a", "b"]);
  assert.deepEqual(team.assigned("unknown"), []);
  assert.deepEqual([...team.declinedPositions], ["usher"]);
});

it("keeps the people list order, labels unfilled positions and lists each assigned person once", () => {
  const positions = [{ id: "sound", name: "Sound" }, { id: "usher", name: "Usher" }, { id: "open", name: "Welcome" }];
  const assignments = [
    { positionId: "sound", personId: "b" },
    { positionId: "sound", personId: "a" },
    { positionId: "sound", personId: "a" },
    { positionId: "usher", personId: "b", status: "Declined" },
    { positionId: "usher", personId: "a" },
    { positionId: "open", personId: "missing" }
  ];
  const people = [{ id: "a", name: { display: "Zoe" } }, { id: "b", name: { display: "Alan" } }];
  const { labels, names } = positionRoster(positions, assignments, people);
  assert.deepEqual(names.get("sound"), ["Zoe", "Alan"]);
  assert.deepEqual(labels, {
    sound: { text: "Zoe, Alan", assigned: true },
    usher: { text: "Zoe", assigned: true },
    open: { text: "Welcome", assigned: false }
  });
});

it("orders services by start time without changing the input or including rehearsals", () => {
  const later = { id: "late", startTime: new Date(20000), serviceTimeType: "service" };
  const early = { id: "early", startTime: new Date(10000) };
  const rehearsal = { id: "setup", serviceTimeType: "rehearsal" };
  const times = [later, rehearsal, early];
  assert.deepEqual(serviceTimesOnly(times), [early, later]);
  assert.deepEqual(times, [later, rehearsal, early]);
});
