import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { instructionContent, lessonMediaType, previewMediaType, providerMediaType } from "./providerContent.ts";

describe("provider previews", () => {
  it("keeps nested files under their section and uses the stable action id", () => {
    const file = { downloadUrl: "/clip.mp4", thumbnail: "/poster.jpg" };
    const action = { id: "cached", relatedId: "stable", actionType: "play", children: [{}, file] };
    const section = instructionContent({ itemType: "section", downloadUrl: "/other.mp4", children: [action] });
    assert.equal(section.url, undefined);
    const child = section.children?.[0];
    assert.equal(child?.id, "stable");
    assert.equal(child?.actionType, "play");
    assert.equal(child?.downloadUrl, file.downloadUrl);
    assert.equal(child?.thumbnailUrl, file.thumbnail);
  });

  it("prefers the action's own file and falls back to its first playable child", () => {
    const children = [{}, { downloadUrl: "/movie.OGG" }, { downloadUrl: "/poster.jpg" }];
    assert.equal(instructionContent({ children }).mediaType, "video");
    assert.equal(instructionContent({ downloadUrl: "/track.wav", children }).mediaType, "audio");
    assert.equal(instructionContent({ content: "Introduction" }).mediaType, "text");
  });

  it("preserves the media rules for provider links, lesson items and embeds", () => {
    assert.equal(providerMediaType("/track.MP3?download"), "audio");
    assert.equal(lessonMediaType("/embed/slides.png"), "image");
    assert.equal(previewMediaType("/embed/slides.png"), "iframe");
    assert.equal(providerMediaType("/embed/lesson"), "iframe");
    assert.equal(providerMediaType("/asset"), "image");
  });
});
