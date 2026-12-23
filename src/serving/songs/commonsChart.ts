// Pure helpers that turn a WorshipCommons song into what a church library stores.

export interface CommonsChartSong { chordPro?: string | null; attribution?: string | null }
interface RankedSong { title: string; demoted?: boolean }

const MAX_RESULTS = 20;

/** The API answers in catalog order. Titles that match come first, low-quality songs last. */
export const sortCommonsResults = <T extends RankedSong>(songs: T[], query: string): T[] => {
  const q = query.trim().toLowerCase();
  const score = (s: T) => (s.demoted ? 2 : 0) + (s.title.toLowerCase().includes(q) ? 0 : 1);
  return [...songs].sort((a, b) => score(a) - score(b)).slice(0, MAX_RESULTS);
};

// The section labels WorshipCommons charts use: a known heading alone on its line. Mirrors sectionLabel in its chordpro.ts.
const HEADING = "(?:(?:pre[- ]?)?(?:verse|chorus|bridge|refrain|intro(?:duction)?|outro|tag|interlude|ending|coda|instrumental|turnaround|estrofa|strophe|coro)|pre)";
const BARE_LABEL = new RegExp(`^(?:repeat\\s+)?${HEADING}(?:\\b|(?=\\d))(?:[\\s\\d.:,/&+()x-]|${HEADING}|one|two|three|four|five|six)*$`, "i");
const COMMENT = /^\{\s*(?:c|ci|comment|comment_italic)\s*:\s*(.+?)\s*\}$/i;

const sectionLabel = (line: string): string | null => {
  const comment = COMMENT.exec(line);
  if (comment) return comment[1];
  if (line.includes("[")) return null;
  const inParens = /^\((.+)\)$/.exec(line);
  if (inParens) return inParens[1];
  return BARE_LABEL.test(line) ? line : null;
};

// "[Am7 - C2]" holds two chords; here each chord needs its own brackets to be transposed.
const splitChords = (line: string) => line.replace(/\[([^\]]*\s[^\]]*)\]/g, (_, inner: string) => inner.trim().split(/\s+/).map((part) => (/^[A-G][#b]?/.test(part) ? `[${part}]` : part)).join(" "));

const toLine = (raw: string): string | null => {
  const line = raw.trim();
  const label = sectionLabel(line);
  if (label) return `[${label.replace(/[[\]]/g, "").replace(/[:,]\s*$/, "").trim()}]`;
  if (/^\{.*\}$/.test(line)) return null; // other ChordPro directives would print as words
  const chords = splitChords(line);
  return /^\[[^[\]]*\]$/.test(chords) ? `${chords} |` : chords; // a bracket alone on a line reads as a section name
};

/** Arrangement text for a WorshipCommons song: its chart in this library's format, then the credit its license asks for. */
export const commonsLyrics = (song: CommonsChartSong): string => {
  const chart = (song.chordPro || "").split(/\r?\n/).map(toLine).filter((line) => line !== null).join("\n").trim();
  return [chart, (song.attribution || "").trim()].filter(Boolean).join("\n\n");
};
