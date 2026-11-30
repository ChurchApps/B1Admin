import { OBJECT_TYPES, type EntityType, type NativeFieldMeta } from "@churchapps/customizations";
import { isEmptyValue, toBoolean, toNumber } from "./format";

export const nativeFieldMeta = (entityType: EntityType | null | undefined, bind: string | undefined): NativeFieldMeta | undefined => {
  if (!entityType || !bind) return undefined;
  return OBJECT_TYPES[entityType]?.nativeFields.find((f) => f.path === bind);
};

/** An input's text as the native record stores it: booleans and numbers become real values (blank → null). */
export const coerceNative = (entityType: EntityType | null | undefined, bind: string, value: unknown): unknown => {
  const type = nativeFieldMeta(entityType, bind)?.type as string | undefined;
  switch (type) {
    case "boolean": return toBoolean(value) ?? false;
    case "number":
    case "decimal":
    case "currency":
    case "rating": return isEmptyValue(value) ? null : toNumber(value);
    default: return value;
  }
};
