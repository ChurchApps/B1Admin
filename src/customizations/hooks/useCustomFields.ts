import React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiHelper } from "@churchapps/apphelper";
import { FORBIDDEN_KEYS, type CustomFieldChoice, type CustomFieldDefinition, type CustomFieldType, type CustomFieldValidation, type EntityType } from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { valueToText } from "../format";
import { currentChurchId } from "../scope";
import type { CustomFieldRecord, CustomFieldValueRecord, CustomValues } from "../types";

export { valueToText };

export const customFieldsQueryKey = (entityType: string) => ["/customfields?entityType=" + entityType, "MembershipApi", currentChurchId()] as const;
export const entityValuesQueryKey = (entityType: string, entityId: string) => ["/customfieldvalues/" + entityType + "/" + encodeURIComponent(entityId), "MembershipApi", currentChurchId()] as const;
export const BATCH_KEY = "customfieldvalues-batch";
/** Ids per POST /customfieldvalues/query, and how many of those run at once. */
const BATCH_CHUNK = 1000;
const BATCH_CONCURRENCY = 3;

const safeKey = (k: unknown): k is string => typeof k === "string" && k !== "" && !FORBIDDEN_KEYS.has(k);

/** Invalidate every cached custom-value query for an entity type (single records and table batches) in the current church. */
export const invalidateCustomValues = (queryClient: ReturnType<typeof useQueryClient>, entityType: string) => {
  const churchId = currentChurchId();
  queryClient.invalidateQueries({
    predicate: (q) => {
      const key = q.queryKey as unknown[];
      const [first, second] = key;
      if (key[key.length - 1] !== churchId) return false;
      if (typeof first === "string" && first.startsWith("/customfieldvalues/" + entityType + "/")) return true;
      return first === BATCH_KEY && second === entityType;
    }
  });
};

/** Save values for one record; `updates` is keyed by field key. */
export const saveCustomFieldValues = async (entityType: EntityType, entityId: string, updates: Record<string, unknown>) => {
  const payload = Object.entries(updates).map(([fieldKey, value]) => ({ entityType, entityId, fieldKey, value: valueToText(value) }));
  if (payload.length === 0) return [];
  return ApiHelper.post("/customfieldvalues", payload, "MembershipApi") as Promise<CustomFieldValueRecord[]>;
};

export const useCustomFieldDefinitions = (entityType: EntityType | null | undefined, enabled = true) => {
  const query = useQuery<CustomFieldRecord[]>({
    queryKey: [...customFieldsQueryKey(entityType || "")],
    enabled: !!entityType && enabled,
    staleTime: 60 * 1000,
    retry: false
  });
  const definitions = React.useMemo(() => (query.isError ? [] : (query.data || []).filter((f) => !f.archived)), [query.data, query.isError]);
  return { definitions, isLoading: query.isLoading && !!entityType && enabled, refetch: query.refetch };
};

const toValueMap = (rows: CustomFieldValueRecord[] | undefined): CustomValues => {
  const map: CustomValues = Object.create(null);
  (rows || []).forEach((r) => { if (safeKey(r.fieldKey)) map[r.fieldKey] = r.value ?? ""; });
  return map;
};

export const useEntityCustomFields = (entityType: EntityType | null | undefined, entityId: string | null | undefined, enabled = true) => {
  const queryClient = useQueryClient();
  const { definitions, isLoading: defsLoading } = useCustomFieldDefinitions(entityType, enabled);
  const on = !!entityType && !!entityId && enabled;
  const query = useQuery<CustomFieldValueRecord[]>({
    queryKey: [...entityValuesQueryKey(entityType || "", entityId || "")],
    enabled: on,
    retry: false
  });
  const rawValues = React.useMemo(() => (query.isError ? [] : query.data || []), [query.data, query.isError]);
  const values = React.useMemo(() => toValueMap(rawValues), [rawValues]);

  const saveValues = React.useCallback(async (updates: Record<string, unknown>) => {
    if (!entityType || !entityId) return;
    await saveCustomFieldValues(entityType, entityId, updates);
    invalidateCustomValues(queryClient, entityType);
  }, [entityType, entityId, queryClient]);

  return { values, rawValues, definitions, isLoading: on && (query.isLoading || defsLoading), saveValues, refetch: query.refetch };
};

/** A short stable fingerprint for a long id list, so query keys stay small. */
const hashIds = (ids: string[]): string => {
  let h = 0x811c9dc5;
  const s = ids.join(",");
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return `${ids.length}:${(h >>> 0).toString(36)}`;
};

const chunk = <T, >(list: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

/** Run `fn` over items with at most `limit` in flight. */
const mapLimit = async <T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> => {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
};

/**
 * Values for many records via POST /customfieldvalues/query (1,000 ids per request, up to 3 at once). Runs only when
 * there are both ids and keys, so tables without custom columns never call it.
 */
export const useBatchCustomFieldValues = (entityType: EntityType | null | undefined, entityIds: string[], fieldKeys?: string[]) => {
  const ids = React.useMemo(() => [...new Set(entityIds.filter(Boolean))].sort(), [entityIds]);
  const keys = React.useMemo(() => [...new Set(fieldKeys || [])].sort(), [fieldKeys]);
  const enabled = !!entityType && ids.length > 0 && keys.length > 0;
  const idsKey = ids.length > 50 ? hashIds(ids) : ids.join(",");
  const query = useQuery<Record<string, CustomValues>>({
    queryKey: [BATCH_KEY, entityType, idsKey, keys.join(","), currentChurchId()],
    enabled,
    retry: false,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const pages = await mapLimit(chunk(ids, BATCH_CHUNK), BATCH_CONCURRENCY, (slice) => ApiHelper.post("/customfieldvalues/query", { entityType, entityIds: slice, fieldKeys: keys }, "MembershipApi") as Promise<CustomFieldValueRecord[]>);
      const out: Record<string, CustomValues> = Object.create(null);
      pages.forEach((rows) => (rows || []).forEach((r) => {
        if (!safeKey(r.entityId) || !safeKey(r.fieldKey)) return;
        (out[r.entityId] ||= Object.create(null))[r.fieldKey] = r.value ?? "";
      }));
      return out;
    }
  });
  const data = React.useMemo(() => (enabled && !query.isError ? query.data || {} : {}), [enabled, query.data, query.isError]);
  return { data, isLoading: enabled && query.isLoading };
};

/** One custom field, normalized from the API record (or a manifest definition) for inputs and widgets. */
export interface FieldDef {
  id?: string;
  key: string;
  label: string;
  type: CustomFieldType;
  choices?: CustomFieldChoice[];
  placeholder?: string;
  helperText?: string;
  required?: boolean;
  defaultValue?: unknown;
  validation?: CustomFieldValidation;
  permissions?: { view?: string; edit?: string };
  source?: string;
  packId?: string | null;
}

export const recordToFieldDef = (r: CustomFieldRecord): FieldDef | null => {
  if (!r.keyName) return null;
  const config = r.config || (() => {
    try { return r.configJson ? JSON.parse(r.configJson) : null; } catch { return null; }
  })() || {};
  return {
    id: r.id,
    key: r.keyName,
    label: r.name || r.keyName,
    type: (r.fieldType || "text") as CustomFieldType,
    choices: Array.isArray(config.choices) ? config.choices : undefined,
    placeholder: config.placeholder,
    helperText: config.helperText,
    required: config.required,
    defaultValue: config.defaultValue,
    validation: config.validation,
    permissions: config.permissions && typeof config.permissions === "object" ? config.permissions : undefined,
    source: r.source,
    packId: r.packId
  };
};

export const manifestToFieldDef = (d: CustomFieldDefinition): FieldDef => ({
  key: d.key,
  label: d.label,
  type: d.type,
  choices: d.choices,
  placeholder: d.placeholder,
  helperText: d.helperText,
  required: d.required,
  defaultValue: d.defaultValue,
  validation: d.validation,
  permissions: d.permissions,
  source: "manifest"
});

/** Field definitions keyed by field key: stored fields, plus manifest fields the API hasn't synced yet. */
export const useFieldDefs = (entityType: EntityType | null | undefined, enabled = true) => {
  const { getObjectFields } = useCustomizations();
  const { definitions, isLoading } = useCustomFieldDefinitions(entityType, enabled);
  const map = React.useMemo(() => {
    const m = new Map<string, FieldDef>();
    definitions.forEach((r) => { const d = recordToFieldDef(r); if (d) m.set(d.key, d); });
    if (entityType) getObjectFields(entityType).forEach((d) => { if (!m.has(d.key)) m.set(d.key, manifestToFieldDef(d)); });
    return m;
  }, [definitions, entityType, getObjectFields]);
  return { defs: map, isLoading };
};
