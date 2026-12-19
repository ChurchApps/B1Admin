import React from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  Link as MuiLink,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography
} from "@mui/material";
import {
  ArrowDownward as ArrowDownwardIcon,
  ArrowUpward as ArrowUpwardIcon,
  DashboardCustomize as DashboardCustomizeIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  Edit as EditIcon,
  History as HistoryIcon,
  HealthAndSafety as HealthAndSafetyIcon
} from "@mui/icons-material";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiHelper, Loading, Locale } from "@churchapps/apphelper";
import { AppIconButton, CardWithHeader, ConfirmDialog, EmptyState, tableScrollSx } from "../../components/ui";
import { useCustomizations, type CustomizationPackRow } from "../../customizations";
import { CustomizationEditorDialog } from "./customizations/CustomizationEditorDialog";
import { CustomizationHistoryDialog } from "./customizations/CustomizationHistoryDialog";
import { TitlesSettingsCard } from "./TitlesSettingsCard";
import { MembershipStatusesSettingsCard } from "./MembershipStatusesSettingsCard";
import {
  PACKS_QUERY_KEY,
  CUSTOMIZATIONS_DOCS_URL,
  downloadText,
  formatFieldSync,
  invalidateCustomizationQueries,
  prettyJson,
  sortPacks,
  type PublishResponse
} from "./customizations/customizationHelpers";

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Church customization packs (JSON manifests). Settings itself is never customizable by a manifest, so an admin
// can always come back here to fix, disable or roll back a pack — and Safe Mode pauses every pack for this browser.
export const CustomizationsSection: React.FC = () => {
  const queryClient = useQueryClient();
  const { safeMode, setSafeMode, notify } = useCustomizations();
  const packsQ = useQuery<CustomizationPackRow[]>({ queryKey: [...PACKS_QUERY_KEY], retry: false });
  const packs = React.useMemo(() => sortPacks(Array.isArray(packsQ.data) ? packsQ.data : []), [packsQ.data]);

  // undefined = closed; null = adding a new pack.
  const [editing, setEditing] = React.useState<CustomizationPackRow | null | undefined>(undefined);
  const [editorKey, setEditorKey] = React.useState(0);
  const [historyPack, setHistoryPack] = React.useState<CustomizationPackRow | null>(null);
  const [deletePack, setDeletePack] = React.useState<CustomizationPackRow | null>(null);
  const [busyPackId, setBusyPackId] = React.useState<string | null>(null);
  const [error, setError] = React.useState("");

  const openEditor = (pack: CustomizationPackRow | null) => {
    setEditorKey((k) => k + 1);
    setEditing(pack);
  };

  const refresh = () => invalidateCustomizationQueries(queryClient);

  const runPackAction = async (packId: string, action: () => Promise<unknown>, success?: string) => {
    setError("");
    setBusyPackId(packId);
    try {
      await action();
      refresh();
      if (success) notify(success);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusyPackId(null);
    }
  };

  const handleToggle = async (pack: CustomizationPackRow, enabled: boolean) => {
    const key = [...PACKS_QUERY_KEY];
    const previous = queryClient.getQueryData<CustomizationPackRow[]>(key);
    queryClient.setQueryData<CustomizationPackRow[]>(key, (old) => (Array.isArray(old) ? old.map((p) => (p.packId === pack.packId ? { ...p, enabled } : p)) : old));
    setError("");
    setBusyPackId(pack.packId);
    try {
      await ApiHelper.post("/customizations/" + encodeURIComponent(pack.packId) + "/toggle", { enabled }, "MembershipApi");
      refresh();
      notify((enabled ? Locale.label("settings.customizations.enabled", "Enabled {name}") : Locale.label("settings.customizations.disabled", "Disabled {name}")).replace("{name}", pack.name || pack.packId));
    } catch (e) {
      queryClient.setQueryData(key, previous);
      setError(errorMessage(e));
    } finally {
      setBusyPackId(null);
    }
  };

  const handleMove = (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= packs.length) return;
    const ids = packs.map((p) => p.packId);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    return runPackAction(packs[index].packId, () => ApiHelper.post("/customizations/reorder", { packIds: ids }, "MembershipApi"));
  };

  const handleDelete = () => {
    const pack = deletePack;
    setDeletePack(null);
    if (!pack) return;
    return runPackAction(
      pack.packId,
      () => ApiHelper.delete("/customizations/" + encodeURIComponent(pack.packId), "MembershipApi"),
      Locale.label("settings.customizations.deleted", "Deleted {name}").replace("{name}", pack.name || pack.packId)
    );
  };

  const handleDownload = (pack: CustomizationPackRow) => {
    downloadText(pack.packId + ".json", prettyJson(pack.manifestJson) + "\n");
  };

  const handlePublished = (result: PublishResponse) => {
    setEditing(undefined);
    refresh();
    const row = result.customization;
    const name = row?.name || row?.packId || "";
    const message = Locale.label("settings.customizations.published", "Published {name} (v{version}).").replace("{name}", name).replace("{version}", String(row?.version ?? ""));
    const sync = formatFieldSync(result.fieldSync);
    notify(sync ? message + " " + sync : message);
  };

  const handleRolledBack = (row: CustomizationPackRow | null, fromVersion: number) => {
    const pack = historyPack;
    setHistoryPack(null);
    refresh();
    notify(Locale.label("settings.customizations.rolledBack", "Restored {name} to v{from} (saved as v{version}).")
      .replace("{name}", row?.name || pack?.name || pack?.packId || "")
      .replace("{from}", String(fromVersion))
      .replace("{version}", String(row?.version ?? "")));
  };

  const rows = packs.map((pack, index) => {
    const busy = busyPackId !== null;
    const name = pack.name || pack.packId;
    return (
      <TableRow key={pack.packId} data-testid={`pack-row-${pack.packId}`}>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            <DashboardCustomizeIcon sx={{ color: "text.secondary", fontSize: 20 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 500, color: pack.enabled ? "text.primary" : "text.secondary" }}>{name}</Typography>
              <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }}>{pack.packId}</Typography>
            </Box>
          </Stack>
        </TableCell>
        <TableCell>
          <Chip size="small" variant="outlined" label={"v" + pack.version} data-testid={`pack-version-${pack.packId}`} />
        </TableCell>
        <TableCell>
          <Switch
            checked={!!pack.enabled}
            disabled={busy}
            onChange={(e) => handleToggle(pack, e.target.checked)}
            slotProps={{ input: { "aria-label": Locale.label("settings.customizations.enabledLabel", "Enabled") + " " + name, "data-testid": `pack-toggle-${pack.packId}` } as React.InputHTMLAttributes<HTMLInputElement> }}
          />
        </TableCell>
        <TableCell>
          <Stack direction="row" spacing={0}>
            <AppIconButton
              label={Locale.label("settings.customizations.moveUp", "Move up")}
              icon={<ArrowUpwardIcon />}
              disabled={busy || index === 0}
              onClick={() => handleMove(index, -1)}
              data-testid={`pack-move-up-${pack.packId}`}
            />
            <AppIconButton
              label={Locale.label("settings.customizations.moveDown", "Move down")}
              icon={<ArrowDownwardIcon />}
              disabled={busy || index === packs.length - 1}
              onClick={() => handleMove(index, 1)}
              data-testid={`pack-move-down-${pack.packId}`}
            />
          </Stack>
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <AppIconButton label={Locale.label("settings.customizations.editJson", "Edit JSON")} icon={<EditIcon />} disabled={busy} onClick={() => openEditor(pack)} data-testid={`pack-edit-${pack.packId}`} />
            <AppIconButton label={Locale.label("settings.customizations.history", "History / Rollback")} icon={<HistoryIcon />} disabled={busy} onClick={() => setHistoryPack(pack)} data-testid={`pack-history-${pack.packId}`} />
            <AppIconButton label={Locale.label("settings.customizations.download", "Download .json")} icon={<DownloadIcon />} onClick={() => handleDownload(pack)} data-testid={`pack-download-${pack.packId}`} />
            <AppIconButton label={Locale.label("common.delete", "Delete")} icon={<DeleteIcon />} intent="remove" disabled={busy} onClick={() => setDeletePack(pack)} data-testid={`pack-delete-${pack.packId}`} />
          </Stack>
        </TableCell>
      </TableRow>
    );
  });

  const title = Locale.label("settings.customizations.title", "Customizations");

  return (
    <Stack spacing={3} data-testid="customizations-section">
      <CardWithHeader
        title={title}
        icon={<DashboardCustomizeIcon />}
        count={packs.length}
        actions={(
          <Stack direction="row" spacing={1}>
            <Button variant="outlined" startIcon={<DashboardCustomizeIcon />} onClick={() => openEditor(null)} data-testid="add-customization-pack-btn">
              {Locale.label("settings.customizations.addPack", "Add Pack")}
            </Button>
          </Stack>
        )}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {Locale.label("settings.customizations.description", "A pack is one JSON file that defines custom fields on any record (people, groups, funds, donations and more) and exactly where they show up: record screens, edit forms, tables and action buttons. Fields never appear on their own; the JSON places each one. Write a pack by hand, start from a starter pack, or ask an AI assistant to write one using the documentation. Later packs in the list win when two packs change the same thing.")}{" "}
          <MuiLink underline="always" href={CUSTOMIZATIONS_DOCS_URL} target="_blank" rel="noopener noreferrer" data-testid="customizations-docs-link">
            {Locale.label("settings.customizations.docs", "Documentation")}
          </MuiLink>
        </Typography>
        {safeMode && (
          <Alert severity="info" sx={{ mb: 2 }} data-testid="customizations-safe-mode-notice">
            {Locale.label("settings.customizations.safeModeOn", "Safe Mode is on: packs are paused in this browser. Turn it off below to see them again.")}
          </Alert>
        )}
        {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")} data-testid="customizations-error">{error}</Alert>}
        {packsQ.isLoading ? <Loading /> : packsQ.isError ? (
          <Alert severity="error">{Locale.label("settings.customizations.loadFailed", "Couldn't load customization packs.")}</Alert>
        ) : packs.length === 0 ? (
          <EmptyState
            variant="plain"
            icon={<DashboardCustomizeIcon />}
            title={Locale.label("settings.customizations.none", "No customization packs yet")}
            description={Locale.label("settings.customizations.emptyDescription", "Add a pack, start from a starter pack, or follow the documentation to write one (by hand or with an AI assistant).")}
          />
        ) : (
          <Box sx={{ ...tableScrollSx, mx: { xs: -2, md: -3 } }} role="region" aria-label={title} tabIndex={0}>
            <Table>
              <TableHead>
                <TableRow>
                  <TableCell>{Locale.label("settings.customizations.pack", "Pack")}</TableCell>
                  <TableCell>{Locale.label("settings.customizations.version", "Version")}</TableCell>
                  <TableCell>{Locale.label("settings.customizations.enabledLabel", "Enabled")}</TableCell>
                  <TableCell>{Locale.label("settings.customizations.order", "Order")}</TableCell>
                  <TableCell align="right">{Locale.label("common.actions", "Actions")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>{rows}</TableBody>
            </Table>
          </Box>
        )}
      </CardWithHeader>

      {/* Name prefixes / titles moved here with the retired Custom Fields section (/settings/custom-fields lands on this section). */}
      <TitlesSettingsCard />

      <MembershipStatusesSettingsCard />

      <CardWithHeader
        title={Locale.label("settings.customizations.safeMode", "Safe Mode")}
        icon={<HealthAndSafetyIcon />}
        actions={(
          <Switch
            checked={safeMode}
            onChange={(e) => setSafeMode(e.target.checked)}
            slotProps={{ input: { "aria-label": Locale.label("settings.customizations.safeMode", "Safe Mode"), "data-testid": "safe-mode-toggle" } as React.InputHTMLAttributes<HTMLInputElement> }}
          />
        )}>
        <Typography variant="body2" color="text.secondary">
          {Locale.label("settings.customizations.safeModeHelp", "Pause every customization in this browser to troubleshoot a screen. Nothing is deleted, and other staff are not affected. You can also add ?safeMode=1 to any B1Admin address.")}
        </Typography>
      </CardWithHeader>

      {editing !== undefined && (
        <CustomizationEditorDialog key={editorKey} pack={editing} packs={packs} onClose={() => setEditing(undefined)} onPublished={handlePublished} />
      )}
      {historyPack && <CustomizationHistoryDialog key={historyPack.packId} pack={historyPack} onClose={() => setHistoryPack(null)} onRolledBack={handleRolledBack} />}
      <ConfirmDialog
        open={!!deletePack}
        destructive
        title={Locale.label("settings.customizations.deleteTitle", "Delete pack?")}
        message={Locale.label("settings.customizations.deleteMessage", "Delete \"{name}\" and its version history? Fields only this pack defined are archived; their saved values are kept.").replace("{name}", deletePack?.name || deletePack?.packId || "")}
        confirmLabel={Locale.label("common.delete", "Delete")}
        onConfirm={handleDelete}
        onCancel={() => setDeletePack(null)}
        data-testid="delete-customization-dialog"
      />
    </Stack>
  );
};
