import React from "react";
import { Locale } from "@churchapps/apphelper";
import { Stack } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import {
  TABLE_REGISTRY,
  evalExprSafe,
  extractCustomFieldKeysFromTable,
  getNestedValue,
  type BuiltInColumnMeta,
  type DisplayBlock,
  type EntityType,
  type ResolvedColumn,
  type Scope,
  type SlotBlock
} from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { BlockContext, type BlockContextValue, type BlockLayout } from "../blocks/BlockContext";
import { LazyRenderBlocks } from "../blocks/LazyRenderBlocks";
import { DisplayValue, defaultDisplayFor } from "../display/DisplayWidget";
import { EntityNameContext, useEntityNameCache } from "../display/EntityNameCache";
import { formatValueText, hydrateCustomValues, isEmptyValue, sortKey, valueToText } from "../format";
import { invalidateCustomValues, saveCustomFieldValues, useBatchCustomFieldValues, useFieldDefs, type FieldDef } from "../hooks/useCustomFields";
import { baseScope, customKeyOf, hasAllPermissions } from "../scope";
import { saveNativeFields } from "../slots/CustomSlot";
import type { CustomValues } from "../types";

const REF_ENTITY: Partial<Record<string, EntityType>> = { personRef: "person", groupRef: "group", fundRef: "fund" };
const NO_VALUES: CustomValues = {};
const renderLazyBlocks = (blocks: SlotBlock[], layout?: BlockLayout) => <LazyRenderBlocks blocks={blocks} layout={layout} />;

export const TABLE_COLS_STORAGE_PREFIX = "b1admin-table-cols:";

const readUserCols = (tableId: string): Record<string, boolean> => {
  try {
    const raw = window.localStorage.getItem(TABLE_COLS_STORAGE_PREFIX + tableId);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
};

const writeUserCols = (tableId: string, cols: Record<string, boolean>) => {
  try {
    if (Object.keys(cols).length) window.localStorage.setItem(TABLE_COLS_STORAGE_PREFIX + tableId, JSON.stringify(cols));
    else window.localStorage.removeItem(TABLE_COLS_STORAGE_PREFIX + tableId);
  } catch { /* storage unavailable */ }
};

export interface TableCustomizationOptions<T> {
  tableId: string;
  /** The page's own columns in their native order (localized labels). Defaults to TABLE_REGISTRY. */
  builtInColumns?: (BuiltInColumnMeta | string)[];
  rows: T[];
  getRowId: (row: T) => string | null | undefined;
  /** Defaults to TABLE_REGISTRY[tableId].entityType. */
  entityType?: EntityType;
  /** After a row action's form or inlineEdit saves (e.g. to reload native rows). */
  onSaved?: () => void;
}

const rowActionsScreen = (tableId: string) => `table:${tableId}`;

/**
 * Church table customization layered with the user's own column choices. When the church has no customization
 * for this table, `active` is false, `columns` are exactly the built-ins and no extra request is made.
 */
export const useTableCustomization = <T, >({ tableId, builtInColumns, rows, getRowId, entityType: entityTypeProp, onSaved }: TableCustomizationOptions<T>) => {
  const queryClient = useQueryClient();
  const { merged, resolveTable } = useCustomizations();
  const entityType = entityTypeProp ?? (Object.prototype.hasOwnProperty.call(TABLE_REGISTRY, tableId) ? TABLE_REGISTRY[tableId].entityType : undefined);
  const active = Object.prototype.hasOwnProperty.call(merged.tables, tableId);
  const builtInKey = JSON.stringify(builtInColumns ?? null);
  const resolved = React.useMemo(() => resolveTable(tableId, builtInColumns), [resolveTable, tableId, builtInKey]);
  /** Built-in columns the church renamed; every other built-in keeps the page's own header. */
  const relabeledIds = React.useMemo(() => new Set((active ? merged.tables[tableId]?.columns || [] : []).filter((c) => typeof c?.label === "string").map((c) => c.id)), [active, merged, tableId]);

  const [userCols, setUserCols] = React.useState<Record<string, boolean>>(() => readUserCols(tableId));
  React.useEffect(() => { setUserCols(readUserCols(tableId)); }, [tableId]);

  const permitted = React.useMemo(() => resolved.columns.filter((c) => hasAllPermissions(c.permissions)), [resolved.columns]);
  const isColumnVisible = React.useCallback((id: string) => {
    const col = permitted.find((c) => c.id === id);
    if (!col) return false;
    return active && Object.prototype.hasOwnProperty.call(userCols, id) ? userCols[id] : col.defaultVisible;
  }, [permitted, userCols, active]);
  const columns = React.useMemo(() => permitted.filter((c) => isColumnVisible(c.id)), [permitted, isColumnVisible]);

  const setColumnVisible = React.useCallback((id: string, on: boolean) => {
    setUserCols((prev) => {
      const col = permitted.find((c) => c.id === id);
      const next = { ...prev };
      if (col && col.defaultVisible === on) delete next[id];
      else next[id] = on;
      writeUserCols(tableId, next);
      return next;
    });
  }, [permitted, tableId]);
  const resetToChurchDefault = React.useCallback(() => { writeUserCols(tableId, {}); setUserCols({}); }, [tableId]);

  const customKeys = React.useMemo(() => (active ? extractCustomFieldKeysFromTable(columns, resolved.rowActions) : []), [active, columns, resolved.rowActions]);
  const entityIds = React.useMemo(() => (customKeys.length ? rows.map((r) => getRowId(r) || "").filter(Boolean) : []), [rows, customKeys.length, getRowId]);
  const { data: customValues, isLoading: valuesLoading } = useBatchCustomFieldValues(entityType, entityIds, customKeys);
  // Definitions only matter when a column or row action reads a custom field.
  const { defs } = useFieldDefs(entityType, customKeys.length > 0);
  /** Typed custom values per row id, for expressions (stored text stays in customValues). */
  const hydrated = React.useMemo(() => {
    const out = new Map<string, Record<string, unknown>>();
    Object.keys(customValues).forEach((id) => out.set(id, hydrateCustomValues(customValues[id], defs)));
    return out;
  }, [customValues, defs]);

  const base = React.useMemo(() => baseScope(), []);
  const rowScope = React.useCallback((row: T): Scope => {
    const id = getRowId(row) || "";
    return { ...base, row, ...(entityType ? { [entityType]: row } : {}), custom: hydrated.get(id) || {} };
  }, [base, hydrated, entityType, getRowId]);

  const getCellValue = React.useCallback((row: T, col: ResolvedColumn): unknown => {
    const scope = rowScope(row);
    if (col.expr) return evalExprSafe(col.expr, scope, undefined);
    if (col.bind) return getNestedValue(scope, col.bind);
    return undefined;
  }, [rowScope]);

  const displayOf = React.useCallback((col: ResolvedColumn) => col.display || (col.url && !col.bind && !col.expr ? "link" : defaultDisplayFor(col.bind, defs)), [defs]);
  const defOf = React.useCallback((col: ResolvedColumn): FieldDef | undefined => { const k = customKeyOf(col.bind); return k ? defs.get(k) : undefined; }, [defs]);
  /** entityLink columns: the column's entityType, else the bound field's (personRef → person, ...). */
  const entityTypeOf = React.useCallback((col: ResolvedColumn): EntityType | undefined => col.entityType ?? REF_ENTITY[defOf(col)?.type || ""], [defOf]);

  // Every id an entityLink column shows, so names load in a few batched requests instead of one per cell.
  const nameRefs = React.useMemo(() => {
    const refs: Partial<Record<EntityType, string[]>> = {};
    columns.filter((c) => !c.builtIn && displayOf(c) === "entityLink").forEach((c) => {
      const type = entityTypeOf(c);
      if (!type) return;
      const list = (refs[type] ||= []);
      rows.forEach((r) => { const v = getCellValue(r, c); if (!isEmptyValue(v)) list.push(valueToText(v).trim()); });
    });
    return refs;
  }, [columns, rows, displayOf, entityTypeOf, getCellValue]);
  const nameLookup = useEntityNameCache(nameRefs);

  /** A custom column's cell; built-in columns return undefined so the page renders them natively. */
  const renderCell = React.useCallback((row: T, col: ResolvedColumn): React.ReactNode => {
    const scope = rowScope(row);
    const value = getCellValue(row, col);
    const block: Partial<DisplayBlock> = {
      bind: col.bind,
      expr: col.expr,
      colorMap: col.colorMap,
      defaultColor: col.defaultColor,
      url: col.url,
      target: col.target,
      trueLabel: col.trueLabel,
      falseLabel: col.falseLabel,
      label: col.label,
      entityType: entityTypeOf(col),
      max: col.max
    };
    return (
      <EntityNameContext.Provider value={nameLookup}>
        <DisplayValue type={displayOf(col)} value={value} block={block} scope={scope} def={defOf(col)} />
      </EntityNameContext.Provider>
    );
  }, [rowScope, getCellValue, displayOf, defOf, entityTypeOf, nameLookup]);

  const getSortValue = React.useCallback((row: T, col: ResolvedColumn) => sortKey(getCellValue(row, col), displayOf(col)), [getCellValue, displayOf]);

  /** Comparators for useSortableData, keyed by custom column id. */
  const comparators = React.useMemo(() => {
    const out: Record<string, (a: T, b: T) => number> = {};
    columns.filter((c) => !c.builtIn).forEach((c) => {
      out[c.id] = (a, b) => {
        const av = getSortValue(a, c);
        const bv = getSortValue(b, c);
        if (typeof av === "number" && typeof bv === "number") return av - bv;
        return String(av).localeCompare(String(bv));
      };
    });
    return out;
  }, [columns, getSortValue]);

  const exportColumns = React.useMemo(() => columns.filter((c) => !c.builtIn && c.exportable !== false), [columns]);
  const getExportHeaders = React.useCallback(() => exportColumns.map((c) => ({ label: c.label, key: `custom_${c.id}` })), [exportColumns]);
  /** Rows with each custom column's text added under `custom_<id>`, for ExportButton / CSV. */
  const getExportData = React.useCallback(<R extends object>(exportRows: R[], sourceRows?: T[]): (R & Record<string, string>)[] => exportRows.map((r, i) => {
    const source = (sourceRows ? sourceRows[i] : r) as unknown as T;
    const extra: Record<string, string> = {};
    exportColumns.forEach((c) => { extra[`custom_${c.id}`] = formatValueText(getCellValue(source, c), displayOf(c), { trueLabel: c.trueLabel, falseLabel: c.falseLabel, choices: defOf(c)?.choices }); });
    return { ...r, ...extra };
  }), [exportColumns, getCellValue, displayOf, defOf]);

  const rowActions = React.useMemo(() => resolved.rowActions.filter((a) => hasAllPermissions(a.permissions)), [resolved.rowActions]);
  const renderRowActions = React.useCallback((row: T): React.ReactNode => {
    if (!rowActions.length) return null;
    const entityId = getRowId(row) || undefined;
    // openModal forms and inlineEdit inside row actions save to the row's record.
    const saveValues = entityType
      ? async (customUpdates: Record<string, unknown>, native: Record<string, unknown>) => {
        if (Object.keys(customUpdates).length) {
          if (!entityId) throw new Error(Locale.label("customizations.saveRecordFirst"));
          await saveCustomFieldValues(entityType, entityId, customUpdates);
          invalidateCustomValues(queryClient, entityType);
        }
        if (Object.keys(native).length) await saveNativeFields(entityType, row, native);
        onSaved?.();
      }
      : undefined;
    const value: BlockContextValue = {
      screenId: rowActionsScreen(tableId),
      entityType: entityType ?? null,
      entityId,
      scope: rowScope(row),
      rawCustom: (entityId && customValues[entityId]) || NO_VALUES,
      defs,
      saveValues,
      renderBlocks: renderLazyBlocks
    };
    return (
      <BlockContext.Provider value={value}>
        <Stack direction="row" spacing={0.5} justifyContent="flex-end" onClick={(e) => e.stopPropagation()}>
          <LazyRenderBlocks blocks={rowActions} layout="inline" />
        </Stack>
      </BlockContext.Provider>
    );
  }, [
    rowActions, tableId, entityType, getRowId, rowScope, customValues, defs, queryClient, onSaved
  ]);

  return {
    tableId,
    entityType,
    active,
    resolved,
    relabeledIds,
    /** Visible columns in order (built-in and custom). */
    columns,
    /** Every column the picker offers. */
    pickerColumns: permitted,
    customColumns: columns.filter((c) => !c.builtIn),
    isColumnVisible,
    setColumnVisible,
    resetToChurchDefault,
    hasUserOverrides: Object.keys(userCols).length > 0,
    customValues,
    valuesLoading,
    rowScope,
    getCellValue,
    renderCell,
    getSortValue,
    comparators,
    getExportHeaders,
    getExportData,
    rowActions,
    renderRowActions,
    defaultSort: resolved.defaultSort
  };
};

export type TableCustomization<T> = ReturnType<typeof useTableCustomization<T>>;
