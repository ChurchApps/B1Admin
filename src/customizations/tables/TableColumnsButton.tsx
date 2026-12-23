import React from "react";
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Grid, Typography } from "@mui/material";
import { ViewColumn as ViewColumnIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import type { ResolvedColumn } from "@churchapps/customizations";
import { AppIconButton } from "../../components/ui/AppIconButton";

interface Props {
  tableId: string;
  columns: ResolvedColumn[];
  isColumnVisible: (id: string) => boolean;
  setColumnVisible: (id: string, on: boolean) => void;
  resetToChurchDefault: () => void;
  hasUserOverrides?: boolean;
  /** Built-in columns that must stay on (e.g. the name column). */
  lockedIds?: string[];
}

const SYSTEM_IDS = new Set(["edit", "actions", "deleteOption"]);

/** Column picker for customizable tables: standard and custom columns, layered on the church defaults. */
export const TableColumnsButton: React.FC<Props> = ({ tableId, columns, isColumnVisible, setColumnVisible, resetToChurchDefault, hasUserOverrides, lockedIds = [] }) => {
  const [open, setOpen] = React.useState(false);
  const testBase = `table-columns-${tableId.replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  const pickable = columns.filter((c) => !SYSTEM_IDS.has(c.id) && c.label);
  const standard = pickable.filter((c) => c.builtIn);
  const custom = pickable.filter((c) => !c.builtIn);

  const item = (c: ResolvedColumn) => (
    <Grid key={c.id} size={{ xs: 12, sm: 6, md: 4 }}>
      <FormControlLabel
        control={<Checkbox size="small" checked={isColumnVisible(c.id)} disabled={lockedIds.includes(c.id)} onChange={(e) => setColumnVisible(c.id, e.target.checked)} data-testid={`${testBase}-checkbox-${c.id}`} />}
        label={c.label}
      />
    </Grid>
  );

  return (
    <>
      <AppIconButton label={Locale.label("people.peopleColumns.selectColumns", "Select columns")} icon={<ViewColumnIcon />} tone="card" onClick={() => setOpen(true)} data-testid={`${testBase}-btn`} />
      <Dialog open={open} onClose={() => setOpen(false)} fullWidth maxWidth="md" data-testid={`${testBase}-dialog`}>
        <DialogTitle>{Locale.label("people.peopleColumns.filt", "Columns")}</DialogTitle>
        <DialogContent>
          {standard.length > 0 && (
            <Box sx={{ mb: 2 }}>
              <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{Locale.label("people.peopleColumns.stand", "Standard")}</Typography>
              <Grid container spacing={0.5}>{standard.map(item)}</Grid>
            </Box>
          )}
          <Box>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{Locale.label("people.peopleColumns.cust", "Custom")}</Typography>
            {custom.length > 0 ? <Grid container spacing={0.5}>{custom.map(item)}</Grid> : <Typography variant="body2" color="text.secondary">{Locale.label("people.peopleColumns.noFilt", "No custom columns")}</Typography>}
          </Box>
        </DialogContent>
        <DialogActions sx={{ justifyContent: "space-between", px: 3 }}>
          <Button onClick={resetToChurchDefault} disabled={!hasUserOverrides} data-testid={`${testBase}-reset`}>{Locale.label("customizations.resetToDefault")}</Button>
          <Button variant="contained" onClick={() => setOpen(false)}>{Locale.label("common.close", "Close")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
