import { Locale } from "@churchapps/apphelper";
import { useCustomizations } from "./CustomizationContext";

/**
 * CSV headers for rows plus a table's custom columns: each native key as react-csv shows it without headers, then
 * the custom ones. Undefined when there are no custom columns, so the export is unchanged.
 */
export const exportHeadersWithCustom = (rows: object[], extra: { label: string; key: string }[]) => {
  if (!extra.length) return undefined;
  const keys = new Set<string>();
  rows.forEach((r) => Object.keys(r).forEach((k) => { if (!k.startsWith("custom_")) keys.add(k); }));
  return [...Array.from(keys).map((k) => ({ label: k, key: k })), ...extra];
};

/**
 * Saves custom values (the fields a customization pack places on an edit screen) after the record itself saved.
 * A failure here is reported without undoing the record, so re-saving can't create a duplicate.
 */
export const useCustomValuesSaver = (...states: { save: (id?: string | null) => Promise<void> }[]) => {
  const { notify } = useCustomizations();
  return async (id?: string | null) => {
    try {
      for (const s of states) await s.save(id);
    } catch {
      notify(Locale.label("common.saveError"), "error");
    }
  };
};

/** "<label> is required" for native fields a church made required. */
export const requiredOverrideErrors = (fields: { override: { hidden: boolean; required?: boolean }; value: unknown; label: string }[]): string[] => fields
  .filter((f) => f.override.required && !f.override.hidden && String(f.value ?? "").trim() === "")
  .map((f) => Locale.label("common.fieldRequired").replace("{label}", f.label));
