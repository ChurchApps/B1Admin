import type { QueryClient } from "@tanstack/react-query";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { CustomizationManifest, ValidationIssue } from "@churchapps/customizations";
import { ACTIVE_CUSTOMIZATIONS_QUERY_KEY, type CustomizationPackRow } from "../../../customizations";
import { BATCH_KEY } from "../../../customizations/hooks/useCustomFields";

/** The manual authoring guide, with complete example packs (also fine to hand to an AI assistant). */
export const CUSTOMIZATIONS_DOCS_URL = "https://support.churchapps.org/docs/b1-admin/settings/customizations";

export const PACKS_QUERY_KEY = ["/customizations", "MembershipApi"] as const;
export const historyQueryKey = (packId: string) => ["/customizations/" + encodeURIComponent(packId) + "/history", "MembershipApi"] as const;

export interface FieldSyncSummary {
  created?: number;
  updated?: number;
  archived?: number;
}

export interface PublishResponse {
  customization?: CustomizationPackRow;
  warnings?: ValidationIssue[];
  fieldSync?: FieldSyncSummary | null;
}

export type MembershipPostResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; errors: ValidationIssue[]; message: string };

const toIssue = (e: ValidationIssue | string): ValidationIssue => (typeof e === "string" ? { path: "$", message: e, severity: "error" } : { path: e.path || "$", message: e.message, severity: "error" });

interface ValidateResponse {
  valid?: boolean;
  errors?: (ValidationIssue | string)[];
  warnings?: ValidationIssue[];
}

/**
 * POST to MembershipApi through ApiHelper. ApiHelper's error for a 400 loses the body, so when a publish fails the
 * same manifest goes to /customizations/validate (which answers 200 with { errors }) to show each problem by path.
 */
export const postMembership = async <T>(path: string, body: unknown): Promise<MembershipPostResult<T>> => {
  try {
    const data: T = await ApiHelper.post(path, (body ?? {}) as object, "MembershipApi");
    return { ok: true, data };
  } catch (e) {
    const fallback = e instanceof Error && e.message && e.message !== "[object Object]" ? e.message : Locale.label("settings.customizations.requestFailed");
    const manifestBody = body as { manifest?: unknown; manifestJson?: unknown } | null;
    if (path === "/customizations/publish" && manifestBody && (manifestBody.manifest !== undefined || manifestBody.manifestJson !== undefined)) {
      try {
        const check: ValidateResponse = await ApiHelper.post("/customizations/validate", manifestBody, "MembershipApi");
        const errors = Array.isArray(check?.errors) ? check.errors.filter(Boolean).map(toIssue) : [];
        if (errors.length) return { ok: false, status: 400, errors, message: errors[0].message };
      } catch { /* fall through to the generic message */ }
    }
    return { ok: false, status: 0, errors: [], message: fallback };
  }
};

/**
 * After publish/toggle/reorder/rollback/delete: screens, field definitions, stored values (a pack can sync or archive
 * fields) and the pack list all change. Keys are church-scoped, so the prefix match covers every entry.
 */
export const invalidateCustomizationQueries = (queryClient: QueryClient) => {
  queryClient.invalidateQueries({ queryKey: [...ACTIVE_CUSTOMIZATIONS_QUERY_KEY] });
  queryClient.invalidateQueries({
    predicate: (q) => {
      const first = q.queryKey[0];
      if (typeof first !== "string") return false;
      return first.startsWith("/customizations") || first.startsWith("/customfields") || first.startsWith("/customfieldvalues") || first === BATCH_KEY || first === "/personfields";
    }
  });
};

export interface ParsedManifestText {
  manifest?: CustomizationManifest;
  parseError?: string;
}

export const parseManifestText = (text: string): ParsedManifestText => {
  if (!text.trim()) return { parseError: Locale.label("settings.customizations.pasteManifest") };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { parseError: Locale.label("settings.customizations.manifestNotObject") };
    return { manifest: parsed as CustomizationManifest };
  } catch (e) {
    return { parseError: Locale.label("settings.customizations.invalidJsonDetail").replace("{error}", e instanceof Error ? e.message : String(e)) };
  }
};

export const parseStoredManifest = (json: string | undefined | null): CustomizationManifest | null => {
  if (!json) return null;
  const result = parseManifestText(json);
  return result.manifest || null;
};

export const prettyJson = (json: string | undefined | null) => {
  if (!json) return "";
  try { return JSON.stringify(JSON.parse(json), null, 2); } catch { return json; }
};

export const sortPacks = (packs: CustomizationPackRow[]) => [...packs].sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || (a.name || a.packId).localeCompare(b.name || b.packId));

export const downloadText = (fileName: string, text: string) => {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const formatFieldSync = (sync: FieldSyncSummary | null | undefined) => {
  if (!sync) return "";
  const parts: string[] = [];
  if (sync.created) parts.push(Locale.label("settings.customizations.fieldsAdded").replace("{count}", sync.created.toString()));
  if (sync.updated) parts.push(Locale.label("settings.customizations.fieldsUpdated").replace("{count}", sync.updated.toString()));
  if (sync.archived) parts.push(Locale.label("settings.customizations.fieldsArchived").replace("{count}", sync.archived.toString()));
  return parts.length ? Locale.label("settings.customizations.fieldSync").replace("{list}", parts.join(", ")) : "";
};
