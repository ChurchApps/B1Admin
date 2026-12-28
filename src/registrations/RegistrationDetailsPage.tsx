import { useChurchCurrency } from "../hooks/useChurchCurrency";
import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Typography,
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  Box,
  Stack,
  Chip,
  Button,
  LinearProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Alert,
  TextField,
  MenuItem
} from "@mui/material";
import {
  Cancel as CancelIcon,
  Delete as DeleteIcon,
  Download as DownloadIcon,
  PersonAdd as PersonAddIcon,
  Description as DescriptionIcon,
  ReceiptLong as ReceiptIcon,
  ArrowUpward as PromoteIcon,
  Restore as RestoreIcon,
  Share as ShareIcon,
  MailOutline as MailIcon
} from "@mui/icons-material";
import { ApiHelper, Loading, Locale, UserHelper, PersonHelper, CurrencyHelper, DateHelper } from "@churchapps/apphelper";
import { type PersonInterface } from "@churchapps/helpers";
import { PersonAdd, FormSubmission } from "../components";
import { PermissionDenied } from "../components/PermissionDenied";
import { useConfirmDelete } from "../hooks";
import { canEditContent, canEditRegistrations, canOpenRegistrations, REGISTRATIONS_VIEW } from "../helpers/calendarAccess";
import { RegistrationSettingsEdit } from "./components/RegistrationSettingsEdit";
import { RegistrationDetailDialog } from "./components/RegistrationDetailDialog";
import { AppIconButton } from "../components/ui/AppIconButton";
import { BackVerb, CardWithHeader, ErrorState, FilterChip, PageContainer, Pill, RecordLayout, SearchField, StatusBadge, TextAction, numericCellSx, tableScrollSx, useRecordView, RecordActions } from "../components/ui";
import { mapLimit } from "../helpers/batching";
import { plainCsvText } from "../helpers/plainCsvText";
import { loadPeopleByIds } from "../helpers/loadPeopleByIds";
import { formatDateSafe } from "../helpers/DateFormatHelper";
import { EventReminderEdit } from "../calendars/components/EventReminderEdit";
import { ShareLinkDialog } from "../components/ShareLinkDialog";
import { getPublicEventUrl } from "../helpers/EventLinkHelper";
import { CustomCell, CustomSlot, TableColumnsButton, useCustomizations, useTableCustomization, type SlotContext } from "../customizations";
import { type CommerceEventInterface, type CommerceRegistrationInterface, type RegistrationTypeInterface, type RegistrationSelectionInterface, type LoadedSelectionChoice } from "./registrationCommerce";

const isActive = (status?: string) => status === "pending" || status === "confirmed";
const STATUSES = ["confirmed", "pending", "waitlisted", "cancelled"] as const;
const statusLabelKey: Record<string, string> = {
  confirmed: "registrations.registrationDetailsPage.statusConfirmed",
  pending: "registrations.registrationDetailsPage.statusPending",
  waitlisted: "registrations.registrationDetailsPage.statusWaitlisted",
  cancelled: "registrations.registrationDetailsPage.statusCancelled"
};
const statusText = (status: string) => { const key = statusLabelKey[status as keyof typeof statusLabelKey]; return key ? Locale.label(key) : status; };
const balanceOf = (reg: CommerceRegistrationInterface) => Math.max(0, (Number(reg.totalAmount) || 0) - (Number(reg.amountPaid) || 0));

const parseActionError = (raw: string, fallbackKey: string) => {
  try {
    const parsed = JSON.parse(raw);
    switch (parsed?.code) {
      case "registration-has-payments": return Locale.label("registrations.registrationDetailsPage.deleteHasPayments");
      case "event-full": return Locale.label("registrations.registrationDetailsPage.eventFull");
      case "type-full": return Locale.label("registrations.registrationDetailsPage.restoreTypeFull");
      case "coupon-max-uses": return Locale.label("registrations.registrationDetailsPage.restoreCouponUsed");
      case "already-registered": return Locale.label("registrations.registrationDetailsPage.restoreAlreadyRegistered");
      default: return parsed?.error || Locale.label(fallbackKey);
    }
  } catch {
    return Locale.label(fallbackKey);
  }
};

const parseErrorMessage = (raw: string) => {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.status === "full") return Locale.label("registrations.registrationDetailsPage.eventFull");
    return parsed?.error || raw;
  } catch {
    return raw;
  }
};

const leadsEventGroup = (groupId?: string) => !!groupId && !!UserHelper.currentUserChurch?.groups?.some((g) => g.id === groupId && g.leader);

export const RegistrationDetailsPage = () => {
  const params = useParams();
  const eventId = params.eventId;
  const [event, setEvent] = useState<CommerceEventInterface | null>(null);
  const [registrations, setRegistrations] = useState<CommerceRegistrationInterface[]>([]);
  const [types, setTypes] = useState<RegistrationTypeInterface[]>([]);
  const [selections, setSelections] = useState<RegistrationSelectionInterface[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [canViewRoster, setCanViewRoster] = useState(true);
  const [search, setSearch] = useState("");
  const [showAddAttendee, setShowAddAttendee] = useState(false);
  const [addAttendeeTypeId, setAddAttendeeTypeId] = useState("");
  const [addError, setAddError] = useState("");
  const [unansweredOnly, setUnansweredOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [balanceDueOnly, setBalanceDueOnly] = useState(false);
  const [actionError, setActionError] = useState("");
  const [viewSubmissionId, setViewSubmissionId] = useState("");
  const [viewDetailId, setViewDetailId] = useState("");
  const [sharing, setSharing] = useState(false);
  const [reminderResult, setReminderResult] = useState<{ severity: "success" | "error"; message: string } | null>(null);
  const [sendingReminders, setSendingReminders] = useState(false);
  const { currency } = useChurchCurrency();
  const [registrantNames, setRegistrantNames] = useState<Map<string, PersonInterface>>(new Map());
  const { view: requestedView, setView } = useRecordView("view", { replace: ["settings"] });
  // Settings save the event (Content Edit); the roster and its actions are guarded by the Registrations permissions.
  const canEditSettings = canEditContent();
  const canEdit = canEditRegistrations();
  const view = requestedView === "settings" && canEditSettings ? "settings" : "";

  const loadData = async (refreshEvent = true) => {
    if (!eventId) return;
    setLoading(true);
    setLoadFailed(false);
    let regsData: CommerceRegistrationInterface[];
    try {
      const eventData: CommerceEventInterface = await ApiHelper.get("/events/" + eventId, "ContentApi");
      const [regs, typesData, selData] = await Promise.all([
        // Leaders of the event's group may read it without Registrations View.
        UserHelper.checkAccess(REGISTRATIONS_VIEW) || leadsEventGroup(eventData.groupId) ? ApiHelper.get("/registrations/event/" + eventId, "ContentApi") : null,
        ApiHelper.get(`/registrations/types/event/${eventId}?churchId=${eventData.churchId}`, "ContentApi"),
        ApiHelper.get(`/registrations/selections/event/${eventId}?churchId=${eventData.churchId}`, "ContentApi")
      ]);
      setCanViewRoster(!!regs);
      regsData = regs || [];
      if (refreshEvent) setEvent(eventData);
      setRegistrations(regsData);
      setTypes(typesData || []);
      setSelections(selData || []);
    } catch {
      setLoadFailed(true);
      return;
    } finally {
      setLoading(false);
    }
    const personIds = regsData.map((r) => r.personId);
    const people: PersonInterface[] = await loadPeopleByIds(personIds, (path) => ApiHelper.get(path, "MembershipApi")).catch(() => []);
    setRegistrantNames(new Map((people || []).map((p) => [p.id as string, p])));
  };

  // Older member-site sign-ups saved the registrant without a member row. Guest members carry no personId, so match them by name.
  const isRegistrantMissing = (reg: CommerceRegistrationInterface) => {
    const members = reg.members || [];
    if (!reg.personId || members.some((m) => m.personId === reg.personId)) return false;
    const person = registrantNames.get(reg.personId);
    if (!person) return members.length === 0;
    const same = (a?: string, b?: string) => (a || "").trim().toLowerCase() === (b || "").trim().toLowerCase();
    return !members.some((m) => !m.personId && same(m.firstName, person.name?.first) && same(m.lastName, person.name?.last));
  };

  const getMissingRegistrantName = (reg: CommerceRegistrationInterface) => (isRegistrantMissing(reg) && registrantNames.get(reg.personId as string)?.name?.display) || "";

  const getAttendeeNames = (reg: CommerceRegistrationInterface) => {
    const names = (reg.members || []).map((m) => `${m.firstName} ${m.lastName}`);
    const registrantName = getMissingRegistrantName(reg);
    if (registrantName) names.unshift(registrantName);
    return names;
  };

  const getPeopleCount = (reg: CommerceRegistrationInterface) => (reg.members?.length || 0) + (isRegistrantMissing(reg) ? 1 : 0);

  useEffect(() => { loadData(); }, [eventId]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const runAction = async (action: () => Promise<unknown>, fallbackKey: string) => {
    setActionError("");
    try {
      await action();
    } catch (err) {
      setActionError(parseActionError((err as { message?: string } | null | undefined)?.message || "", fallbackKey));
    }
    loadData(false);
  };

  const handleRestore = (regId: string) => runAction(() => ApiHelper.post("/registrations/" + regId + "/restore", {}, "ContentApi"), "registrations.registrationDetailsPage.restoreError");

  const handleCancel = async (regId: string) => {
    if (!(await confirm(Locale.label("registrations.registrationDetailsPage.cancelConfirm"), { destructive: false, confirmLabel: Locale.label("common.confirm", "Confirm") }))) return;
    await runAction(() => ApiHelper.post("/registrations/" + regId + "/cancel", {}, "ContentApi"), "registrations.registrationDetailsPage.cancelError");
  };

  const handleDelete = async (regId: string) => {
    if (!(await confirm(Locale.label("registrations.registrationDetailsPage.deleteConfirm")))) return;
    await runAction(() => ApiHelper.delete("/registrations/" + regId, "ContentApi"), "registrations.registrationDetailsPage.deleteError");
  };

  const handleAddAttendee = async (person: PersonInterface) => {
    if (!event) return;
    setAddError("");
    try {
      const body: Record<string, unknown> = {
        churchId: event.churchId,
        eventId: event.id,
        personId: person.id,
        members: [{ personId: person.id, firstName: person.name?.first || "", lastName: person.name?.last || "", registrationTypeId: addAttendeeTypeId || undefined }]
      };
      await ApiHelper.post("/registrations/register", body, "ContentApi");
      setShowAddAttendee(false);
      loadData(false);
    } catch (err) {
      setAddError(parseErrorMessage((err as { message?: string } | null | undefined)?.message || "") || Locale.label("registrations.registrationDetailsPage.addAttendeeError"));
    }
  };

  const handlePromote = async (regId: string) => {
    if (!(await confirm(Locale.label("registrations.commerce.promoteConfirm"), { destructive: false, confirmLabel: Locale.label("registrations.commerce.promote") }))) return;
    await runAction(() => ApiHelper.post("/registrations/" + regId + "/promote", {}, "ContentApi"), "registrations.registrationDetailsPage.promoteError");
  };

  // Matches the API: active (pending or confirmed) registrations with a balance; cancelled and waitlisted are skipped.
  const owingCount = registrations.filter((r) => isActive(r.status) && r.personId && balanceOf(r) > 0).length;

  const handleSendBalanceReminders = async () => {
    if (!(await confirm(Locale.label("registrations.registrationDetailsPage.balanceReminderConfirm", "Email a balance reminder to {count} registrants who owe money?").replace("{count}", String(owingCount)), { destructive: false, confirmLabel: Locale.label("registrations.registrationDetailsPage.sendBalanceReminder", "Send Balance Reminder") }))) return;
    setSendingReminders(true);
    setReminderResult(null);
    try {
      const result: { sent?: number } = await ApiHelper.post("/registrations/event/" + eventId + "/balance-reminders", {}, "ContentApi");
      setReminderResult({ severity: "success", message: Locale.label("registrations.registrationDetailsPage.balanceRemindersSent", "Balance reminder emailed to {count} registrants.").replace("{count}", String(result?.sent ?? 0)) });
    } catch {
      setReminderResult({ severity: "error", message: Locale.label("registrations.registrationDetailsPage.balanceRemindersError", "Balance reminders could not be sent. Please try again.") });
    } finally {
      setSendingReminders(false);
    }
  };

  const money = (n: number | null | undefined) => CurrencyHelper.formatCurrencyWithLocale(Number(n) || 0, currency);

  const typeMap = new Map<string, RegistrationTypeInterface>(types.map((t) => [t.id as string, t]));
  const selMap = new Map<string, RegistrationSelectionInterface>(selections.map((s) => [s.id as string, s]));

  const getTypeNames = (reg: CommerceRegistrationInterface) => {
    const names = new Set<string>();
    reg.members?.forEach((m) => { if (m.registrationTypeId && typeMap.get(m.registrationTypeId)) names.add(typeMap.get(m.registrationTypeId)!.name || ""); });
    return Array.from(names).filter(Boolean).join(", ");
  };

  const getTypeCounts = () => {
    const counts = new Map<string, number>();
    registrations.filter((r) => isActive(r.status)).forEach((r) => r.members?.forEach((m) => {
      if (m.registrationTypeId) counts.set(m.registrationTypeId, (counts.get(m.registrationTypeId) || 0) + 1);
    }));
    return counts;
  };

  const query = search.trim().toLowerCase();
  const matchesSearch = (r: CommerceRegistrationInterface) => [...getAttendeeNames(r), registrantNames.get(r.personId || "")?.name?.display || ""].some((n) => n.toLowerCase().includes(query));

  const visibleRegistrations = registrations.filter((r) => {
    if (query && !matchesSearch(r)) return false;
    if (event?.formId && unansweredOnly && r.formSubmissionId) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (typeFilter && !(r.members || []).some((m) => m.registrationTypeId === typeFilter)) return false;
    if (balanceDueOnly && balanceOf(r) <= 0) return false;
    return true;
  });
  const filtersActive = !!query || (!!event?.formId && unansweredOnly) || !!statusFilter || !!typeFilter || balanceDueOnly;

  const waitlistOrder = registrations.filter((r) => r.status === "waitlisted").sort((a, b) => new Date(a.registeredDate || 0).getTime() - new Date(b.registeredDate || 0).getTime());
  const waitlistCount = waitlistOrder.length;
  const waitlistPos = new Map<string, number>(waitlistOrder.map((r, i) => [r.id as string, i + 1]));

  const handleExportCSV = async () => {
    const detailMap = new Map<string, Omit<CommerceRegistrationInterface, "selectionChoices"> & { selectionChoices?: LoadedSelectionChoice[] }>();
    const answerMap = new Map<string, Record<string, string>>();
    const questionTitles: string[] = [];
    const seenQ = new Set<string>();
    const exportRows = visibleRegistrations;
    const personIds = exportRows.map((r) => r.personId).filter((id) => id && !registrantNames.has(id));
    const people: PersonInterface[] = await loadPeopleByIds(personIds, (path) => ApiHelper.get(path, "MembershipApi")).catch(() => []);
    const nameMap = new Map<string, string>(people.map((p) => [p.id as string, p.name?.display || ""]));
    const submissions = await mapLimit(exportRows, 4, async (reg) => {
      const detail = await ApiHelper.get(`/registrations/${reg.id}`, "ContentApi").catch(() => null);
      if (detail) detailMap.set(reg.id as string, detail);
      if (reg.formSubmissionId) {
        const sub: { questions?: { id: string; title: string }[]; answers?: { questionId: string; value: string }[] } | null = await ApiHelper.get(`/formsubmissions/${reg.formSubmissionId}/?include=questions,answers`, "MembershipApi").catch(() => null);
        return sub;
      }
      return null;
    });
    // Collect columns in roster order, independent of request completion order.
    submissions.forEach((sub, i) => {
      if (!sub) return;
      const qById = new Map<string, string>((sub.questions || []).map((q) => [q.id, q.title]));
      (sub.questions || []).forEach((q) => { if (!seenQ.has(q.title)) { seenQ.add(q.title); questionTitles.push(q.title); } });
      const map: Record<string, string> = Object.create(null);
      (sub.answers || []).forEach((a) => { const t = qById.get(a.questionId); if (t) map[t] = a.value; });
      answerMap.set(exportRows[i].id as string, map);
    });

    const header = [
      Locale.label("registrations.registrationDetailsPage.csvName"),
      Locale.label("registrations.registrationDetailsPage.csvMembers"),
      Locale.label("registrations.commerce.attendeeTypes"),
      Locale.label("registrations.commerce.selections"),
      Locale.label("registrations.commerce.paid"),
      Locale.label("registrations.commerce.total"),
      Locale.label("registrations.commerce.balance"),
      Locale.label("registrations.registrationDetailsPage.csvStatus"),
      Locale.label("registrations.registrationDetailsPage.csvDate"),
      ...questionTitles
    ];
    const rows = [header];
    exportRows.forEach((reg) => {
      const members = getAttendeeNames(reg).join("; ");
      const detail = detailMap.get(reg.id as string);
      const selText = (detail?.selectionChoices || []).map((c) => {
        const sel = selMap.get(c.selectionId);
        return `${sel?.name || c.selectionId}${(c.quantity || 1) > 1 ? ` x${c.quantity}` : ""}`;
      }).join("; ");
      const total = Number(reg.totalAmount) || 0;
      const paid = Number(reg.amountPaid) || 0;
      const answers = answerMap.get(reg.id as string);
      rows.push([
        (reg.personId && (registrantNames.get(reg.personId)?.name?.display || nameMap.get(reg.personId) || reg.personId)) || Locale.label("registrations.registrationDetailsPage.guest"),
        members,
        getTypeNames(reg),
        selText,
        money(paid),
        money(total),
        money(Math.max(0, total - paid)),
        statusText(reg.status || ""),
        reg.registeredDate ? new Date(reg.registeredDate).toLocaleDateString(DateHelper.locale) : "",
        ...questionTitles.map((t) => answers?.[t] || "")
      ]);
    });
    const csv = rows.map((r) => r.map((c) => `"${plainCsvText(String(c)).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `registrations-${event?.title || eventId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const getStatusChip = (status: string) => {
    const toneMap: Record<string, "success" | "warning" | "danger" | "neutral"> = {
      confirmed: "success",
      pending: "warning",
      cancelled: "danger",
      waitlisted: "neutral"
    };
    return <Box component="span" sx={{ textTransform: "capitalize" }}><StatusBadge tone={toneMap[status] || "neutral"}>{statusText(status)}</StatusBadge></Box>;
  };

  // Church customization: "registrations.overview" slots (the event is the record) and "registrations.list"
  // columns / row actions on the roster. With neither, the page is unchanged.
  const eventSlotContext = useMemo<SlotContext>(() => ({ entityType: "event", entityId: eventId, record: event ?? undefined, onSaved: () => { loadData(false); } }), [eventId, event]);
  const { resolveScreen } = useCustomizations();
  const hasHeaderActions = (resolveScreen("registrations.overview").slots["header.actions"] || []).length > 0;
  const rosterColumns = [
    { id: "name", label: Locale.label("registrations.registrationDetailsPage.name") },
    { id: "members", label: Locale.label("registrations.registrationDetailsPage.members") },
    { id: "type", label: Locale.label("registrations.commerce.type") },
    { id: "paid", label: Locale.label("registrations.commerce.paidTotal") },
    { id: "status", label: Locale.label("registrations.registrationDetailsPage.status") },
    { id: "registeredDate", label: Locale.label("registrations.registrationDetailsPage.date") },
    { id: "actions", label: "" }
  ];
  const tc = useTableCustomization({ tableId: "registrations.list", builtInColumns: rosterColumns, rows: visibleRegistrations, getRowId: (r: CommerceRegistrationInterface) => r.id, onSaved: () => loadData(false) });
  const rosterHeaderSx: Record<string, typeof numericCellSx> = { members: numericCellSx, paid: numericCellSx };

  const getRows = () => visibleRegistrations.map((reg) => {
    const total = Number(reg.totalAmount) || 0;
    const paid = Number(reg.amountPaid) || 0;
    const balance = balanceOf(reg);
    const cells: Record<string, () => React.ReactNode> = {
      name: () => (
        <TableCell key="name">
          {getAttendeeNames(reg).join(", ") || Locale.label("registrations.registrationDetailsPage.unknown")}
        </TableCell>
      ),
      members: () => <TableCell key="members" sx={numericCellSx}>{getPeopleCount(reg)}</TableCell>,
      type: () => <TableCell key="type">{getTypeNames(reg)}</TableCell>,
      paid: () => (
        <TableCell key="paid" sx={numericCellSx}>
          {total > 0 ? (
            <Stack direction="row" spacing={0.5} alignItems="center" justifyContent="flex-end">
              <Typography variant="body2">{money(paid)} / {money(total)}</Typography>
              {balance > 0 && <StatusBadge tone="warning">{money(balance)}</StatusBadge>}
            </Stack>
          ) : ""}
        </TableCell>
      ),
      status: () => (
        <TableCell key="status">
          <Stack direction="row" spacing={0.5} alignItems="center">
            {getStatusChip(reg.status || "")}
            {reg.status === "waitlisted" && waitlistPos.get(reg.id || "") && (
              <Typography variant="caption" color="text.secondary">#{waitlistPos.get(reg.id || "")}</Typography>
            )}
          </Stack>
        </TableCell>
      ),
      registeredDate: () => <TableCell key="registeredDate">{reg.registeredDate ? new Date(reg.registeredDate).toLocaleDateString(DateHelper.locale) : ""}</TableCell>,
      actions: () => actionsCell(reg)
    };
    return (
      <TableRow key={reg.id} data-testid="registration-row">
        {tc.columns.map((c) => (c.builtIn ? cells[c.id]?.() ?? <TableCell key={c.id} /> : <CustomCell key={c.id} tc={tc} row={reg} col={c} />))}
        {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(reg)}</TableCell>}
      </TableRow>
    );
  });

  const actionsCell = (reg: CommerceRegistrationInterface) => (
    <TableCell key="actions" align="right" className="rowActions">
      <AppIconButton label={Locale.label("registrations.commerce.registrationDetails")} icon={<ReceiptIcon />} onClick={() => setViewDetailId(reg.id || "")} />
      {event?.formId && reg.formSubmissionId && (
        <AppIconButton label={Locale.label("registrations.registrationDetailsPage.viewAnswers")} icon={<DescriptionIcon />} onClick={() => setViewSubmissionId(reg.formSubmissionId || "")} />
      )}
      {canEdit && (
        <>
          {reg.status === "waitlisted" && (
            <AppIconButton intent="add" label={Locale.label("registrations.commerce.promote")} icon={<PromoteIcon />} onClick={() => handlePromote(reg.id || "")} />
          )}
          {reg.status === "cancelled" ? (
            <AppIconButton intent="add" label={Locale.label("registrations.registrationDetailsPage.restore")} icon={<RestoreIcon />} onClick={() => handleRestore(reg.id || "")} />
          ) : (
            <AppIconButton label={Locale.label("registrations.registrationDetailsPage.cancelRegistration")} icon={<CancelIcon />} onClick={() => handleCancel(reg.id || "")} />
          )}
          <AppIconButton intent="remove" label={Locale.label("common.delete")} icon={<DeleteIcon />} onClick={() => handleDelete(reg.id || "")} />
        </>
      )}
    </TableCell>
  );

  if (!canOpenRegistrations()) return <PermissionDenied permissions={[REGISTRATIONS_VIEW]} />;
  if (loading && !event) return <Box sx={{ p: 3, textAlign: "center" }}><Loading /></Box>;
  if (!event && loadFailed) return <ErrorState onRetry={() => loadData()} />;
  if (!event) return <Typography>{Locale.label("registrations.registrationDetailsPage.eventNotFound")}</Typography>;

  // The tally counts people (registrant plus members), not sign-ups.
  const peopleCount = registrations.filter((r) => isActive(r.status)).reduce((sum, r) => sum + getPeopleCount(r), 0);
  const capacityPct = event.capacity ? Math.min((peopleCount / event.capacity) * 100, 100) : 0;
  const title = event.title || Locale.label("registrations.registrationDetailsPage.eventRegistrations");
  const tags = (event.tags || "").split(",").map((t) => t.trim()).filter(Boolean);

  const identity = (
    <Box component="aside" data-testid="registration-identity">
      <Typography id="page-header-title" variant="h1" component="h1" sx={{ overflowWrap: "anywhere" }}>{title}</Typography>
      <Typography id="page-header-subtitle" color="text.secondary" sx={{ mt: 0.5 }}>
        {formatDateSafe(event.start) || Locale.label("registrations.registrationDetailsPage.subtitle")}
      </Typography>
      <RecordActions sx={{ mt: 2 }} buttons={<>
        {canEditSettings && view !== "settings" && <Button variant="contained" onClick={() => setView("settings")} data-testid="registration-settings-button">{Locale.label("registrations.registrationDetailsPage.editSettings", "Edit settings")}</Button>}
        {hasHeaderActions && <CustomSlot screenId="registrations.overview" slot="header.actions" layout="row" context={eventSlotContext} />}
      </>}>
        {view === "settings" && <TextAction small onClick={() => setView("")} data-testid="registration-roster-button">{Locale.label("registrations.registrationDetailsPage.registrations")}</TextAction>}
        <TextAction small to="/registrations" component={Link} data-testid="registration-back-to-list">{Locale.label("registrations.registrationsPage.title")}</TextAction>
      </RecordActions>

      {canViewRoster && <Box sx={{ mt: 3 }} data-testid="registration-capacity">
        <Typography variant="h3" component="p" sx={{ fontVariantNumeric: "tabular-nums" }}>
          {peopleCount}{event.capacity ? ` / ${event.capacity}` : ""}
        </Typography>
        <Typography variant="body2" color="text.secondary">{Locale.label("registrations.registrationsPage.peopleRegistered", "people registered")}</Typography>
        {event.capacity ? <LinearProgress aria-label={Locale.label("registrations.registrationsPage.registrations")} variant="determinate" value={capacityPct} color={capacityPct >= 100 ? "error" : "primary"} sx={{ mt: 1 }} /> : null}
        {waitlistCount > 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{Locale.label("registrations.registrationDetailsPage.waitlisted", "{count} waitlisted").replace("{count}", String(waitlistCount))}</Typography>}
      </Box>}

      {tags.length > 0 && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 2 }}>
          {tags.map((tag) => <Pill key={tag}>{tag}</Pill>)}
        </Stack>
      )}

      {canEditSettings && <Box sx={{ mt: 3, "& > .MuiPaper-root": { border: 0, boxShadow: "none", bgcolor: "transparent", "&::before": { display: "none" } }, "& .MuiAccordionSummary-root, & .MuiAccordionDetails-root": { px: 0 } }}>
        <EventReminderEdit eventId={event.id} hasRegistration={event.registrationEnabled} />
      </Box>}
    </Box>
  );

  const roster = (
    <CardWithHeader
      title={`${Locale.label("registrations.registrationDetailsPage.registrations")} (${registrations.filter((r) => isActive(r.status)).length}${waitlistCount > 0 ? " · " + Locale.label("registrations.registrationDetailsPage.waitlisted", "{count} waitlisted").replace("{count}", String(waitlistCount)) : ""})`}
      actions={(
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {canEdit && owingCount > 0 && (
            <Button startIcon={<MailIcon />} variant="outlined" onClick={handleSendBalanceReminders} disabled={sendingReminders} data-testid="send-balance-reminder">{Locale.label("registrations.registrationDetailsPage.sendBalanceReminder", "Send Balance Reminder")}</Button>
          )}
          {canEdit && (
            <Button startIcon={<PersonAddIcon />} variant="outlined" onClick={() => { setAddAttendeeTypeId(types[0]?.id || ""); setShowAddAttendee(true); }}>{Locale.label("registrations.registrationDetailsPage.addAttendee")}</Button>
          )}
          <Button startIcon={<ShareIcon />} variant="outlined" onClick={() => setSharing(true)} data-testid="registration-share-button">{Locale.label("registrations.registrationDetailsPage.share")}</Button>
          <Button startIcon={<DownloadIcon />} onClick={handleExportCSV}>{Locale.label("registrations.registrationDetailsPage.exportCsv")}</Button>
          {tc.active && <TableColumnsButton tableId="registrations.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} />}
        </Stack>
      )}>
      {reminderResult && (
        <Alert severity={reminderResult.severity} onClose={() => setReminderResult(null)} sx={{ mb: 1 }} data-testid="balance-reminder-result">{reminderResult.message}</Alert>
      )}
      {types.length > 0 && (
        <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap sx={{ mb: 1 }} data-testid="type-counts">
          {types.map((t) => (
            <Chip key={t.id} size="small" variant="outlined" label={`${t.name}: ${getTypeCounts().get(t.id as string) || 0}`} />
          ))}
        </Stack>
      )}
      {actionError && <Alert severity="error" onClose={() => setActionError("")} sx={{ mb: 1 }} data-testid="roster-action-error">{actionError}</Alert>}
      {loadFailed && <ErrorState bordered={false} onRetry={() => loadData()} />}
      {registrations.length > 0 && (
        <Box sx={{ mb: 1 }}><SearchField size="small" value={search} onChange={setSearch} label={Locale.label("registrations.registrationDetailsPage.searchNames", "Search names")} data-testid="roster-search" /></Box>
      )}
      {registrations.length > 0 && (
        <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mb: 1 }} data-testid="roster-filters">
          {event.formId && (
            <FilterChip selected={unansweredOnly} onClick={() => setUnansweredOnly(!unansweredOnly)}>
              {Locale.label("registrations.registrationDetailsPage.unansweredOnly")}
            </FilterChip>
          )}
          {STATUSES.filter((st) => statusFilter === st || registrations.some((r) => r.status === st)).map((st) => (
            <FilterChip key={st} selected={statusFilter === st} onClick={() => setStatusFilter(statusFilter === st ? "" : st)} data-testid={`roster-filter-status-${st}`}>
              {Locale.label(statusLabelKey[st])}
            </FilterChip>
          ))}
          {types.length > 1 && types.map((t) => (
            <FilterChip key={t.id} selected={typeFilter === t.id} onClick={() => setTypeFilter(typeFilter === t.id ? "" : t.id || "")} data-testid={`roster-filter-type-${t.id}`}>
              {t.name}
            </FilterChip>
          ))}
          {(balanceDueOnly || registrations.some((r) => balanceOf(r) > 0)) && (
            <FilterChip selected={balanceDueOnly} onClick={() => setBalanceDueOnly(!balanceDueOnly)} data-testid="roster-filter-balance-due">
              {Locale.label("registrations.registrationDetailsPage.balanceDue")}
            </FilterChip>
          )}
        </Stack>
      )}
      {visibleRegistrations.length === 0 ? (
        <Typography variant="body2" color="text.secondary">{Locale.label(filtersActive && registrations.length > 0 ? "registrations.registrationDetailsPage.noMatches" : "registrations.registrationDetailsPage.noRegistrations")}</Typography>
      ) : (
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("registrations.registrationDetailsPage.registrations")} tabIndex={0}>
          <Table size="small">
            <TableHead>
              <TableRow>
                {tc.columns.map((c) => (c.builtIn
                  ? <TableCell key={c.id} align={c.id === "actions" ? "right" : undefined} sx={rosterHeaderSx[c.id]}>{c.id === "actions" ? <span className="sr-only">{Locale.label("common.actions")}</span> : c.label}</TableCell>
                  : <TableCell key={c.id} align={c.align} sx={{ minWidth: c.width }}>{c.label}</TableCell>))}
                {tc.rowActions.length > 0 && <TableCell><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>{getRows()}</TableBody>
          </Table>
        </Box>
      )}
    </CardWithHeader>
  );

  return (
    <>
      {ConfirmDialogElement}
      <PageContainer>
        <RecordLayout identity={identity} spacing={3} data-testid="registration-record">
          {view === "settings" ? (
            <>
              <Box><BackVerb name={Locale.label("registrations.registrationDetailsPage.registrations")} onClick={() => setView("")} data-testid="registration-record-back" /></Box>
              <RegistrationSettingsEdit event={event} onUpdate={() => { setView(""); loadData(); }} />
            </>
          ) : (
            <>
              <CustomSlot screenId="registrations.overview" slot="summary.top" context={eventSlotContext} />
              {canViewRoster ? roster : <PermissionDenied permissions={[REGISTRATIONS_VIEW]} message={Locale.label("registrations.registrationDetailsPage.rosterDenied", "You do not have permission to see who has registered.")} />}
              <CustomSlot screenId="registrations.overview" slot="summary.bottom" context={eventSlotContext} />
            </>
          )}
        </RecordLayout>
      </PageContainer>
      {showAddAttendee && (
        <Dialog open onClose={() => setShowAddAttendee(false)} maxWidth="sm" fullWidth>
          <DialogTitle>{Locale.label("registrations.registrationDetailsPage.addAttendee")}</DialogTitle>
          <DialogContent>
            {addError && <Alert severity="error" sx={{ mb: 2 }}>{addError}</Alert>}
            {types.length > 0 && (
              <TextField
                select
                fullWidth
                label={Locale.label("registrations.commerce.type")}
                value={addAttendeeTypeId}
                onChange={(e) => setAddAttendeeTypeId(e.target.value)}
                sx={{ mb: 2 }}
                data-testid="add-attendee-type-select"
              >
                {types.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
              </TextField>
            )}
            {(types.length === 0 || addAttendeeTypeId) ? (
              <PersonAdd getPhotoUrl={PersonHelper.getPhotoUrl} addFunction={handleAddAttendee} />
            ) : (
              <Typography variant="body2" color="text.secondary">{Locale.label("registrations.registrationDetailsPage.selectTypeFirst")}</Typography>
            )}
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setShowAddAttendee(false)}>{Locale.label("common.cancel")}</Button>
          </DialogActions>
        </Dialog>
      )}
      {sharing && event.id && (
        <ShareLinkDialog
          open={true}
          onClose={() => setSharing(false)}
          title={`${Locale.label("calendars.calendarEvent.share")}: ${event.title || ""}`}
          url={getPublicEventUrl(event.id)}
          hint={Locale.label("calendars.calendarEvent.shareHint")}
          fileName={`event-qr-${(event.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "event"}`}
        />
      )}
      {viewDetailId && (
        <RegistrationDetailDialog registrationId={viewDetailId} typeMap={typeMap} selMap={selMap} registrantName={getMissingRegistrantName(registrations.find((r) => r.id === viewDetailId) || {})} canEdit={canEdit} onSaved={() => loadData(false)} onChanged={() => loadData(false)} onClose={() => setViewDetailId("")} />
      )}
      {viewSubmissionId && (
        <Dialog open onClose={() => setViewSubmissionId("")} maxWidth="md" fullWidth>
          <DialogTitle>{Locale.label("registrations.registrationDetailsPage.viewAnswers")}</DialogTitle>
          <DialogContent>
            <FormSubmission formSubmissionId={viewSubmissionId} editFunction={() => {}} />
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setViewSubmissionId("")}>{Locale.label("common.close")}</Button>
          </DialogActions>
        </Dialog>
      )}
    </>
  );
};

export default RegistrationDetailsPage;

