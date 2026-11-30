import type { CustomFieldChoice, CustomFieldType, CustomizationManifest, EntityType, MergedCustomization } from "@churchapps/customizations";

/** A custom field definition as /customfields returns it. */
export interface CustomFieldRecord {
  id?: string;
  entityType?: EntityType;
  keyName?: string;
  name?: string;
  fieldType?: CustomFieldType;
  configJson?: string | null;
  config?: CustomFieldConfig | null;
  source?: "ui" | "manifest" | "legacy" | string;
  packId?: string | null;
  archived?: boolean;
  sort?: number;
}

export interface CustomFieldConfig {
  choices?: CustomFieldChoice[];
  placeholder?: string;
  helperText?: string;
  defaultValue?: unknown;
  required?: boolean;
  validation?: { min?: number; max?: number; minLength?: number; maxLength?: number; pattern?: string; message?: string };
  permissions?: { view?: string; edit?: string };
}

/** One stored value as /customfieldvalues returns it. */
export interface CustomFieldValueRecord {
  id?: string;
  entityType?: string;
  entityId?: string;
  fieldId?: string;
  fieldKey?: string;
  value?: string | null;
}

/** A pack as /customizations/active returns it. */
export interface ActivePack {
  id?: string;
  packId: string;
  name?: string;
  version?: number;
  sort?: number;
  enabled?: boolean;
  status?: string;
  updatedAt?: string | null;
  manifest: CustomizationManifest;
}

export interface ActiveCustomizations {
  packs: ActivePack[];
  merged: MergedCustomization;
}

/** A stored pack row as GET /customizations and /:packId/history return it. */
export interface CustomizationPackRow {
  id?: string;
  packId: string;
  name?: string;
  version: number;
  enabled: boolean;
  sort: number;
  status?: string;
  manifestJson?: string;
  updatedAt?: string | null;
  updatedBy?: string | null;
}

/** Custom values for one record, keyed by field key. Values are stored as text. */
export type CustomValues = Record<string, string>;
