export { CustomizationProvider, useCustomizations, ACTIVE_CUSTOMIZATIONS_QUERY_KEY, activeCustomizationsQueryKey, SAFE_MODE_STORAGE_KEY, EMPTY_MERGED } from "./CustomizationContext";
export type { CustomizationContextValue } from "./CustomizationContext";
export * from "./types";
export { hasPermission, hasAllPermissions, baseScope, isVisible, readValue, blocksNeedCustom } from "./scope";
export {
  useCustomFieldDefinitions,
  useEntityCustomFields,
  useBatchCustomFieldValues,
  useFieldDefs,
  saveCustomFieldValues,
  invalidateCustomValues,
  customFieldsQueryKey,
  entityValuesQueryKey,
  recordToFieldDef
} from "./hooks/useCustomFields";
export type { FieldDef } from "./hooks/useCustomFields";
export { useSectionLayout } from "./hooks/useSectionLayout";
export { useFormCustomization } from "./hooks/useFormCustomization";
export type { ResolvedFieldOverride } from "./hooks/useFormCustomization";
export { useEditScreenFields } from "./hooks/useEditScreenFields";
// Renderers (display widgets, inputs, actions, forms) are not exported: they load lazily through CustomSlot / CustomBlocks.
export { CustomSlot, CustomBlocks, saveNativeFields } from "./slots/CustomSlot";
export type { SlotContext } from "./slots/CustomSlot";
export { useTableCustomization } from "./tables/useTableCustomization";
export type { TableCustomization } from "./tables/useTableCustomization";
export { TableColumnsButton } from "./tables/TableColumnsButton";
export { CustomCell, toSortableColumns, ROW_ACTIONS_COLUMN } from "./tables/CustomizableTable";
export { formatValueText, hydrateCustomValues, valueToText } from "./format";
export { exportHeadersWithCustom, useCustomValuesSaver, requiredOverrideErrors } from "./helpers";
