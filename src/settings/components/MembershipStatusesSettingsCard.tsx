import { publicSettingsKey } from "../../hooks/usePublicSettings";
import React from "react";
import type { GenericSettingInterface } from "@churchapps/helpers";
import { Locale, Permissions } from "@churchapps/apphelper";
import { Alert, Box, Button, FormControlLabel, IconButton, MenuItem, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import { Delete as DeleteIcon, Label as LabelIcon } from "@mui/icons-material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiHelper, UserHelper } from "../../helpers";
import { FormCard } from "../../components/ui";
import {
  BASE_STATUSES,
  MAX_CUSTOM_STATUSES,
  MEMBERSHIP_STATUSES_KEY,
  MEMBERSHIP_STATUS_MAX_LENGTH,
  NEVER_HIDDEN_STATUSES,
  getMembershipStatusOptions,
  isBuiltInStatus,
  parseMembershipStatuses
} from "../../people/helpers/MembershipStatusOptions";

interface Row { name: string; base: string; savedName?: string }
interface Demographics { membershipStatus?: { name: string; count: number }[] }

// The church's own membership statuses, each behaving like a built-in, plus hiding built-ins
// (stored as the public membershipStatuses setting).
export const MembershipStatusesSettingsCard: React.FC = () => {
  const queryClient = useQueryClient();
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const settings = useQuery<GenericSettingInterface[]>({ queryKey: ["/settings", "MembershipApi"], placeholderData: [] });
  const setting = (settings.data || []).find((s) => s.keyName === MEMBERSHIP_STATUSES_KEY);
  const canViewPeople = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const demographics = useQuery<Demographics>({ queryKey: ["/people/demographics", "MembershipApi"], enabled: canViewPeople });

  const fromSetting = React.useCallback(() => {
    const config = parseMembershipStatuses(setting?.value);
    return { rows: config.custom.map((c) => ({ ...c, savedName: c.name })), hidden: config.hidden };
  }, [setting?.value]);

  const [rows, setRows] = React.useState<Row[]>(() => fromSetting().rows);
  const [hidden, setHidden] = React.useState<string[]>(() => fromSetting().hidden);
  const [newName, setNewName] = React.useState("");
  const [newBase, setNewBase] = React.useState("Guest");
  const [error, setError] = React.useState("");
  const [saved, setSaved] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    const s = fromSetting();
    setRows(s.rows);
    setHidden(s.hidden);
  }, [fromSetting]);

  const countFor = (name?: string) => {
    if (!name) return 0;
    return demographics.data?.membershipStatus?.find((m) => m.name === name)?.count || 0;
  };

  const baseLabel = (base: string) => getMembershipStatusOptions().find((o) => o.value === base)?.label || base;

  const nameError = (name: string, ignoreIndex: number): string => {
    const trimmed = name.trim();
    if (!trimmed) return Locale.label("settings.membershipStatuses.nameRequired");
    if (isBuiltInStatus(trimmed)) return Locale.label("settings.membershipStatuses.builtInName");
    if (rows.some((r, i) => i !== ignoreIndex && r.name.trim().toLowerCase() === trimmed.toLowerCase())) return Locale.label("settings.membershipStatuses.duplicate");
    return "";
  };

  const handleAdd = () => {
    const name = newName.trim().slice(0, MEMBERSHIP_STATUS_MAX_LENGTH);
    const err = nameError(name, -1);
    if (err) { setError(err); return; }
    if (rows.length >= MAX_CUSTOM_STATUSES) { setError(Locale.label("settings.membershipStatuses.tooMany")); return; }
    setRows([...rows, { name, base: newBase }]);
    setNewName("");
    setNewBase("Guest");
    setError("");
    setSaved(false);
  };

  const updateRow = (index: number, changes: Partial<Row>) => {
    setRows(rows.map((r, i) => (i === index ? { ...r, ...changes } : r)));
    setSaved(false);
  };

  const toggleHidden = (status: string, hide: boolean) => {
    setHidden(hide ? [...hidden, status] : hidden.filter((h) => h !== status));
    setSaved(false);
  };

  const handleSave = async () => {
    for (let i = 0; i < rows.length; i++) {
      const err = nameError(rows[i].name, i);
      if (err) { setError(err + " (" + (rows[i].name || "—") + ")"); return; }
    }
    setSaving(true);
    setError("");
    try {
      // Renaming a status moves everyone who has it to the new name.
      for (const r of rows) {
        if (r.savedName && r.savedName !== r.name.trim()) {
          await ApiHelper.post("/people/membershipStatus/rename", { from: r.savedName, to: r.name.trim() }, "MembershipApi");
        }
      }
      const value = JSON.stringify({ custom: rows.map((r) => ({ name: r.name.trim(), base: r.base })), hidden });
      const s: GenericSettingInterface = { ...(setting || { churchId, public: 1, keyName: MEMBERSHIP_STATUSES_KEY }), value };
      await ApiHelper.post("/settings", [s], "MembershipApi");
      await queryClient.invalidateQueries({ queryKey: ["/settings", "MembershipApi"] });
      await queryClient.invalidateQueries({ queryKey: publicSettingsKey(churchId) });
      await queryClient.invalidateQueries({ queryKey: ["/people/demographics", "MembershipApi"] });
      setRows(rows.map((r) => ({ ...r, name: r.name.trim(), savedName: r.name.trim() })));
      setSaved(true);
    } catch (e) {
      setError((e instanceof Error ? e.message : "") || String(e));
    } finally {
      setSaving(false);
    }
  };

  const baseSelect = (value: string, onChange: (v: string) => void, testId: string, label?: string) => (
    <TextField select size="small" label={label} value={value} onChange={(e) => onChange(e.target.value)} sx={{ minWidth: 180 }} inputProps={{ "data-testid": testId }}>
      {BASE_STATUSES.map((b) => <MenuItem key={b} value={b}>{baseLabel(b)}</MenuItem>)}
    </TextField>
  );

  return (
    <FormCard
      data-testid="membership-statuses-card"
      icon={<LabelIcon />}
      title={Locale.label("settings.membershipStatuses.title")}
      onSave={handleSave}
      isSubmitting={saving}
      saveText={Locale.label("settings.membershipStatuses.save")}
      saveTestId="save-membership-statuses-button">
      <Typography variant="body2" color="text.secondary">{Locale.label("settings.membershipStatuses.description")}</Typography>

      <Typography variant="subtitle2" component="h3">{Locale.label("settings.membershipStatuses.builtIn")}</Typography>
      <Box sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, columnGap: 2 }}>
        {getMembershipStatusOptions().map((o) => {
          const locked = NEVER_HIDDEN_STATUSES.includes(o.value);
          const control = (
            <FormControlLabel
              label={o.label}
              control={<Switch size="small" checked={!hidden.includes(o.value)} disabled={locked} onChange={(e) => toggleHidden(o.value, !e.target.checked)} slotProps={{ input: { "data-testid": "status-shown-" + o.value } as React.InputHTMLAttributes<HTMLInputElement> }} />} />
          );
          return locked
            ? <Tooltip key={o.value} title={Locale.label("settings.membershipStatuses.cannotHide")}><span>{control}</span></Tooltip>
            : <React.Fragment key={o.value}>{control}</React.Fragment>;
        })}
      </Box>
      <Typography variant="caption" color="text.secondary">{Locale.label("settings.membershipStatuses.hiddenHelp")}</Typography>

      <Typography variant="subtitle2" component="h3">{Locale.label("settings.membershipStatuses.yourStatuses")}</Typography>
      {rows.length === 0 && <Typography variant="body2" color="text.secondary">{Locale.label("settings.membershipStatuses.none")}</Typography>}
      {rows.map((r, i) => {
        const count = countFor(r.savedName);
        return (
          <Stack key={i} direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "stretch", sm: "flex-start" }} data-testid={"custom-status-row-" + i}>
            <TextField
              size="small"
              label={Locale.label("settings.membershipStatuses.name")}
              value={r.name}
              onChange={(e) => updateRow(i, { name: e.target.value })}
              helperText={count > 0 ? Locale.label("settings.membershipStatuses.peopleCount").replace("{count}", String(count)) : " "}
              inputProps={{ maxLength: MEMBERSHIP_STATUS_MAX_LENGTH, "data-testid": "custom-status-name-" + i }} />
            {baseSelect(r.base, (v) => updateRow(i, { base: v }), "custom-status-base-" + i, Locale.label("settings.membershipStatuses.behavesLike"))}
            <Tooltip title={count > 0 ? Locale.label("settings.membershipStatuses.cannotDelete").replace("{count}", String(count)) : Locale.label("common.delete")}>
              <span>
                <IconButton aria-label={Locale.label("common.delete")} disabled={count > 0} onClick={() => { setRows(rows.filter((_r, idx) => idx !== i)); setSaved(false); }} data-testid={"custom-status-delete-" + i}>
                  <DeleteIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </Stack>
        );
      })}

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems={{ xs: "stretch", sm: "flex-start" }}>
        <TextField
          size="small"
          label={Locale.label("settings.membershipStatuses.newStatus")}
          value={newName}
          onChange={(e) => { setNewName(e.target.value); setError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleAdd(); } }}
          inputProps={{ maxLength: MEMBERSHIP_STATUS_MAX_LENGTH, "data-testid": "new-status-name-input" }} />
        {baseSelect(newBase, setNewBase, "new-status-base-select", Locale.label("settings.membershipStatuses.behavesLike"))}
        <Button variant="outlined" onClick={handleAdd} data-testid="add-status-button">{Locale.label("settings.membershipStatuses.add")}</Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">{Locale.label("settings.membershipStatuses.behavesLikeHelp")}</Typography>
      {error && <Alert severity="error" data-testid="membership-statuses-error">{error}</Alert>}
      {saved && <Alert severity="success" data-testid="membership-statuses-saved">{Locale.label("settings.membershipStatuses.saved")}</Alert>}
    </FormCard>
  );
};
