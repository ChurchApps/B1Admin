// The ways a person writes a date in a plan name. Order does not matter; the longest match wins.
const DATE_STYLES: Intl.DateTimeFormatOptions[] = [
  { dateStyle: "full" },
  { dateStyle: "long" },
  { year: "numeric", month: "long", day: "2-digit" },
  { dateStyle: "medium" },
  { year: "numeric", month: "short", day: "2-digit" },
  { year: "numeric", month: "numeric", day: "numeric" },
  { year: "numeric", month: "2-digit", day: "2-digit" }
];

const isoDate = (d: Date) => [String(d.getFullYear()).padStart(4, "0"), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");

const getFormatter = (locale: string, options: Intl.DateTimeFormatOptions) => {
  try {
    return new Intl.DateTimeFormat(locale, options);
  } catch {
    return new Intl.DateTimeFormat("en-US", options);
  }
};

// Skips a match inside a longer word or number, so 1/3/2027 is not found in 11/3/2027.
const findWhole = (name: string, text: string) => {
  const wordChar = /[\p{L}\p{N}]/u;
  for (let i = name.indexOf(text); i >= 0; i = name.indexOf(text, i + 1)) {
    if (!wordChar.test(name[i - 1] ?? "") && !wordChar.test(name[i + text.length] ?? "")) return i;
  }
  return -1;
};

// When the name contains firstDate, returns it with that part changed to date, written the same way.
export const planNameForDate = (name: string, firstDate: Date, date: Date, locale: string): string => {
  const styles = [...DATE_STYLES.map((options) => { const f = getFormatter(locale, options); return (d: Date) => f.format(d); }), isoDate]
    .map((format) => ({ format, text: format(firstDate) }))
    .sort((a, b) => b.text.length - a.text.length);
  for (const { format, text } of styles) {
    const start = findWhole(name, text);
    if (start >= 0) return name.slice(0, start) + format(date) + name.slice(start + text.length);
  }
  return name;
};
