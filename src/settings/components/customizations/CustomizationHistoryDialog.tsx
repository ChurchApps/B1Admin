import React from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  Typography
} from "@mui/material";
import { ExpandLess as ExpandLessIcon, ExpandMore as ExpandMoreIcon, Restore as RestoreIcon } from "@mui/icons-material";
import { useQuery } from "@tanstack/react-query";
import { Loading, Locale } from "@churchapps/apphelper";
import { LoadingButton } from "../../../components/ui";
import type { CustomizationPackRow } from "../../../customizations";
import { historyQueryKey, postMembership, prettyJson } from "./customizationHelpers";

interface Props {
  pack: CustomizationPackRow;
  onClose: () => void;
  onRolledBack: (row: CustomizationPackRow | null, fromVersion: number) => void;
}

const formatDate = (value: string | null | undefined) => {
  if (!value) return "";
  const d = new Date(value);
  return isNaN(d.getTime()) ? String(value) : d.toLocaleString();
};

export const CustomizationHistoryDialog: React.FC<Props> = ({ pack, onClose, onRolledBack }) => {
  const history = useQuery<CustomizationPackRow[]>({ queryKey: [...historyQueryKey(pack.packId)], retry: false });
  const [expanded, setExpanded] = React.useState<number | null>(null);
  const [rollingBack, setRollingBack] = React.useState<number | null>(null);
  const [error, setError] = React.useState("");

  const rows = React.useMemo(() => [...(history.data || [])].sort((a, b) => Number(b.version) - Number(a.version)), [history.data]);
  const currentVersion = Math.max(Number(pack.version) || 0, ...rows.map((r) => Number(r.version) || 0));

  const handleRollback = async (version: number) => {
    setError("");
    setRollingBack(version);
    const res = await postMembership<CustomizationPackRow>("/customizations/" + encodeURIComponent(pack.packId) + "/rollback/" + version, {});
    setRollingBack(null);
    if (res.ok) onRolledBack(res.data || null, version);
    else setError(res.errors.length ? res.errors.map((e) => (e.path && e.path !== "$" ? e.path + " — " : "") + e.message).join("; ") : res.message);
  };

  return (
    <Dialog open onClose={rollingBack !== null ? undefined : onClose} fullWidth maxWidth="md" data-testid="customization-history-dialog" aria-labelledby="customization-history-title">
      <DialogTitle id="customization-history-title">
        {Locale.label("settings.customizations.historyTitle", "Version history: {name}").replace("{name}", pack.name || pack.packId)}
      </DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }} data-testid="customization-rollback-error">{error}</Alert>}
        {history.isLoading ? <Loading /> : history.isError ? (
          <Alert severity="error">{Locale.label("settings.customizations.historyFailed", "Couldn't load the version history.")}</Alert>
        ) : rows.length === 0 ? (
          <Typography variant="body2" color="text.secondary">{Locale.label("settings.customizations.noHistory", "No versions yet.")}</Typography>
        ) : (
          <Stack spacing={1.5}>
            {rows.map((row) => {
              const version = Number(row.version);
              const isCurrent = version === currentVersion;
              const open = expanded === version;
              return (
                <Box key={version} data-testid={`pack-history-row-v${version}`} sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 1.5 }}>
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap sx={{ flexWrap: "wrap" }}>
                    <Chip size="small" label={"v" + version} color={isCurrent ? "primary" : "default"} />
                    {isCurrent && <Chip size="small" variant="outlined" color="success" label={Locale.label("settings.customizations.current", "Current")} />}
                    <Typography variant="body2" color="text.secondary">{formatDate(row.updatedAt)}</Typography>
                    {row.name && <Typography variant="body2" sx={{ fontWeight: 500 }}>{row.name}</Typography>}
                    <Box sx={{ flex: 1 }} />
                    <Button
                      size="small"
                      startIcon={open ? <ExpandLessIcon /> : <ExpandMoreIcon />}
                      onClick={() => setExpanded(open ? null : version)}
                      aria-expanded={open}
                      data-testid={`pack-history-json-toggle-v${version}`}>
                      {open ? Locale.label("settings.customizations.hideJson", "Hide JSON") : Locale.label("settings.customizations.showJson", "Show JSON")}
                    </Button>
                    {!isCurrent && (
                      <LoadingButton
                        size="small"
                        variant="outlined"
                        startIcon={<RestoreIcon />}
                        loading={rollingBack === version}
                        disabled={rollingBack !== null}
                        onClick={() => handleRollback(version)}
                        data-testid={`pack-rollback-v${version}`}>
                        {Locale.label("settings.customizations.rollbackTo", "Rollback to v{version}").replace("{version}", String(version))}
                      </LoadingButton>
                    )}
                  </Stack>
                  <Collapse in={open} unmountOnExit>
                    <Box
                      component="pre"
                      data-testid={`pack-history-json-v${version}`}
                      sx={{ mt: 1.5, mb: 0, p: 1.5, maxHeight: 320, overflow: "auto", bgcolor: "action.hover", borderRadius: 1, fontFamily: "monospace", fontSize: "0.75rem", whiteSpace: "pre" }}>
                      {prettyJson(row.manifestJson)}
                    </Box>
                  </Collapse>
                </Box>
              );
            })}
          </Stack>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={onClose} disabled={rollingBack !== null}>{Locale.label("common.close", "Close")}</Button>
      </DialogActions>
    </Dialog>
  );
};
