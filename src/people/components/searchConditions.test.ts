import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ApiHelper } from "@churchapps/helpers";
import { buildRulesFromCriteria } from "./listRules.ts";
import { resolveSearchConditions } from "./searchConditions.ts";

const range = { from: "2026-01-01", to: "2026-01-31" };
const activityValue = JSON.stringify([{ value: "a1", text: "Main" }, range]);

describe("resolveSearchConditions", () => {
  it("keeps populated profile fields and defers form questions until loaded", async () => {
    const status = { field: "membershipStatus", operator: "in", value: "Member,Guest" };
    const custom = { field: "personField_1", operator: "equals", value: "Blue" };
    assert.deepEqual(await resolveSearchConditions([
      status,
      { field: "lastName", operator: "equals", value: "  " },
      { field: "customField_q1", operator: "equals", value: "1" },
      custom
    ], [], []), [status, custom]);
  });

  it("excludes each member only once across standard groups in the category", async t => {
    t.mock.method(ApiHelper, "get", async (path: string) => {
      assert.equal(path, "/groupmembers?groupIds=g1,g2");
      return [{ personId: "p1" }, { personId: "p1" }, { personId: "p2" }];
    });
    const groups = ["standard", "standard,other", "team"].map((tags, i) => ({ id: `g${i + 1}`, categoryName: "Music", tags }));
    const filter = { field: "groupCategory", operator: "notIn", value: "Music" };
    assert.deepEqual(await resolveSearchConditions([filter], groups, []), [
      { field: "id", operator: "notEqual", value: "p1" },
      { field: "id", operator: "notEqual", value: "p2" }
    ]);
  });

  it("keeps attendance scopes consistent between live searches and saved lists", async t => {
    const get = t.mock.method(ApiHelper, "get", async () => [{ personId: "p1" }, { personId: "p1" }]);
    for (const scope of ["campus", "service", "serviceTime", "group", ""]) {
      const operator = scope ? "attended" + scope[0].toUpperCase() + scope.slice(1) : "attendedAny";
      const filter = { field: "memberAttendance", operator, value: activityValue };
      const result = await resolveSearchConditions([filter], [], []);
      const prefix = scope ? `${scope}Id=a1&` : "";
      assert.deepEqual(get.mock.calls.at(-1)?.arguments, [`/attendancerecords/search?${prefix}startDate=2026-01-01&endDate=2026-01-31`, "AttendanceApi"]);
      assert.deepEqual(result, [{ field: "id", operator: "in", value: "p1" }]);
      assert.equal(buildRulesFromCriteria({ memberAttendance: filter }).conditions?.[0].entityType, scope || undefined);
    }
  });

  it("loads each form once per search and resolves each question separately", async t => {
    const get = t.mock.method(ApiHelper, "get", async () => [
      { contentId: "p1", answers: [{ questionId: "q1", value: "Blue" }] },
      { contentId: "p2", answers: [{ questionId: "q2", value: "Blue" }] }
    ]);
    const questions = ["q1", "q2"].map(id => ({ id, formId: "f" }));
    const filters = questions.map(q => ({ field: `customField_${q.id}`, operator: "equals", value: "Blue" }));
    for (let search = 1; search <= 2; search++) {
      const result = await resolveSearchConditions(filters, [], questions);
      assert.deepEqual(result.map(condition => condition.value), ["p1", "p2"]);
      assert.equal(get.mock.callCount(), search);
    }
  });

  it("distinguishes numeric, calendar and case-insensitive text comparisons", async t => {
    const noMatch = { field: "id", operator: "equals", value: "no-match" };
    const submissions = ["12.5", "2", "2026-01-02", "Group Leader", ""].map((value, i) => ({ contentId: String(i + 1), answers: [{ questionId: "q", value }] }));
    t.mock.method(ApiHelper, "get", async () => submissions);
    const search = async (fieldType: string, operator: string, value: string) => {
      const [condition] = await resolveSearchConditions([{ field: "customField_q", operator, value }], [], [{ id: "q", fieldType, formId: "f" }]);
      return condition;
    };
    assert.deepEqual(await search("Decimal", "lessThanEqual", "2"), { field: "id", operator: "in", value: "2" });
    assert.deepEqual(await search("Whole Number", "equals", "invalid"), noMatch);
    assert.deepEqual(await search("Date", "equals", "2026-01-02"), { field: "id", operator: "in", value: "3" });
    assert.deepEqual(await search("Date", "equals", "invalid"), noMatch);
    for (const [operator, value] of [["contains", "UP LE"], ["startsWith", "group"], ["endsWith", "LEADER"]]) {
      assert.deepEqual(await search("Textbox", operator, value), { field: "id", operator: "in", value: "4" });
    }
  });
});
