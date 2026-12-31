// What "Save and add another" fills in after a batch is saved: the same batch one week later.
// Dates are HTML date-input strings (YYYY-MM-DD) and are moved in UTC so a time zone never shifts the day.

const addWeek = (date: string): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!match) return date || "";
  const next = new Date(Date.UTC(+match[1], +match[2] - 1, +match[3] + 7));
  return next.toISOString().slice(0, 10);
};

const isDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date);

// The ways a batch's own date is commonly written at the end of its name: 2027-01-05, "Jan 5", "January 5",
// and the same in the user's language ("5. Jan." in German).
const writtenDates = (date: string, nextDate: string, locales: (string | undefined)[]) => {
  const pairs: { from: string; to: string }[] = [{ from: date, to: nextDate }];
  const format = (value: string, locale: string | undefined, month: "long" | "short") => new Date(value + "T00:00:00Z").toLocaleDateString(locale, { month, day: "numeric", timeZone: "UTC" });
  for (const locale of locales) {
    for (const month of ["long", "short"] as const) {
      try {
        pairs.push({ from: format(date, locale, month), to: format(nextDate, locale, month) });
      } catch { /* unknown locale: skip it */ }
    }
  }
  return pairs;
};

// "Week 1" -> "Week 2". A name ending in the batch's own date moves with it: "Sunday AM - 2027-01-05" ->
// "Sunday AM - 2027-01-12", "Sunday Offering - Jan 5" -> "Sunday Offering - Jan 12".
// A name with no trailing number, or ending in some other numeric date such as 1/5, is kept as typed.
const nextName = (name: string, date: string, nextDate: string, locale?: string): string => {
  if (!name) return "";
  if (isDate(date) && isDate(nextDate)) {
    const lower = name.toLowerCase();
    for (const pair of writtenDates(date, nextDate, [locale, "en"])) {
      const from = pair.from.toLowerCase();
      const at = lower.length - from.length;
      // The character before the date must not be a digit, so "Week 15" on the 5th is still a counter.
      if (at >= 0 && lower.endsWith(from) && !/\d/.test(name.charAt(at - 1))) return name.slice(0, at) + pair.to;
    }
  }
  const match = /^(.*?)(\d+)$/.exec(name);
  if (!match) return name;
  const [, before, digits] = match;
  if (/\d[/.-]$/.test(before)) return name;
  return before + String(+digits + 1).padStart(digits.length, "0");
};

export const nextBatch = (name: string, date: string, locale?: string): { name: string; date: string } => {
  const nextDate = addWeek(date);
  return { name: nextName(name, date, nextDate, locale), date: nextDate };
};
