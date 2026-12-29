import type { PersonFieldInterface } from "../helpers/Interfaces";

// Custom person field values by fieldId, then personId.
export type PersonFieldValueMap = Record<string, Record<string, string>>;

export interface CustomFieldExportOptions {
  // Display text for a stored value; the People page passes PersonFieldHelper.formatFieldValue.
  formatValue: (field: PersonFieldInterface, value: string) => string;
  // Header for a field whose name is already a column, given the field's name.
  collisionHeader: (name: string) => string;
}

// ExportLink rewrites these two keys as ISO dates on every row, so a custom column must not use them.
const RESERVED_HEADERS = ["birthDate", "anniversary"];

const headerKey = (header: string) => header.trim().toLowerCase();

// react-csv wraps each cell in quotes but does not double the quotes inside it.
const csvText = (text: string) => text.replace(/"/g, "\"\"");

// Adds one column per custom field to the People export rows; rows[i] belongs to personIds[i].
// A field missing from `values` (its values could not be loaded) gets no column. Everyone gets a cell,
// blank when unset, so a field nobody has filled in still shows up as a column.
export const addCustomFieldColumns = (
  rows: Record<string, unknown>[],
  personIds: (string | undefined)[],
  fields: PersonFieldInterface[],
  values: PersonFieldValueMap,
  options: CustomFieldExportOptions
): Record<string, unknown>[] => {
  const used = new Set(RESERVED_HEADERS.map(headerKey));
  rows.forEach((row) => Object.keys(row).forEach((key) => used.add(headerKey(key))));

  const columns: { field: PersonFieldInterface; header: string; byPerson: Record<string, string> }[] = [];
  fields.forEach((field) => {
    const byPerson = field.id ? values[field.id] : undefined;
    if (!field.id || !byPerson) return;
    const name = field.name?.trim() || field.id;
    let header = csvText(name);
    if (used.has(headerKey(header))) header = csvText(options.collisionHeader(name));
    // Two custom fields can share a name, or one can already be named like the suffixed header.
    for (let n = 2; used.has(headerKey(header)); n++) header = csvText(options.collisionHeader(name) + " " + n);
    used.add(headerKey(header));
    columns.push({ field, header, byPerson });
  });
  if (columns.length === 0) return rows;

  return rows.map((row, i) => {
    const result = { ...row };
    const personId = personIds[i];
    columns.forEach((c) => {
      const value = personId ? c.byPerson[personId] : undefined;
      result[c.header] = value ? csvText(options.formatValue(c.field, value)) : "";
    });
    return result;
  });
};

// One person's B1 login, from /userchurch/logins.
export interface PersonLoginInterface {
  personId: string;
  email?: string;
  registrationDate?: string;
}

export const LOGIN_COLUMN_KEYS = ["hasLogin", "loginEmail", "loginCreated"] as const;
export type LoginColumnKey = (typeof LOGIN_COLUMN_KEYS)[number];

// YYYY-MM-DD in the viewer's time zone, so the file shows the same day as the table.
const localDateOnly = (value?: string) => {
  const date = value ? new Date(value) : null;
  if (!date || isNaN(date.getTime())) return "";
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};

// Adds the ticked login columns to the export rows; rows[i] belongs to personIds[i].
export const addLoginColumns = (
  rows: Record<string, unknown>[],
  personIds: (string | undefined)[],
  logins: Record<string, PersonLoginInterface>,
  columns: { key: LoginColumnKey; header: string }[],
  yesNo: { yes: string; no: string }
): Record<string, unknown>[] => {
  if (columns.length === 0) return rows;
  return rows.map((row, i) => {
    const result = { ...row };
    const login = logins[personIds[i] || ""];
    const values: Record<LoginColumnKey, string> = {
      hasLogin: login ? yesNo.yes : yesNo.no,
      loginEmail: csvText(login?.email || ""),
      loginCreated: localDateOnly(login?.registrationDate)
    };
    columns.forEach((c) => { result[csvText(c.header)] = values[c.key]; });
    return result;
  });
};

// Adds a church's people.directory manifest columns (computed or native binds) to the export rows. `extras[i]`
// holds rows[i]'s values keyed by the column's export key. Plain custom-field columns are left out: the custom
// field columns above already export them.
export const addManifestColumns = (
  rows: Record<string, unknown>[],
  extras: Record<string, string>[],
  headers: { label: string; key: string }[],
  collisionHeader: (name: string) => string
): Record<string, unknown>[] => {
  if (headers.length === 0) return rows;
  const used = new Set(RESERVED_HEADERS.map(headerKey));
  rows.forEach((row) => Object.keys(row).forEach((key) => used.add(headerKey(key))));
  const named = headers.map((h) => {
    let header = csvText(h.label || h.key);
    if (used.has(headerKey(header))) header = csvText(collisionHeader(h.label || h.key));
    for (let n = 2; used.has(headerKey(header)); n++) header = csvText(collisionHeader(h.label || h.key) + " " + n);
    used.add(headerKey(header));
    return { key: h.key, header };
  });
  return rows.map((row, i) => {
    const result = { ...row };
    named.forEach((c) => { result[c.header] = csvText(extras[i]?.[c.key] || ""); });
    return result;
  });
};
