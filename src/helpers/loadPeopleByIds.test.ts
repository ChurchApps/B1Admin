import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadPeopleByIds } from "./loadPeopleByIds.ts";

describe("loadPeopleByIds", () => {
  it("does not request an empty list", async () => {
    assert.deepEqual(await loadPeopleByIds([null, "", undefined], () => assert.fail()), []);
  });

  it("loads each id once in bounded requests and preserves chunk order", async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => String(i).padStart(36, "0"));
    let active = 0;
    let peak = 0;
    const result = await loadPeopleByIds([...ids, ids[0]], async (path) => {
      assert.ok(path.length < 8192);
      peak = Math.max(++active, peak);
      await Promise.resolve();
      active--;
      return new URL(path, "http://localhost").searchParams.get("ids")!.split(",").map((id) => ({ id, name: { display: id }, contactInfo: {} }));
    });
    assert.equal(peak, 4);
    assert.deepEqual(result.map((p) => p.id), ids);
  });

  it("returns several pages in one name order", async () => {
    const names = ["Zimmer", ...Array.from({ length: 199 }, () => "Miller"), "Adams"];
    const result = await loadPeopleByIds(names.map((_, i) => String(i)), async (path) =>
      new URL(path, "http://localhost").searchParams.get("ids")!.split(",").map((id) => ({ id, name: { last: names[Number(id)] }, contactInfo: {} })));
    assert.equal(result[0].name?.last, "Adams");
    assert.equal(result[200].name?.last, "Zimmer");
  });

  it("rejects incomplete results when a chunk fails", async () => {
    await assert.rejects(loadPeopleByIds(["one"], async () => { throw new Error("offline"); }), /offline/);
  });
});
