import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getYouTubeKey } from "./youTubeKey.ts";

const ID = "jxDp_dDYlHg";

describe("getYouTubeKey", () => {
  for (const link of [
    ID,
    ` ${ID} `,
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s`,
    `http://m.youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=AbCdEf123`,
    `https://youtube.com/live/${ID}`,
    `https://www.youtube.com/live/${ID}?si=AbCdEf123&feature=share`,
    `https://youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/embed/${ID}`,
    `https://studio.youtube.com/video/${ID}/edit`,
    `youtube.com/live/${ID}`
  ]) {
    it(`reads the ID from ${link}`, () => assert.equal(getYouTubeKey(link), ID));
  }

  it("leaves anything else alone", () => {
    assert.equal(getYouTubeKey("https://vimeo.com/123"), "https://vimeo.com/123");
    assert.equal(getYouTubeKey("https://www.youtube.com/@grace"), "https://www.youtube.com/@grace");
  });
});
