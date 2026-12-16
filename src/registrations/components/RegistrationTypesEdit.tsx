import React, { useEffect } from "react";
import { Alert, LinearProgress, Box, Stack, TextField, Button, Typography } from "@mui/material";
import { Add as AddIcon, Delete as DeleteIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { type CommerceEventInterface, type RegistrationTypeInterface } from "../registrationCommerce";
import { useEditableRowList, toNum } from "./useEditableRowList";

interface Props {
  event: CommerceEventInterface;
  onDirtyChange?: (dirty: boolean) => void;
}

// Matches the Api rule: an optional deposit above zero and no more than the price.
const depositInvalid = (row: RegistrationTypeInterface) => {
  const deposit = toNum(row.depositAmount);
  return deposit !== null && (deposit <= 0 || deposit > (toNum(row.price) ?? 0));
};

export const RegistrationTypesEdit: React.FC<Props> = ({ event, onDirtyChange }) => {
  const { rows, ready, saving, error, dirty, update, addRow, removeRow, save, ConfirmDialogElement } = useEditableRowList<RegistrationTypeInterface>({
    loadUrl: `/registrations/types/event/${event.id}?churchId=${event.churchId}`,
    saveUrl: "/registrations/types",
    deleteUrlPrefix: "/registrations/types/",
    api: "ContentApi",
    enabled: !!event.id,
    sortBy: "sort",
    newRow: (current) => ({ name: "", price: null, capacity: null, sort: current.length + 1, active: true }),
    filter: (r) => !!(r.name || "").trim(),
    coerce: (r) => ({ ...r, eventId: event.id, price: toNum(r.price), depositAmount: toNum(r.depositAmount), capacity: toNum(r.capacity), minAgeYears: toNum(r.minAgeYears), maxAgeYears: toNum(r.maxAgeYears), sort: toNum(r.sort) })
  });

  useEffect(() => { onDirtyChange?.(dirty); }, [dirty, onDirtyChange]);

  if (!ready) return error ? <Alert severity="error">{error}</Alert> : <LinearProgress />;

  return (
    <Stack spacing={1.5} inert={saving}>
      {ConfirmDialogElement}
      {rows.length === 0 && (
        <Typography variant="body2" color="text.secondary">{Locale.label("registrations.commerce.noTypes")}</Typography>
      )}
      {rows.map((row, i) => (
        <Box key={row.id || i} data-testid="registration-type-row" sx={{ p: 1.5, border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-control)" }}>
          <Stack direction="row" spacing={1} flexWrap="wrap" alignItems="center" useFlexGap>
            <TextField label={Locale.label("registrations.commerce.name")} size="small" value={row.name || ""} onChange={(e) => update(i, "name", e.target.value)} data-testid="type-name" sx={{ flex: "1 1 140px" }} />
            <TextField label={Locale.label("registrations.commerce.price")} type="number" size="small" value={row.price ?? ""} onChange={(e) => update(i, "price", e.target.value)} data-testid="type-price" sx={{ flex: "1 1 90px" }} />
            <TextField label={Locale.label("registrations.commerce.deposit")} type="number" size="small" value={row.depositAmount ?? ""} onChange={(e) => update(i, "depositAmount", e.target.value)} error={depositInvalid(row)} helperText={depositInvalid(row) ? Locale.label("registrations.commerce.depositInvalid") : undefined} data-testid="type-deposit" sx={{ flex: "1 1 90px" }} />
            <TextField label={Locale.label("registrations.commerce.capacity")} type="number" size="small" value={row.capacity ?? ""} onChange={(e) => update(i, "capacity", e.target.value)} data-testid="type-capacity" sx={{ flex: "1 1 90px" }} />
            <TextField label={Locale.label("registrations.commerce.minAge", "Min age")} type="number" size="small" value={row.minAgeYears ?? ""} onChange={(e) => update(i, "minAgeYears", e.target.value)} slotProps={{ htmlInput: { min: 0 } }} data-testid="type-min-age" sx={{ flex: "1 1 80px" }} />
            <TextField label={Locale.label("registrations.commerce.maxAge", "Max age")} type="number" size="small" value={row.maxAgeYears ?? ""} onChange={(e) => update(i, "maxAgeYears", e.target.value)} slotProps={{ htmlInput: { min: 0 } }} data-testid="type-max-age" sx={{ flex: "1 1 80px" }} />
            <TextField label={Locale.label("registrations.commerce.sort")} type="number" size="small" value={row.sort ?? ""} onChange={(e) => update(i, "sort", e.target.value)} data-testid="type-sort" sx={{ flex: "0 1 70px" }} />
            <AppIconButton intent="remove" label={Locale.label("common.delete")} icon={<DeleteIcon />} onClick={() => removeRow(i)} />
          </Stack>
        </Box>
      ))}
      {rows.length > 0 && (
        <Typography variant="caption" color="text.secondary">{Locale.label("registrations.commerce.ageHint", "Ages are in years and inclusive. When a household member's birthdate fits a type's age range, the signup page picks that type for them.")}</Typography>
      )}
      {error && <Alert severity="error">{error}</Alert>}
      <Stack direction="row" spacing={1}>
        <Button size="small" startIcon={<AddIcon />} onClick={addRow} data-testid="add-registration-type">{Locale.label("registrations.commerce.addType")}</Button>
        <Button size="small" variant="contained" onClick={save} disabled={saving} data-testid="save-registration-types">{saving ? Locale.label("common.saving") : Locale.label("common.save")}</Button>
      </Stack>
    </Stack>
  );
};
