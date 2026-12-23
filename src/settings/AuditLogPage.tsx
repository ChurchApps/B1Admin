import React, { useState, useCallback, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { UserHelper, Permissions, ApiHelper, Loading, Locale, DateHelper } from "@churchapps/apphelper";
import {
  Box, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TablePagination, Select, MenuItem, FormControl, InputLabel, Button, Stack, Typography,
  IconButton, Collapse, CircularProgress
} from "@mui/material";
import { Search as SearchIcon, KeyboardArrowDown as ExpandIcon, KeyboardArrowUp as CollapseIcon } from "@mui/icons-material";
import { ErrorState, ExportButton, PageContainer, Surface, StatusBadge, tableScrollSx, type StatusTone } from "../components/ui";
import { SettingsHeader } from "./components/SettingsHeader";
import { AppDatePicker } from "../components";

interface AuditLog {
  id: string;
  churchId: string;
  userId: string;
  category: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  ipAddress: string;
  module: string;
  batchId: string;
  created: string;
}

interface AuditLogResponse {
  logs: AuditLog[];
  count: number;
  limit: number;
  offset: number;
}

const getCategories = () => [
  { value: "", label: Locale.label("settings.auditLogPage.allCategories") },
  { value: "login", label: Locale.label("settings.auditLogPage.categoryLogin") },
  { value: "person", label: Locale.label("settings.auditLogPage.categoryPerson") },
  { value: "permission", label: Locale.label("settings.auditLogPage.categoryPermission") },
  { value: "donation", label: Locale.label("settings.auditLogPage.categoryDonation") },
  { value: "group", label: Locale.label("settings.auditLogPage.categoryGroup") },
  { value: "form", label: Locale.label("settings.auditLogPage.categoryForm") },
  { value: "settings", label: Locale.label("settings.auditLogPage.categorySettings") },
  { value: "security", label: Locale.label("settings.auditLogPage.categorySecurity", "Security") }
];

const getModules = () => [
  { value: "", label: Locale.label("settings.auditLogPage.allModules") },
  { value: "membership", label: Locale.label("settings.auditLogPage.moduleMembership") },
  { value: "giving", label: Locale.label("settings.auditLogPage.moduleGiving") },
  { value: "attendance", label: Locale.label("settings.auditLogPage.moduleAttendance") },
  { value: "messaging", label: Locale.label("settings.auditLogPage.moduleMessaging") },
  { value: "content", label: Locale.label("settings.auditLogPage.moduleContent") },
  { value: "doing", label: Locale.label("settings.auditLogPage.moduleDoing") },
  { value: "lessons", label: Locale.label("settings.auditLogPage.moduleLessons") }
];

const optionLabel = (options: { value: string; label: string }[], value: string) => options.find((o) => o.value === value)?.label || value;

const formatDate = (dateStr: string) => {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  return d.toLocaleString(DateHelper.locale);
};

// Security rows carry terse action codes; give the common ones a readable name.
const actionLabels: Record<string, () => string> = {
  mfa_enabled: () => Locale.label("settings.auditLogPage.actionMfaEnabled", "Two-factor sign-in turned on"),
  mfa_disabled: () => Locale.label("settings.auditLogPage.actionMfaDisabled", "Two-factor sign-in turned off"),
  mfa_reset: () => Locale.label("settings.auditLogPage.actionMfaReset", "Two-factor sign-in reset"),
  password_changed: () => Locale.label("settings.auditLogPage.actionPasswordChanged", "Password changed"),
  email_changed: () => Locale.label("settings.auditLogPage.actionEmailChanged", "Email changed"),
  impersonate: () => Locale.label("settings.auditLogPage.actionImpersonate", "Logged in as another user")
};

const formatAction = (action: string) => actionLabels[action]?.() || (action || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

const categoryTone = (category: string): StatusTone => {
  switch (category) {
    case "login": return "info";
    case "permission": return "danger";
    case "security": return "danger";
    case "donation": return "success";
    case "person": return "info";
    case "form": return "warning";
    default: return "neutral";
  }
};

type AuditValues = Record<string, unknown>;

/** The JSON stored in an audit log's `details`. */
interface AuditDetails {
  truncated?: boolean;
  before?: AuditValues | null;
  after?: AuditValues | null;
}

const parseDetails = (details: string): AuditDetails | null => {
  if (!details) return null;
  try { return JSON.parse(details); } catch { return null; }
};

const displayValue = (v: unknown): string => {
  if (v === null || v === undefined) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

// Note rows link back to where the note lives (mirrors sourceLink in people/NotesPage.tsx). Event notes have no page.
const noteRecordLink = (log: AuditLog) => {
  if (log.entityType !== "note" || !log.entityId) return null;
  if (log.category === "person") return "/people/" + log.entityId + "?view=notes";
  if (log.category === "group") return "/groups/" + log.entityId + "?view=notes";
  return null;
};

const isDelete = (action: string) => (action || "").toLowerCase().includes("delet");

const AuditLogDetails: React.FC<{ log: AuditLog }> = ({ log }) => {
  const [loading, setLoading] = useState(true);
  const [oldValues, setOldValues] = useState<AuditValues | null>(null);
  const [newValues, setNewValues] = useState<AuditValues | null>(null);
  const [before, setBefore] = useState<AuditValues | null>(null);
  const [truncated, setTruncated] = useState(false);

  React.useEffect(() => {
    let active = true;
    const resolve = async () => {
      setLoading(true);
      const parsed = parseDetails(log.details);
      if (parsed?.truncated) setTruncated(true);

      if (isDelete(log.action)) {
        if (active) { setBefore(parsed?.before ?? null); setLoading(false); }
        return;
      }

      const after = parsed?.after ?? null;
      if (active) setNewValues(after);

      // Rows that carry their own before-image (e.g. note edits) need no reconstruction.
      if (parsed?.before && typeof parsed.before === "object") {
        if (active) { setOldValues(parsed.before); setLoading(false); }
        return;
      }

      // Reconstruct old values from this entity's previous audit entry.
      if (log.entityType && log.entityId) {
        try {
          const params = new URLSearchParams();
          params.set("entityType", log.entityType);
          params.set("entityId", log.entityId);
          params.set("limit", "10");
          const data: AuditLogResponse = await ApiHelper.get(`/auditlogs?${params.toString()}`, "MembershipApi");
          const thisCreated = new Date(log.created).getTime();
          const prev = (data.logs || []).find((l) => l.id !== log.id && new Date(l.created).getTime() < thisCreated);
          const prevAfter = prev ? parseDetails(prev.details)?.after ?? null : null;
          if (active) setOldValues(prevAfter);
        } catch (e) {
          console.error("Failed to load previous audit entry:", e);
        }
      }
      if (active) setLoading(false);
    };
    resolve();
    return () => { active = false; };
  }, [log]);

  if (loading) return <Box sx={{ py: 2, px: 3 }}><CircularProgress size={20} /></Box>;

  if (isDelete(log.action)) {
    if (!before) return <Typography variant="body2" color="text.secondary" sx={{ py: 2, px: 3 }}>{Locale.label("settings.auditLogPage.noDetails")}</Typography>;
    const keys = Object.keys(before);
    return (
      <Box sx={{ py: 2, px: 3 }}>
        <Typography variant="subtitle2" gutterBottom>{Locale.label("settings.auditLogPage.deletedRecord")}</Typography>
        {truncated && <Typography variant="caption" color="warning.main" display="block" sx={{ mb: 1 }}>{Locale.label("settings.auditLogPage.truncated")}</Typography>}
        <Table size="small">
          <TableBody>
            {keys.map((k) => (
              <TableRow key={k}>
                <TableCell sx={{ fontWeight: 500, width: "30%" }}>{k}</TableCell>
                <TableCell><Typography variant="body2" sx={{ wordBreak: "break-word" }}>{displayValue(before[k])}</Typography></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    );
  }

  if (!newValues) return <Typography variant="body2" color="text.secondary" sx={{ py: 2, px: 3 }}>{Locale.label("settings.auditLogPage.noDetails")}</Typography>;

  const keys = Array.from(new Set([...Object.keys(oldValues || {}), ...Object.keys(newValues || {})]));
  return (
    <Box sx={{ py: 2, px: 3 }}>
      <Typography variant="subtitle2" gutterBottom>{Locale.label("settings.auditLogPage.changes")}</Typography>
      {truncated && <Typography variant="caption" color="warning.main" display="block" sx={{ mb: 1 }}>{Locale.label("settings.auditLogPage.truncated")}</Typography>}
      {!oldValues && <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>{Locale.label("settings.auditLogPage.noPrevious")}</Typography>}
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell sx={{ fontWeight: 500 }}>{Locale.label("settings.auditLogPage.field")}</TableCell>
            <TableCell sx={{ fontWeight: 500 }}>{Locale.label("settings.auditLogPage.oldValue")}</TableCell>
            <TableCell sx={{ fontWeight: 500 }}>{Locale.label("settings.auditLogPage.newValue")}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {keys.map((k) => {
            const oldV = displayValue(oldValues?.[k]);
            const newV = displayValue(newValues?.[k]);
            const changed = oldV !== newV;
            return (
              <TableRow key={k} sx={changed ? { backgroundColor: "action.hover" } : undefined}>
                <TableCell sx={{ fontWeight: 500, width: "25%" }}>{k}</TableCell>
                <TableCell><Typography variant="body2" color={changed ? "error.main" : "text.secondary"} sx={{ wordBreak: "break-word" }}>{oldV}</Typography></TableCell>
                <TableCell><Typography variant="body2" color={changed ? "success.main" : "text.secondary"} sx={{ wordBreak: "break-word" }}>{newV}</Typography></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Box>
  );
};

export const AuditLogPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(50);
  const [searchParams, setSearchParams] = useSearchParams();
  const initial = useMemo(() => ({
    category: searchParams.get("category") || "",
    module: searchParams.get("module") || "",
    startDate: searchParams.get("startDate") || "",
    endDate: searchParams.get("endDate") || "",
    entityType: searchParams.get("entityType") || "",
    entityId: searchParams.get("entityId") || ""
  }), []);
  const [category, setCategory] = useState(initial.category);
  const [module, setModule] = useState(initial.module);
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const appliedFilters = React.useRef(initial);
  const [recordFilter, setRecordFilter] = useState(initial.entityType === "note" && !!initial.entityId);

  const fetchLogs = useCallback(async (pageNum: number, limit: number) => {
    setLoading(true);
    setLoadFailed(false);
    setExpandedId(null);
    try {
      const { category, module, startDate, endDate, entityType, entityId } = appliedFilters.current;
      const params = new URLSearchParams();
      if (entityType) params.set("entityType", entityType);
      if (entityId) params.set("entityId", entityId);
      if (category) params.set("category", category);
      if (module) params.set("module", module);
      if (startDate) params.set("startDate", startDate);
      if (endDate) params.set("endDate", endDate);
      params.set("limit", limit.toString());
      params.set("offset", (pageNum * limit).toString());

      const data: AuditLogResponse = await ApiHelper.get(`/auditlogs?${params.toString()}`, "MembershipApi");
      setLogs(data.logs || []);
      setTotalCount(data.count || 0);
    } catch (e) {
      console.error("Failed to load audit logs:", e);
      setLoadFailed(true);
      setLogs([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  }, []);

  const handleSearch = useCallback(() => {
    appliedFilters.current = { ...appliedFilters.current, category, module, startDate, endDate };
    setPage(0);
    fetchLogs(0, rowsPerPage);
  }, [fetchLogs, rowsPerPage, category, module, startDate, endDate]);

  const clearRecordFilter = useCallback(() => {
    appliedFilters.current = { ...appliedFilters.current, entityType: "", entityId: "" };
    const next = new URLSearchParams(searchParams);
    next.delete("entityType");
    next.delete("entityId");
    setSearchParams(next, { replace: true });
    setRecordFilter(false);
    setPage(0);
    fetchLogs(0, rowsPerPage);
  }, [fetchLogs, rowsPerPage, searchParams, setSearchParams]);

  const handlePageChange = useCallback((_: unknown, newPage: number) => {
    setPage(newPage);
    fetchLogs(newPage, rowsPerPage);
  }, [fetchLogs, rowsPerPage]);

  const handleRowsPerPageChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const newLimit = parseInt(e.target.value, 10);
    setRowsPerPage(newLimit);
    setPage(0);
    fetchLogs(0, newLimit);
  }, [fetchLogs]);

  React.useEffect(() => { fetchLogs(0, rowsPerPage); }, []);

  const exportData = useMemo(() =>
    logs.map((l) => ({
      Date: formatDate(l.created),
      Module: l.module || "",
      Category: l.category,
      Action: formatAction(l.action),
      "Entity Type": l.entityType || "",
      "Entity ID": l.entityId || "",
      "User ID": l.userId || "",
      "IP Address": l.ipAddress || "",
      Details: l.details || ""
    }))
  , [logs]);

  if (!UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) return <></>;

  return (
    <>
      <SettingsHeader title={Locale.label("settings.auditLogPage.title")} subtitle={Locale.label("settings.auditLogPage.subtitle")}>
        {logs.length > 0 && <ExportButton data={exportData} filename="audit-log.csv" text={Locale.label("settings.auditLogPage.exportCsv")} />}
      </SettingsHeader>

      <PageContainer py={3}>
        <Surface disablePadding>
          <Stack direction={{ xs: "column", md: "row" }} spacing={2} alignItems={{ xs: "stretch", md: "center" }} useFlexGap flexWrap="wrap" sx={{ p: { xs: 2, md: 3 }, borderBottom: 1, borderColor: "divider" }}>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>{Locale.label("settings.auditLogPage.module")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("settings.auditLogPage.module") }} displayEmpty value={module} label={Locale.label("settings.auditLogPage.module")} onChange={(e) => setModule(e.target.value)}>
                {getModules().map((m) => <MenuItem key={m.value} value={m.value}>{m.label}</MenuItem>)}
              </Select>
            </FormControl>
            <FormControl size="small" sx={{ minWidth: 160 }}>
              <InputLabel>{Locale.label("settings.auditLogPage.category")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("settings.auditLogPage.category") }} displayEmpty value={category} label={Locale.label("settings.auditLogPage.category")} onChange={(e) => setCategory(e.target.value)}>
                {getCategories().map((c) => <MenuItem key={c.value} value={c.value}>{c.label}</MenuItem>)}
              </Select>
            </FormControl>
            <AppDatePicker size="small" label={Locale.label("settings.auditLogPage.startDate")} value={startDate} onChange={(e) => setStartDate(e.target.value)} InputLabelProps={{ shrink: true }} />
            <AppDatePicker size="small" label={Locale.label("settings.auditLogPage.endDate")} value={endDate} onChange={(e) => setEndDate(e.target.value)} InputLabelProps={{ shrink: true }} />
            <Button variant="contained" startIcon={<SearchIcon />} onClick={handleSearch}>{Locale.label("settings.auditLogPage.search")}</Button>
          </Stack>
          {recordFilter && (
            <Stack direction="row" spacing={1} alignItems="center" sx={{ px: { xs: 2, md: 3 }, py: 1, borderBottom: 1, borderColor: "divider", bgcolor: "action.hover" }} data-testid="audit-record-filter">
              <Typography variant="body2" color="text.secondary">{Locale.label("settings.auditLogPage.filteredToRecord", "Showing note history for one record.")}</Typography>
              <Button size="small" onClick={clearRecordFilter}>{Locale.label("settings.auditLogPage.clearRecordFilter", "Show all")}</Button>
            </Stack>
          )}
          {loadFailed ? <ErrorState bordered={false} onRetry={() => fetchLogs(page, rowsPerPage)} /> : loading ? <Loading /> : (
            <>
              <TableContainer sx={tableScrollSx} role="region" aria-label={Locale.label("settings.auditLogPage.title")} tabIndex={0}>
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell sx={{ width: 40 }}><span className="sr-only">{Locale.label("common.expand")}</span></TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.date")}</TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.module")}</TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.category")}</TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.action")}</TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.entity")}</TableCell>
                      <TableCell>{Locale.label("settings.auditLogPage.ipAddress")}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {logs.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} sx={{ borderBottom: 0 }}>
                          <Typography variant="body1" color="text.secondary" sx={{ py: 1 }}>{Locale.label("settings.auditLogPage.noEntries")}</Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      logs.map((log) => (
                        <React.Fragment key={log.id}>
                          <TableRow hover>
                            <TableCell>
                              <IconButton size="small" onClick={() => setExpandedId(expandedId === log.id ? null : log.id)} aria-label={Locale.label("settings.auditLogPage.details")}>
                                {expandedId === log.id ? <CollapseIcon /> : <ExpandIcon />}
                              </IconButton>
                            </TableCell>
                            <TableCell sx={{ whiteSpace: "nowrap" }}>{formatDate(log.created)}</TableCell>
                            <TableCell>{log.module && <Typography variant="body2">{optionLabel(getModules(), log.module)}</Typography>}</TableCell>
                            <TableCell><StatusBadge tone={categoryTone(log.category)}>{optionLabel(getCategories(), log.category)}</StatusBadge></TableCell>
                            <TableCell>{formatAction(log.action)}</TableCell>
                            <TableCell>
                              {log.entityType && <Typography variant="caption" color="text.secondary">{log.entityType}</Typography>}
                              {log.entityId && (noteRecordLink(log)
                                ? <Typography variant="body2"><Link to={noteRecordLink(log)!} title={Locale.label("settings.auditLogPage.openRecord", "Open record")} data-testid="audit-entity-link">{log.entityId}</Link></Typography>
                                : <Typography variant="body2">{log.entityId}</Typography>)}
                            </TableCell>
                            <TableCell><Typography variant="caption" sx={{ fontFamily: "monospace" }}>{log.ipAddress}</Typography></TableCell>
                          </TableRow>
                          {expandedId === log.id && (
                            <TableRow sx={{ height: "auto" }}>
                              <TableCell colSpan={7} sx={{ py: 0 }}>
                                <Collapse in appear timeout="auto">
                                  <AuditLogDetails log={log} />
                                </Collapse>
                              </TableCell>
                            </TableRow>
                          )}
                        </React.Fragment>
                      ))
                    )}
                  </TableBody>
                </Table>
              </TableContainer>
              <TablePagination
                component="div"
                count={totalCount}
                page={page}
                onPageChange={handlePageChange}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={handleRowsPerPageChange}
                rowsPerPageOptions={[25, 50, 100]}
              />
            </>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};
