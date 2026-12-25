import assert from "node:assert/strict";
import { it } from "node:test";
import { indexSectionElements } from "./sectionElements.ts";

it("keeps the parent and column index when a nested row is selected", () => {
  const text = { id: "text", elementType: "text" };
  const column = { id: "right", elementType: "column", elements: [text] };
  const row = { id: "row", elements: [{ id: "left" }, column] };
  const { byId } = indexSectionElements([row]);
  assert.equal(byId.get("row")?.parent, undefined);
  assert.equal(byId.get("right")?.index, 1);
  assert.equal(byId.get("right")?.parent, row);
  assert.equal(byId.get("text")?.parent, column);
  assert.equal(byId.get("text")?.element, text);
});

it("matches HTML wrappers in document order including elements without ids", () => {
  const top = { id: "a", elementType: "rawHTML" };
  const child = { elementType: "html" };
  const bottom = { id: "b", elementType: "embed" };
  const { html, byId } = indexSectionElements([top, { elements: [child, bottom] }, { id: "a" }]);
  assert.deepEqual(html, [top, child, bottom]);
  assert.equal(byId.get("a")?.element, top);
  assert.equal(byId.size, 2);
});
