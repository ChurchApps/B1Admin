import assert from "node:assert/strict";
import { it } from "node:test";
import { editableLessonSections, lessonItems } from "./lessonItems.ts";

it("keeps provider paths, stable ids and nested thumbnails through preview and customization", () => {
  const rows = lessonItems([
    {
      itemType: "header",
      label: "Opening",
      children: [
        {
          itemType: "section",
          id: "intro",
          children: [
            { itemType: "action", label: "Read" },
            { itemType: "action", id: "moving", relatedId: "sing", label: "Sing", thumbnail: "song.jpg", seconds: 90 }
          ]
        }
      ]
    }
  ], "slides", "/week-one");
  const intro = rows[0].children![0];
  assert.equal(intro.itemType, "providerSection");
  assert.equal(intro.relatedId, "intro");
  assert.equal(rows[0].thumbnailUrl, "song.jpg");
  const song = intro.children![1];
  assert.equal(song.providerContentPath, "0.0.1");
  assert.equal(song.providerId, "slides");
  assert.equal(song.providerPath, "/week-one");
  assert.equal(song.relatedId, "sing");
  assert.equal(song.itemType, "providerPresentation");
  assert.equal(song.seconds, 90);

  const saved = editableLessonSections(rows, "Lesson");
  assert.equal(saved[0].label, "Opening");
  assert.equal(saved[0].children![0].thumbnailUrl, "song.jpg");
  assert.equal(saved[0].children![0].children, undefined);
  assert.equal(intro.children?.length, 2);
});

it("wraps flat lessons once and leaves empty lessons empty", () => {
  const items = lessonItems([{ itemType: "file", id: "intro" }, { label: "Reading" }], "files", "/week");
  const [header] = editableLessonSections(items, "Sunday");
  assert.equal(header.itemType, "header");
  assert.equal(header.label, "Sunday");
  assert.equal(header.children![0].itemType, "providerFile");
  assert.equal(header.children![1].itemType, "item");
  assert.equal(header.children![1].providerContentPath, "1");
  assert.deepEqual(editableLessonSections([], "Sunday"), []);
});
