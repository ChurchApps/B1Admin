import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ChordProHelper } from "../../helpers/ChordProHelper.ts";
import { commonsLyrics, sortCommonsResults } from "./commonsChart.ts";

describe("commonsLyrics", () => {
  it("keeps words and chords, marks the sections and adds the credit", () => {
    const lyrics = commonsLyrics({ chordPro: "Verse 1\n[G]Amazing [C]grace\n\n(Chorus x2)\nMy [D]chains\n\n{c: Outro}\nAmen", attribution: "Amazing Grace\nJohn Newton, 1779" });
    assert.equal(lyrics, "[Verse 1]\n[G]Amazing [C]grace\n\n[Chorus x2]\nMy [D]chains\n\n[Outro]\nAmen\n\nAmazing Grace\nJohn Newton, 1779");
  });

  it("does not take a lyric for a section", () => {
    assert.equal(commonsLyrics({ chordPro: "Precious Lord\nBridge over water" }), "Precious Lord\nBridge over water");
  });

  it("keeps a chord alone on its line a chord, so it transposes", () => {
    const lyrics = commonsLyrics({ chordPro: "Intro\n[C]" });
    assert.match(ChordProHelper.formatLyrics(lyrics, 2, false), /<sup>D<\/sup>/);
  });

  it("transposes every chord of a pair written in one bracket", () => {
    const html = ChordProHelper.formatLyrics(commonsLyrics({ chordPro: "[Am7 - C2]Sing" }), 2, false);
    assert.match(html, /<sup>Bm7<\/sup> - <sup>D2<\/sup>/);
  });

  it("drops directives that would print as words, and copes with no chart", () => {
    assert.equal(commonsLyrics({ chordPro: "{title: Song}\n{soc}\nSing\n{eoc}" }), "Sing");
    assert.equal(commonsLyrics({ attribution: "Song\nWriter" }), "Song\nWriter");
  });
});

describe("sortCommonsResults", () => {
  it("puts title matches first and low-quality songs last, and keeps songs nobody has marked Sunday-ready", () => {
    const rows = [{ title: "Other" }, { title: "Grace Low", demoted: true }, { title: "Saved by Grace", sundayReady: false }];
    assert.deepEqual(sortCommonsResults(rows, "grace").map((r) => r.title), ["Saved by Grace", "Other", "Grace Low"]);
  });

  it("limits a broad search", () => {
    assert.equal(sortCommonsResults(Array.from({ length: 50 }, () => ({ title: "x" })), "x").length, 20);
  });
});
