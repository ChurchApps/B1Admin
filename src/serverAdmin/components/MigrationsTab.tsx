import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, Box, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography } from "@mui/material";
import { useConfirmDelete } from "../../hooks";
import { StatusBadge, tableScrollSx, numericCellSx, type StatusTone } from "../../components/ui";
import { AdminPanel } from "./AdminPanel";

interface ModuleStatus {
  module: string;
  applied: number;
  pending: string[];
  lastApplied?: { name: string; at: string };
  noHistory?: boolean;
  error?: string;
}

interface MigrationsResponse {
  storage?: string;
  environment: string;
  modules: ModuleStatus[];
}

interface DetectedMigration {
  name: string;
  state: "applied" | "missing" | "partial" | "unknown";
  checks: number;
  failing: string[];
}

interface ModuleDetection {
  module: string;
  migrations: DetectedMigration[];
  suggested: string[];
  blocked?: string;
  error?: string;
}

interface ModuleRun {
  module: string;
  applied: string[];
  failed?: string;
  error?: string;
}

// Deploys do not run database migrations. This tab runs them from inside the Api,
// which is the only place that can reach the production databases.
export const MigrationsTab = () => {
  const { data, isLoading: loading, refetch } = useQuery<MigrationsResponse>({ queryKey: ["/serverHealth/migrations", "MembershipApi"] });
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const [running, setRunning] = React.useState<string | null>(null);
  const [runs, setRuns] = React.useState<ModuleRun[]>([]);
  const [detection, setDetection] = React.useState<ModuleDetection | null>(null);
  const [detecting, setDetecting] = React.useState<string | null>(null);
  const [baselineError, setBaselineError] = React.useState("");
  const [rerun, setRerun] = React.useState<string[]>([]);

  // A module with no history: compare each migration's fingerprint with the live schema
  // (read-only), then record the ones that are provably there so only real gaps stay pending.
  const checkSchema = async (moduleName: string, rerunNames: string[] = []) => {
    setDetecting(moduleName);
    setBaselineError("");
    setRerun(rerunNames);
    try {
      const q = rerunNames.length ? "?rerun=" + encodeURIComponent(rerunNames.join(",")) : "";
      setDetection(await ApiHelper.get("/serverHealth/migrations/" + moduleName + "/detect" + q, "MembershipApi"));
    } catch (e) {
      setDetection({ module: moduleName, migrations: [], suggested: [], error: (e instanceof Error && e.message) || String(e) });
    }
    setDetecting(null);
  };

  const recordBaseline = async () => {
    if (!detection) return;
    const msg = Locale.label("serverAdmin.migrationsTab.baselineConfirm")
      .replace("{count}", String(detection.suggested.length))
      .replace("{module}", detection.module)
      .replace("{environment}", data?.environment || "");
    if (!(await confirm(msg, { title: Locale.label("serverAdmin.migrationsTab.baseline"), confirmLabel: Locale.label("serverAdmin.migrationsTab.baseline") }))) return;
    try {
      const result: { recorded: string[]; error?: string } = await ApiHelper.post("/serverHealth/migrations/" + detection.module + "/baseline", { names: detection.suggested, rerun }, "MembershipApi");
      if (result.error) { setBaselineError(result.error); return; }
      setDetection(null);
      await refetch();
    } catch (e) {
      setBaselineError((e instanceof Error && e.message) || String(e));
    }
  };

  const stateChip = (d: DetectedMigration) => {
    const tone: StatusTone = d.state === "applied" ? "success" : d.state === "missing" ? "warning" : d.state === "partial" ? "danger" : "neutral";
    return <StatusBadge tone={tone}>{Locale.label("serverAdmin.migrationsTab.state_" + d.state)}</StatusBadge>;
  };

  // A module with no migration history is never run from here: its "pending" list is every
  // migration since the initial schema, and the Api refuses it too.
  const pendingModules = (data?.modules || []).filter((m) => m.pending.length > 0 && !m.noHistory && !m.error);
  const untracked = (data?.modules || []).filter((m) => m.noHistory);
  const pendingCount = pendingModules.reduce((n, m) => n + m.pending.length, 0);

  const runAll = async () => {
    const msg = Locale.label("serverAdmin.migrationsTab.confirm")
      .replace("{count}", String(pendingCount))
      .replace("{environment}", data?.environment || "");
    if (!(await confirm(msg, { title: Locale.label("serverAdmin.migrationsTab.run"), confirmLabel: Locale.label("serverAdmin.migrationsTab.run"), destructive: true }))) return;
    const out: ModuleRun[] = [];
    // One request per module keeps each call short; stop at the first failure.
    for (const m of pendingModules) {
      setRunning(m.module);
      try {
        const run: ModuleRun = await ApiHelper.post("/serverHealth/migrations/" + m.module + "/run", {}, "MembershipApi");
        out.push(run);
        if (run.error) break;
      } catch (e) {
        out.push({ module: m.module, applied: [], error: (e instanceof Error && e.message) || String(e) });
        break;
      }
    }
    setRuns(out);
    setRunning(null);
    await refetch();
  };

  const statusCell = (m: ModuleStatus) => {
    if (m.error) return <StatusBadge tone="danger">{Locale.label("serverAdmin.migrationsTab.error")}</StatusBadge>;
    if (m.noHistory) return <StatusBadge>{Locale.label("serverAdmin.migrationsTab.noHistory")}</StatusBadge>;
    if (m.pending.length === 0) return <StatusBadge tone="success">{Locale.label("serverAdmin.migrationsTab.upToDate")}</StatusBadge>;
    return <StatusBadge tone="warning">{Locale.label("serverAdmin.migrationsTab.pendingCount").replace("{count}", String(m.pending.length))}</StatusBadge>;
  };

  if (data?.storage === "sqlite") {
    return (
      <AdminPanel headerText={Locale.label("serverAdmin.migrationsTab.title")}>
        <Alert severity="info" data-testid="sqlite-migrations">{Locale.label("serverAdmin.migrationsTab.sqlite")}</Alert>
      </AdminPanel>
    );
  }

  return (
    <AdminPanel headerText={Locale.label("serverAdmin.migrationsTab.title")} subtitle={data ? <>{Locale.label("serverAdmin.serverHealth.environment")}: <strong>{data.environment || "—"}</strong>. {Locale.label("serverAdmin.migrationsTab.subtitle")}</> : undefined}>
      {ConfirmDialogElement}
      {loading && <Typography>{Locale.label("common.loading")}</Typography>}
      {!loading && !data && <Typography color="error">{Locale.label("serverAdmin.migrationsTab.loadError")}</Typography>}
      {!loading && data && (
        <Stack spacing={2}>
          <Box sx={tableScrollSx} role="region" aria-label={Locale.label("serverAdmin.migrationsTab.title")} tabIndex={0}>
            <Table id="adminMigrationsTable">
              <TableHead>
                <TableRow>
                  <TableCell>{Locale.label("serverAdmin.migrationsTab.module")}</TableCell>
                  <TableCell>{Locale.label("serverAdmin.serverHealth.status")}</TableCell>
                  <TableCell sx={numericCellSx}>{Locale.label("serverAdmin.migrationsTab.applied")}</TableCell>
                  <TableCell>{Locale.label("serverAdmin.migrationsTab.pending")}</TableCell>
                  <TableCell>{Locale.label("serverAdmin.migrationsTab.lastApplied")}</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {data.modules.map((m) => (
                  <TableRow key={m.module} data-testid={"migration-row-" + m.module}>
                    <TableCell>{m.module}</TableCell>
                    <TableCell>
                      {statusCell(m)}
                      {m.noHistory && (
                        <Button size="small" sx={{ ml: 1 }} disabled={!!detecting} onClick={() => checkSchema(m.module)} data-testid={"check-schema-" + m.module}>
                          {detecting === m.module ? Locale.label("common.loading") : Locale.label("serverAdmin.migrationsTab.checkSchema")}
                        </Button>
                      )}
                    </TableCell>
                    <TableCell sx={numericCellSx}>{m.applied}</TableCell>
                    <TableCell sx={{ fontFamily: "monospace", typography: "caption" }}>{m.error || (m.noHistory ? "—" : m.pending.join(", ")) || "—"}</TableCell>
                    <TableCell sx={{ color: "text.secondary" }}>
                      {m.lastApplied ? m.lastApplied.name + " · " + DateHelper.prettyDateTime(new Date(m.lastApplied.at)) : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          {untracked.length > 0 && (
            <Alert severity="warning" data-testid="migrations-no-history">
              {Locale.label("serverAdmin.migrationsTab.noHistoryNote").replace("{modules}", untracked.map((m) => m.module).join(", "))}
            </Alert>
          )}
          <Stack direction="row" spacing={2} alignItems="center">
            <Button variant="contained" color="warning" disabled={pendingCount === 0 || !!running} onClick={runAll} data-testid="run-migrations-button">
              {running ? Locale.label("serverAdmin.migrationsTab.running").replace("{module}", running) : Locale.label("serverAdmin.migrationsTab.run")}
            </Button>
            {pendingCount === 0 && <Typography variant="body2" color="text.secondary">{Locale.label("serverAdmin.migrationsTab.nothingPending")}</Typography>}
          </Stack>
          {runs.map((r) => (
            <Alert key={r.module} severity={r.error ? "error" : "success"} data-testid={"migration-result-" + r.module}>
              <strong>{r.module}</strong>: {r.applied.length ? r.applied.join(", ") : Locale.label("serverAdmin.migrationsTab.noneApplied")}
              {r.error && <> — {r.failed ? r.failed + ": " : ""}{r.error}</>}
            </Alert>
          ))}
        </Stack>
      )}
      <Dialog open={!!detection} onClose={() => setDetection(null)} maxWidth="md" fullWidth data-testid="migrations-detect-dialog">
        {detection && (
          <>
            <DialogTitle>{Locale.label("serverAdmin.migrationsTab.detectTitle").replace("{module}", detection.module)}</DialogTitle>
            <DialogContent>
              <Stack spacing={2}>
                <Typography variant="body2" color="text.secondary">{Locale.label("serverAdmin.migrationsTab.detectSubtitle")}</Typography>
                {detection.error && <Alert severity="error">{detection.error}</Alert>}
                {detection.blocked && <Alert severity="error">{detection.blocked}. {Locale.label("serverAdmin.migrationsTab.partialNote")}</Alert>}
                {baselineError && <Alert severity="error">{baselineError}</Alert>}
                <Table size="small">
                  <TableBody>
                    {detection.migrations.map((d) => (
                      <TableRow key={d.name} data-testid={"detect-row-" + d.name}>
                        <TableCell sx={{ fontFamily: "monospace", typography: "caption" }}>{d.name}</TableCell>
                        <TableCell>{rerun.includes(d.name) ? <StatusBadge tone="warning">{Locale.label("serverAdmin.migrationsTab.willRerun")}</StatusBadge> : stateChip(d)}</TableCell>
                        <TableCell sx={{ color: "text.secondary", typography: "caption" }}>
                          {d.failing.join("; ")}
                          {d.state === "partial" && (
                            <Stack direction="row" alignItems="center" sx={{ color: "text.primary" }}>
                              <Checkbox
                                size="small"
                                checked={rerun.includes(d.name)}
                                disabled={!!detecting}
                                onChange={(e) => checkSchema(detection.module, e.target.checked ? [...rerun, d.name] : rerun.filter((r) => r !== d.name))}
                                inputProps={{ "aria-label": Locale.label("serverAdmin.migrationsTab.rerun") }}
                                data-testid={"rerun-" + d.name}
                              />
                              <Typography variant="caption">{Locale.label("serverAdmin.migrationsTab.rerun")}</Typography>
                            </Stack>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {!detection.error && !detection.blocked && (
                  <Typography variant="body2">
                    {Locale.label("serverAdmin.migrationsTab.detectSummary")
                      .replace("{count}", String(detection.suggested.length))
                      .replace("{pending}", String(detection.migrations.length - detection.suggested.length))}
                  </Typography>
                )}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setDetection(null)}>{Locale.label("common.cancel")}</Button>
              <Button variant="contained" disabled={!!detection.error || !!detection.blocked || detection.suggested.length === 0} onClick={recordBaseline} data-testid="record-baseline-button">
                {Locale.label("serverAdmin.migrationsTab.baseline")}
              </Button>
            </DialogActions>
          </>
        )}
      </Dialog>
    </AdminPanel>
  );
};
