import { CurrencyHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { FORBIDDEN_KEYS, type CustomFieldChoice, type DisplayWidgetType } from "@churchapps/customizations";
import type { FieldDef } from "./hooks/useCustomFields";

export const isEmptyValue = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);

/** Text for a value: strings as-is, numbers/booleans stringified, objects and arrays as JSON, null/undefined → "". */
export const valueToText = (value: unknown): string => {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
};

/** A date-only value, optionally with a UTC-midnight time (how the API serializes DATE columns). */
const LOCAL_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00(?:\.000)?Z?)?$/;

/** True when a value carries a real time of day (not a bare date or a midnight-serialized date). */
export const hasTimeOfDay = (v: unknown): boolean => typeof v === "string" && /T\d{2}:\d{2}/.test(v) && !LOCAL_DATE.test(v);

/** Date-only strings (and UTC-midnight dates) are local calendar dates; anything else goes through Date. Invalid → null. */
export const parseDate = (v: unknown): Date | null => {
  if (isEmptyValue(v)) return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
  const s = String(v);
  const m = LOCAL_DATE.exec(s);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
  return isNaN(d.getTime()) ? null : d;
};

export const toNumber = (v: unknown): number | null => {
  if (isEmptyValue(v) || typeof v === "boolean") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^0-9.eE+-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

export const toBoolean = (v: unknown): boolean | null => {
  if (isEmptyValue(v)) return null;
  if (typeof v === "boolean") return v;
  const s = String(v).trim().toLowerCase();
  if (["true", "1", "yes", "y", "on"].includes(s)) return true;
  if (["false", "0", "no", "n", "off"].includes(s)) return false;
  return null;
};

/** JSON arrays, arrays, or comma-separated text → trimmed strings. */
export const toList = (v: unknown): string[] => {
  if (isEmptyValue(v)) return [];
  if (Array.isArray(v)) return v.map((x) => String(x ?? "").trim()).filter(Boolean);
  const s = String(v).trim();
  if (s.startsWith("[")) {
    try {
      const parsed = JSON.parse(s);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x ?? "").trim()).filter(Boolean);
    } catch { /* fall through */ }
  }
  return s.split(",").map((x) => x.trim()).filter(Boolean);
};

export const choiceValue = (c: CustomFieldChoice) => (typeof c === "string" ? c : String(c.value ?? ""));
export const choiceLabel = (c: CustomFieldChoice) => (typeof c === "string" ? c : String(c.label ?? c.text ?? c.value ?? ""));

/** The label of a stored choice value, or the value itself. */
export const labelForChoice = (value: string, choices?: CustomFieldChoice[]) => {
  const match = (choices || []).find((c) => choiceValue(c) === value);
  return match ? choiceLabel(match) : value;
};

export const formatShortDate = (v: unknown) => {
  const d = parseDate(v);
  return d ? DateHelper.getShortDate(d) : "";
};

export const formatDateTime = (v: unknown) => {
  const d = parseDate(v);
  return d ? DateHelper.prettyDateTime(d) : "";
};

export const formatCurrency = (v: unknown) => {
  const n = toNumber(v);
  return n === null ? "" : CurrencyHelper.formatCurrency(n);
};

export const formatNumber = (v: unknown) => {
  const n = toNumber(v);
  return n === null ? "" : n.toLocaleString(DateHelper.locale || undefined);
};

/** Values are percentage points: 42 → "42%", 0.5 → "0.5%". */
export const formatPercent = (v: unknown) => {
  const n = toNumber(v);
  if (n === null) return "";
  return `${Math.round(n * 10) / 10}%`;
};

export const ageFrom = (v: unknown): number | null => {
  const d = parseDate(v);
  if (!d) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age--;
  return age >= 0 ? age : null;
};

export const relativeDate = (v: unknown): string => {
  const d = parseDate(v);
  if (!d) return "";
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(d) - startOfDay(new Date())) / 86400000);
  if (days === 0) return Locale.label("customizations.today");
  if (days === -1) return Locale.label("customizations.yesterday");
  if (days === 1) return Locale.label("customizations.tomorrow");
  const abs = Math.abs(days);
  const past = days < 0;
  let count = abs;
  let text: string;
  if (abs >= 365) {
    count = Math.round(abs / 365);
    if (past) text = count === 1 ? Locale.label("customizations.yearAgo") : Locale.label("customizations.yearsAgo");
    else text = count === 1 ? Locale.label("customizations.inYear") : Locale.label("customizations.inYears");
  } else if (abs >= 30) {
    count = Math.round(abs / 30);
    if (past) text = count === 1 ? Locale.label("customizations.monthAgo") : Locale.label("customizations.monthsAgo");
    else text = count === 1 ? Locale.label("customizations.inMonth") : Locale.label("customizations.inMonths");
  } else if (past) text = count === 1 ? Locale.label("customizations.dayAgo") : Locale.label("customizations.daysAgo");
  else text = count === 1 ? Locale.label("customizations.inDay") : Locale.label("customizations.inDays");
  return text.replace("{count}", count.toString());
};

/** Plain text for a value under a widget type — used for CSV export, sorting fallbacks and tooltips. */
export const formatValueText = (value: unknown, display: DisplayWidgetType | undefined, opts: { trueLabel?: string; falseLabel?: string; choices?: CustomFieldChoice[] } = {}): string => {
  if (isEmptyValue(value)) return "";
  switch (display) {
    case "date": return formatShortDate(value);
    case "relativeDate": return relativeDate(value);
    case "age": { const a = ageFrom(value); return a === null ? "" : String(a); }
    case "currency": return formatCurrency(value);
    case "number": return formatNumber(value);
    case "percent": return formatPercent(value);
    case "boolean": {
      const b = toBoolean(value);
      if (b === null) return String(value);
      return b ? (opts.trueLabel ?? Locale.label("common.yes")) : (opts.falseLabel ?? Locale.label("common.no"));
    }
    case "tagList": return toList(value).map((v) => labelForChoice(v, opts.choices)).join(", ");
    case "badge": return labelForChoice(String(value), opts.choices);
    default:
      if (Array.isArray(value)) return value.map((x) => String(x ?? "")).join(", ");
      if (typeof value === "object") return JSON.stringify(value);
      return String(value);
  }
};

/** A sort key: numbers and dates compare numerically, everything else as upper-case text. */
export const sortKey = (value: unknown, display?: DisplayWidgetType): number | string => {
  if (isEmptyValue(value)) return "";
  if (display === "date" || display === "relativeDate" || display === "age") {
    const d = parseDate(value);
    if (d) return display === "age" ? -d.getTime() : d.getTime();
  }
  if (display === "currency" || display === "number" || display === "percent" || display === "rating" || display === "progress" || typeof value === "number") {
    const n = toNumber(value);
    if (n !== null) return n;
  }
  if (display === "boolean") return toBoolean(value) ? 1 : 0;
  return String(value).toUpperCase();
};

/** One stored (text) custom value as the typed value expressions see: booleans, numbers and lists are real JS values. */
export const hydrateValue = (raw: unknown, type: string | undefined): unknown => {
  switch (type) {
    case "boolean": return toBoolean(raw);
    case "number":
    case "decimal":
    case "currency":
    case "rating": return toNumber(raw);
    case "multiSelect": return toList(raw);
    default: return isEmptyValue(raw) ? "" : raw;
  }
};

/**
 * Stored custom values (text) → typed values for expression scope, so `custom.flag ? ...`, `custom.count > 3` and
 * `join(custom.tags)` behave. Inputs keep editing the raw text; only `scope.custom` is hydrated.
 */
export const hydrateCustomValues = (raw: Record<string, string> | undefined, defs: Map<string, FieldDef> | undefined): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  if (!raw) return out;
  for (const key of Object.keys(raw)) {
    if (!FORBIDDEN_KEYS.has(key)) out[key] = hydrateValue(raw[key], defs?.get(key)?.type);
  }
  return out;
};
