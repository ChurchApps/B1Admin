import { TableCell } from "@mui/material";
import type { ResolvedColumn } from "@churchapps/customizations";
import type { SortableColumn } from "../../components/ui";
import type { TableCustomization } from "./useTableCustomization";

export const ROW_ACTIONS_COLUMN = "__rowActions";

/**
 * Header columns for SortableTableHead: built-ins keep the page's own header settings (label, sortable, align,
 * width), custom columns come from the manifest, and a trailing row-actions column appears when there are any.
 */
export const toSortableColumns = <T, >(tc: TableCustomization<T>, native: Record<string, Partial<SortableColumn>>): SortableColumn[] => {
  const cols: SortableColumn[] = tc.columns.map((c: ResolvedColumn) => {
    const n = native[c.id];
    if (c.builtIn) {
      const label = tc.relabeledIds.has(c.id) || n?.label === undefined ? c.label : n.label;
      return { key: c.id, label, sortable: n?.sortable ?? c.sortable, align: c.align ?? n?.align, minWidth: c.width ?? n?.minWidth };
    }
    return { key: c.id, label: c.label, sortable: c.sortable !== false, align: c.align, minWidth: c.width };
  });
  if (tc.rowActions.length) cols.push({ key: ROW_ACTIONS_COLUMN, label: "", sortable: false, align: "right" });
  return cols;
};

/** One manifest-defined cell. */
export const CustomCell = <T, >({ tc, row, col }: { tc: TableCustomization<T>; row: T; col: ResolvedColumn }) => (
  <TableCell align={col.align} data-testid={`custom-cell-${col.id}`}>{tc.renderCell(row, col)}</TableCell>
);
