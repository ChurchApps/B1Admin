import { giftAmount, personGiftsKey } from "../../donations/personGifts";
import { useChurchCurrency } from "../../hooks/useChurchCurrency";
import React, { useMemo } from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Box, Divider, Link, Stack, Table, TableBody, TableCell, TableHead, TableRow, Typography, useMediaQuery, useTheme } from "@mui/material";
import { CheckCircle as CheckCircleIcon, RadioButtonUnchecked as EmptyCircleIcon } from "@mui/icons-material";
import { type AttendanceRecordInterface, type DonationInterface, type GroupInterface, type GroupMemberInterface, type MessageInterface, type PersonInterface, type TaskInterface } from "@churchapps/helpers";
import { ArrayHelper, ConversationStore, CurrencyHelper, DateHelper, Loading, Locale, UniqueIdHelper, UserHelper, filterVisibleMessages } from "@churchapps/apphelper";
import { RecordHeading, StatusBadge, TextAction, VerbRow, numericCellSx, tableScrollSx } from "../../components/ui";
import { type PersonFormOption } from "./PersonForms";
import { type DecisionNotification, reasonFor } from "../requestRejection";
import { taskStatusLabel } from "../../helpers/enumLabels";

const WEEKS = 13;

const toDay = (value?: string | Date | null) => {
  if (!value) return null;
  const key = typeof value === "string" ? value.split("T")[0] : DateHelper.formatHtml5Date(value);
  const d = new Date(key + "T00:00:00");
  return isNaN(d.getTime()) ? null : d;
};

// Imports can supply just a calendar date, which SQLite serializes at UTC midnight.
// Preserve that day, but keep real join timestamps in the viewer's local timezone.
const joined = (value: Date | string) => {
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  const iso = date.toISOString();
  return DateHelper.prettyDate(iso.endsWith("T00:00:00.000Z") ? (toDay(iso) ?? date) : date);
};

const pretty = (d: Date) => DateHelper.prettyDate(d);

const ViewAll = ({ label, onClick, testId }: { label: string; onClick: () => void; testId?: string }) => (
  <TextAction small onClick={onClick} data-testid={testId}>{label}</TextAction>
);

const LoadError = ({ what, onRetry }: { what: string; onRetry: () => void }) => (
  <VerbRow>
    <span>{Locale.label("people.personRecord.loadError", "We couldn't load {what}.").replace("{what}", what)}</span>
    <TextAction small onClick={onRetry}>{Locale.label("common.tryAgain")}</TextAction>
  </VerbRow>
);

const Section = ({ id, title, children, testId }: { id: string; title: string; children: React.ReactNode; testId?: string }) => (
  <Box component="section" aria-labelledby={id} data-testid={testId}>
    <RecordHeading id={id} label={title} />
    {children}
  </Box>
);

const Muted = ({ children }: { children: React.ReactNode }) => <Typography variant="body1" color="text.secondary">{children}</Typography>;

const plainTableSx = { "& .MuiTableCell-root": { pl: 0, pr: 2 }, "& .MuiTableCell-root:last-of-type": { pr: 0 } } as const;

interface AttendanceProps {
  personId: string;
  /** The church's label for the section (customizations); defaults to the localized one. */
  title?: string;
  onViewAll: () => void;
  onPrint: () => void;
}

export const PersonAttendanceSummary: React.FC<AttendanceProps> = ({ personId, onViewAll, onPrint, title: titleProp }) => {
  const records = useQuery<AttendanceRecordInterface[]>({
    queryKey: ["/attendancerecords?personId=" + personId, "AttendanceApi"],
    enabled: !UniqueIdHelper.isMissing(personId)
  });
  const groups = useQuery<GroupInterface[]>({ queryKey: ["/groups", "MembershipApi"], placeholderData: [] });
  const title = titleProp ?? Locale.label("people.personNavigation.attendance");

  const summary = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const currentWeek = new Date(today);
    currentWeek.setDate(today.getDate() - today.getDay());
    const weeks = Array.from({ length: WEEKS }, (_, i) => {
      const start = new Date(currentWeek);
      start.setDate(currentWeek.getDate() - (WEEKS - 1 - i) * 7);
      return start;
    });
    const dated = (records.data || [])
      .map((r) => ({ r, day: toDay(r.visitDate) }))
      .filter((x): x is { r: AttendanceRecordInterface; day: Date } => !!x.day)
      .sort((a, b) => b.day.getTime() - a.day.getTime());
    const present = weeks.map((start) => {
      const end = new Date(start);
      end.setDate(start.getDate() + 7);
      return dated.some((x) => x.day >= start && x.day < end);
    });
    return { weeks, present, dated, count: present.filter(Boolean).length };
  }, [records.data]);

  const allVerb = <ViewAll label={Locale.label("people.personRecord.allYears", "All years")} onClick={onViewAll} testId="person-attendance-all" />;
  const printVerb = <ViewAll label={Locale.label("common.print")} onClick={onPrint} testId="person-attendance-print" />;

  const body = () => {
    if (records.isLoading) return <Loading size="sm" />;
    if (records.isError) return <LoadError what={title.toLowerCase()} onRetry={() => records.refetch()} />;
    if (summary.dated.length === 0) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("people.personRecord.noAttendance", "No attendance recorded yet.")}</Muted>
          <VerbRow>{allVerb}</VerbRow>
        </Stack>
      );
    }

    const recent = summary.dated.slice(0, 3);
    const thisWeek = summary.weeks[WEEKS - 1];
    const here = summary.dated.filter((x) => x.day >= thisWeek);
    const where = [...new Set(here.map(({ r }) => ArrayHelper.getOne(groups.data || [], "id", r.groupId)?.name || r.service?.name || "").filter(Boolean))];
    return (
      <Stack spacing={1.5}>
        <Typography variant="body1">
          {here.length > 0
            ? Locale.label("people.personRecord.hereThisWeek", "Here this week") + (where.length ? ` · ${where.join(", ")}` : "")
            : Locale.label("people.personRecord.lastAttended", "Last attended {date}").replace("{date}", pretty(summary.dated[0].day))}
          <Box component="span" aria-hidden sx={{ display: "inline-block", width: 8, height: 8, ml: 1, borderRadius: "50%", bgcolor: "success.main", verticalAlign: "1px" }} />
        </Typography>
        <Box component="ul" aria-label={Locale.label("people.personRecord.weeklyAttendance", "Weekly attendance")} sx={{ display: "flex", flexWrap: "wrap", gap: { xs: 0.5, sm: 0.75 }, listStyle: "none", m: 0, p: 0 }}>
          {summary.weeks.map((start, i) => {
            const label = (summary.present[i]
              ? Locale.label("people.personRecord.weekAttended", "Week of {date}: attended")
              : Locale.label("people.personRecord.weekNoRecord", "Week of {date}: no attendance recorded")).replace("{date}", pretty(start));
            return (
              <Box
                component="li"
                key={start.getTime()}
                aria-label={label}
                title={label}
                sx={{
                  width: 22,
                  height: 18,
                  borderRadius: "4px",
                  bgcolor: summary.present[i] ? "var(--b1-mark)" : "var(--b1-mark-empty)",
                  ...(i === WEEKS - 1 ? { outline: "1px solid", outlineColor: "var(--b1-control-border)", outlineOffset: 1 } : {})
                }} />
            );
          })}
        </Box>
        <VerbRow>
          <span>{Locale.label("people.personRecord.attendanceSummary", "{count} of the last {weeks} weeks").replace("{count}", String(summary.count)).replace("{weeks}", String(WEEKS))}</span>
          {allVerb}
          {printVerb}
        </VerbRow>
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("people.personRecord.recentAttendance", "Recent attendance")} tabIndex={0}>
          <Table size="small" sx={plainTableSx}>
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("donation.page.date")}</TableCell>
                <TableCell>{Locale.label("people.personRecord.service", "Service")}</TableCell>
                <TableCell align="right">{Locale.label("people.personRecord.where", "Where")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {recent.map(({ r, day }, i) => {
                const group = ArrayHelper.getOne(groups.data || [], "id", r.groupId);
                const service = [r.service?.name, r.serviceTime?.name].filter(Boolean).join(" · ");
                return (
                  <TableRow key={i}>
                    <TableCell>{pretty(day)}</TableCell>
                    <TableCell>{service || "—"}</TableCell>
                    <TableCell align="right">{group ? <Link component={RouterLink} to={"/groups/" + group.id}>{group.name}</Link> : "—"}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
      </Stack>
    );
  };

  return <Section id="person-attendance-heading" title={title} testId="person-attendance-section">{body()}</Section>;
};

interface GivingProps {
  personId: string;
  householdMembers?: PersonInterface[] | null;
  onViewAll: () => void;
  onLogGift?: () => void;
  hidden?: boolean;
  title?: string;
}

export const PersonGivingSummary: React.FC<GivingProps> = ({ personId, householdMembers, onViewAll, onLogGift, hidden, title: titleProp }) => {
  const { currency } = useChurchCurrency();
  // The church's hideGivingOnPerson setting keeps amounts off the record (and unfetched) until someone asks for them.
  const [revealed, setRevealed] = React.useState(false);
  React.useEffect(() => { setRevealed(false); }, [personId]);
  const concealed = !!hidden && !revealed;
  // Giving follows the household: the summary covers every member, "All giving" is this person's ledger.
  const donors = useMemo(() => {
    const list = (householdMembers || []).filter((m) => m.id);
    return list.some((m) => m.id === personId) ? list : [{ id: personId } as PersonInterface];
  }, [householdMembers, personId]);
  const results = useQueries({ queries: donors.map((m) => ({ queryKey: personGiftsKey(m.id), enabled: !UniqueIdHelper.isMissing(m.id) && !concealed })) });
  const isLoading = results.some((r) => r.isLoading);
  const isError = results.some((r) => r.isError);
  const year = new Date().getFullYear();
  const title = titleProp ?? Locale.label("people.personNavigation.donations");
  const household = donors.length > 1;

  const { yearRows, total, lastGift } = (() => {
    const rows: { d: DonationInterface; day: Date }[] = [];
    let latest: Date | undefined;
    for (const result of results) {
      for (const d of (result.data as DonationInterface[] | undefined) || []) {
        const day = toDay(d.donationDate);
        if (!day) continue;
        if (!latest || day > latest) latest = day;
        if (day.getFullYear() === year) rows.push({ d, day });
      }
    }
    rows.sort((a, b) => b.day.getTime() - a.day.getTime());
    return { yearRows: rows, total: rows.reduce((sum, row) => sum + giftAmount(row.d), 0), lastGift: latest };
  })();

  const giverName = (id?: string) => donors.find((m) => m.id === id)?.name?.display || "";
  const showGiver = household && new Set(yearRows.map((x) => x.d.personId)).size > 1;
  const refetch = () => results.forEach((r) => r.refetch());

  const money = (n: number) => CurrencyHelper.formatCurrencyWithLocale(n, currency);
  const allVerb = <ViewAll label={Locale.label("people.personRecord.allYears", "All years")} onClick={onViewAll} testId="person-giving-all" />;
  const logVerb = onLogGift ? <ViewAll label={Locale.label("donations.logGift.title", "Log a gift")} onClick={onLogGift} testId="person-log-gift" /> : null;
  const householdNote = household ? " · " + Locale.label("people.personRecord.wholeHousehold", "whole household") : "";

  const body = () => {
    if (concealed) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("people.personRecord.givingHidden", "Giving is hidden on person records.")}</Muted>
          <VerbRow>{logVerb}<ViewAll label={Locale.label("people.personRecord.showGiving", "Show giving")} onClick={() => setRevealed(true)} testId="person-giving-show" /></VerbRow>
        </Stack>
      );
    }
    if (isLoading) return <Loading size="sm" />;
    if (isError) return <LoadError what={title.toLowerCase()} onRetry={refetch} />;
    if (yearRows.length === 0) {
      return (
        <Stack spacing={1}>
          <Muted>
            {(household
              ? Locale.label("people.personRecord.noHouseholdGiftsYear", "No household gifts recorded in {year}.")
              : Locale.label("people.personRecord.noGiftsYear", "No gifts recorded in {year}.")).replace("{year}", String(year))}
            {lastGift && " " + Locale.label("people.personRecord.lastGift", "Last gift {date}.").replace("{date}", pretty(lastGift))}
          </Muted>
          <VerbRow>{logVerb}{allVerb}</VerbRow>
        </Stack>
      );
    }
    const shown = yearRows.slice(0, 5);
    return (
      <Stack spacing={1.5}>
        <Typography variant="body1" color="text.secondary">
          <Box component="span" sx={{ color: "text.primary", fontVariantNumeric: "tabular-nums" }}>{money(total)}</Box>
          {" " + (yearRows.length === 1 ? Locale.label("people.personRecord.givingYearSingular", "in {year} · {count} gift") : Locale.label("people.personRecord.givingYear", "in {year} · {count} gifts")).replace("{year}", String(year)).replace("{count}", String(yearRows.length))}
          {householdNote}
          {yearRows.length > shown.length && " · " + Locale.label("people.personRecord.showingLatest", "showing latest {count}").replace("{count}", String(shown.length))}
        </Typography>
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("people.personRecord.recentGifts", "Gifts in {year}").replace("{year}", String(year))} tabIndex={0}>
          <Table size="small" sx={plainTableSx}>
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("donation.page.date")}</TableCell>
                <TableCell>{Locale.label("donation.page.fund")}</TableCell>
                {showGiver && <TableCell>{Locale.label("people.personRecord.givenBy", "Given by")}</TableCell>}
                <TableCell sx={numericCellSx}>{Locale.label("donation.page.amount")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map(({ d, day }, i) => (
                <TableRow key={(d.id || "") + i}>
                  <TableCell>{pretty(day)}</TableCell>
                  <TableCell>{d.fund?.name || "—"}</TableCell>
                  {showGiver && <TableCell>{giverName(d.personId)}</TableCell>}
                  <TableCell sx={numericCellSx}>{money(giftAmount(d))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        <VerbRow>
          {logVerb}
          {allVerb}
          <TextAction small component={RouterLink} to={`/donations/print/${personId}?year=${year}`}>
            {Locale.label("people.personRecord.statement", "{year} statement").replace("{year}", String(year))}
          </TextAction>
        </VerbRow>
      </Stack>
    );
  };

  return <Section id="person-giving-heading" title={title} testId="person-giving-section">{body()}</Section>;
};

export const PersonGroupsSummary: React.FC<{ personId: string; title?: string }> = ({ personId, title: titleProp }) => {
  // joinDate is returned by the Api but not on the published GroupMemberInterface yet.
  const groupMembers = useQuery<(GroupMemberInterface & { joinDate?: Date | string })[]>({
    queryKey: ["/groupmembers?personId=" + personId, "MembershipApi"],
    enabled: !UniqueIdHelper.isMissing(personId)
  });
  const title = titleProp ?? Locale.label("people.personNavigation.groups");

  const body = () => {
    if (groupMembers.isLoading) return <Loading size="sm" />;
    if (groupMembers.isError) return <LoadError what={title.toLowerCase()} onRetry={() => groupMembers.refetch()} />;
    const list = groupMembers.data || [];
    if (list.length === 0) return <Muted>{Locale.label("people.groups.notMemMsg")}</Muted>;
    return (
      <Box component="ul" sx={{ display: "flex", flexWrap: "wrap", gap: 1, listStyle: "none", m: 0, p: 0 }}>
        {list.map((gm) => (
          <li key={gm.id}>
            <Link
              component={RouterLink}
              to={`/groups/${gm.groupId}`}
              underline="none"
              sx={{ display: "inline-flex", alignItems: "baseline", gap: 1, maxWidth: "100%", borderRadius: "var(--b1-radius-pill)", px: 1.5, py: 0.5, bgcolor: "var(--b1-chip)", color: "var(--b1-on-chip)", fontWeight: 600, typography: "body2", "&:hover": { filter: "brightness(0.97)" } }}>
              {gm.group?.name || Locale.label("people.groups.unknownGroup")}
              {gm.leader && <Box component="span" sx={{ fontWeight: 400 }}>{Locale.label("people.groups.leader")}</Box>}
            </Link>
            {gm.group?.categoryName && <Box component="span" sx={{ ml: 1, color: "text.secondary", typography: "body2" }}>{gm.group.categoryName}</Box>}
            {gm.joinDate && (
              <Box component="span" sx={{ ml: 1, color: "text.secondary", typography: "body2" }} data-testid="group-joined-date">
                {Locale.label("people.groups.joined").replace("{date}", joined(gm.joinDate))}
              </Box>
            )}
          </li>
        ))}
      </Box>
    );
  };

  return <Section id="person-groups-heading" title={title} testId="person-groups-section">{body()}</Section>;
};

interface NotesProps {
  conversationId: string;
  onViewAll: () => void;
  title?: string;
}

export const PersonNotesSummary: React.FC<NotesProps> = ({ conversationId, onViewAll, title }) => {
  const [messages, setMessages] = React.useState<MessageInterface[] | null>(null);

  React.useEffect(() => {
    if (!conversationId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    ConversationStore.loadByConversationId(conversationId)
      .catch((): null => null)
      .then(() => {
        if (cancelled) return;
        unsubscribe = ConversationStore.subscribe(conversationId, (conv: { messages?: MessageInterface[] } | undefined) => setMessages(conv?.messages ?? []));
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [conversationId]);

  const visible = useMemo(() => filterVisibleMessages(messages || []) as MessageInterface[], [messages]);
  const latest = useMemo(
    () => [...visible].sort((a, b) => new Date(b.timeSent || 0).getTime() - new Date(a.timeSent || 0).getTime())[0],
    [visible]
  );
  const allVerb = <ViewAll label={Locale.label("people.personRecord.allNotes", "All notes")} onClick={onViewAll} testId="person-notes-all" />;

  const body = () => {
    if (messages === null) return <Loading size="sm" />;
    if (!latest) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("people.personRecord.noNotes", "No notes yet.")}</Muted>
          <VerbRow>{allVerb}</VerbRow>
        </Stack>
      );
    }
    const by = [latest.timeSent ? DateHelper.prettyDate(new Date(latest.timeSent)) : "", latest.displayName || latest.person?.name?.display || ""].filter(Boolean).join(" · ");
    return (
      <Stack spacing={1}>
        <Typography variant="body2" color="text.secondary">{by}</Typography>
        <Typography variant="body1" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
          {latest.content}
        </Typography>
        <VerbRow>
          <span>{Locale.label(visible.length === 1 ? "people.personRecord.noteCountSingular" : "people.personRecord.noteCount", visible.length === 1 ? "{count} note" : "{count} notes").replace("{count}", String(visible.length))}</span>
          {allVerb}
        </VerbRow>
      </Stack>
    );
  };

  return <Section id="person-notes-heading" title={title ?? Locale.label("people.personNavigation.notes")} testId="person-notes-section">{body()}</Section>;
};

interface FormsProps {
  person: PersonInterface;
  forms: PersonFormOption[];
  onOpen: (formId?: string) => void;
  title?: string;
}

export const PersonFormsSummary: React.FC<FormsProps> = ({ person, forms, onOpen, title }) => {
  const submitted = useMemo(() => new Set((person.formSubmissions || []).map((fs) => fs.formId)), [person.formSubmissions]);
  return (
    <Section id="person-forms-heading" title={title ?? Locale.label("people.personNavigation.forms")} testId="person-forms-section">
      <Stack spacing={1.5}>
        <Box component="ul" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {forms.map((form) => {
            const done = submitted.has(form.id);
            return (
              <Stack component="li" key={form.id} direction="row" spacing={2} alignItems="center" justifyContent="space-between" sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>
                <TextAction onClick={() => onOpen(form.id)}>{form.name || Locale.label("people.personForm.form", "Form")}</TextAction>
                <Stack direction="row" spacing={0.5} alignItems="center" sx={{ color: done ? "success.main" : "text.secondary", flexShrink: 0 }}>
                  {done ? <CheckCircleIcon aria-hidden sx={{ fontSize: 18 }} /> : <EmptyCircleIcon aria-hidden sx={{ fontSize: 18 }} />}
                  <Typography variant="body2">{done ? Locale.label("people.personRecord.submitted", "Submitted") : Locale.label("people.personRecord.notSubmitted", "Not submitted")}</Typography>
                </Stack>
              </Stack>
            );
          })}
        </Box>
        <VerbRow><ViewAll label={Locale.label("people.personRecord.allForms", "All forms")} onClick={() => onOpen()} testId="person-forms-all" /></VerbRow>
      </Stack>
    </Section>
  );
};

interface RequestBooking { id?: string; status?: string; requestedDate?: string; roomName?: string; resourceName?: string }
interface RequestEvent { id?: string; title?: string; description?: string; start?: string; approvalStatus?: string; bookings?: RequestBooking[] }
interface PersonRegistration { id?: string; status?: string; registeredDate?: string; event?: { title?: string; start?: string }; members?: unknown[] }
type RequestTone = "success" | "warning" | "danger" | "neutral";
interface RequestRow { key: string; day: Date | null; title: string; requestId?: string; description?: string; detail: string; reasons?: string[]; status: string; tone: RequestTone }

const requestStatus = (status?: string): [string, RequestTone] => {
  if (status === "approved") return [Locale.label("calendars.approvals.approved"), "success"];
  if (status === "rejected") return [Locale.label("calendars.approvals.rejected"), "danger"];
  return [Locale.label("calendars.approvals.pending"), "warning"];
};

const registrationStatus = (status?: string): [string, RequestTone] => {
  if (status === "cancelled") return [Locale.label("people.personRecord.cancelled", "Cancelled"), "danger"];
  if (status === "pending") return [Locale.label("calendars.approvals.pending"), "warning"];
  if (status === "waitlisted") return [Locale.label("people.personRecord.waitlisted", "Waitlisted"), "neutral"];
  return [Locale.label("people.personRecord.registered", "Registered"), "success"];
};

interface RequestsProps {
  personId: string;
  canViewRequests: boolean;
  canViewRegistrations: boolean;
  onViewAll?: () => void;
  title?: string;
}

// #1476: the staff side of the member's "Requests & registrations" on the Me screen.
// Without onViewAll it is the full list ("All requests").
export const PersonRequestsSummary: React.FC<RequestsProps> = ({ personId, canViewRequests, canViewRegistrations, onViewAll, title: titleProp }) => {
  const hasId = !UniqueIdHelper.isMissing(personId);
  const requests = useQuery<RequestEvent[]>({ queryKey: ["/events/requests/person/" + personId, "ContentApi"], enabled: hasId && canViewRequests });
  const registrations = useQuery<PersonRegistration[]>({ queryKey: ["/registrations/person/" + personId, "ContentApi"], enabled: hasId && canViewRegistrations });
  // #1748: rejection reasons live only in the requester's decision notifications, which the Api shows
  // to Messaging Admins. Without that permission, or if the load fails, the list shows as before.
  const canViewReasons = useMemo(() => UserHelper.checkAccess({ api: "MessagingApi", contentType: "Messaging", action: "Admin" }), []);
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const notifications = useQuery<DecisionNotification[]>({
    queryKey: ["/notifications/" + churchId + "/person/" + personId, "MessagingApi"],
    enabled: hasId && canViewRequests && canViewReasons && !!churchId,
    retry: false
  });
  const title = titleProp ?? Locale.label("people.personNavigation.requests", "Requests & registrations");

  const rows = useMemo(() => {
    const list: RequestRow[] = [];
    const notes = Array.isArray(notifications.data) ? notifications.data : [];
    const rejected = Locale.label("calendars.approvals.rejected");
    (canViewRequests ? requests.data || [] : []).forEach((e, i) => {
      const places = (e.bookings || []).map((b) => b.roomName || b.resourceName).filter(Boolean).join(", ");
      const [status, tone] = requestStatus(e.approvalStatus);
      const reasons: string[] = [];
      const eventReason = e.approvalStatus === "rejected" ? reasonFor(notes, "event", e.id) : undefined;
      if (eventReason) reasons.push(`${rejected}: ${eventReason}`);
      (e.bookings || []).forEach((b) => {
        const bookingReason = b.status === "rejected" ? reasonFor(notes, "eventBooking", b.id) : undefined;
        if (!bookingReason) return;
        const name = b.roomName || b.resourceName;
        reasons.push(name ? `${name} ${rejected.toLowerCase()}: ${bookingReason}` : `${rejected}: ${bookingReason}`);
      });
      list.push({
        key: "req-" + (e.id || i),
        day: toDay(e.bookings?.[0]?.requestedDate || e.start),
        title: e.title || "—",
        requestId: e.id,
        description: e.description?.trim() || undefined,
        detail: Locale.label("people.personRecord.eventRequest", "Event request") + (places ? " · " + places : ""),
        reasons,
        status,
        tone
      });
    });
    (canViewRegistrations ? registrations.data || [] : []).forEach((r, i) => {
      const [status, tone] = registrationStatus(r.status);
      const count = r.members?.length || 0;
      list.push({
        key: "reg-" + (r.id || i),
        day: toDay(r.registeredDate || r.event?.start),
        title: r.event?.title || "—",
        detail: count > 1
          ? Locale.label("people.personRecord.registrationPeople", "Registration · {count} people").replace("{count}", String(count))
          : Locale.label("people.personRecord.registration", "Registration"),
        status,
        tone
      });
    });
    return list.sort((a, b) => (b.day?.getTime() || 0) - (a.day?.getTime() || 0));
  }, [canViewRequests, canViewRegistrations, requests.data, registrations.data, notifications.data]);

  const isLoading = (canViewRequests && requests.isLoading) || (canViewRegistrations && registrations.isLoading);
  const isError = (canViewRequests && requests.isError) || (canViewRegistrations && registrations.isError);
  const refetch = () => {
    if (canViewRequests) requests.refetch();
    if (canViewRegistrations) registrations.refetch();
  };
  const allVerb = onViewAll ? <ViewAll label={Locale.label("people.personRecord.allRequests", "All requests")} onClick={onViewAll} testId="person-requests-all" /> : null;

  const body = () => {
    if (isLoading) return <Loading size="sm" />;
    if (isError) return <LoadError what={title.toLowerCase()} onRetry={refetch} />;
    if (rows.length === 0) return <Muted>{Locale.label("people.personRecord.noRequests", "No requests or registrations yet.")}</Muted>;
    const shown = onViewAll ? rows.slice(0, 5) : rows;
    return (
      <Stack spacing={1.5}>
        <Box sx={tableScrollSx} role="region" aria-label={title} tabIndex={0}>
          <Table size="small" sx={plainTableSx} data-testid="person-requests-table">
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("donation.page.date")}</TableCell>
                <TableCell>{Locale.label("calendars.approvals.event")}</TableCell>
                <TableCell align="right">{Locale.label("people.personRecord.status", "Status")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((row) => (
                <TableRow key={row.key}>
                  <TableCell>{row.day ? pretty(row.day) : "—"}</TableCell>
                  <TableCell>
                    <Typography variant="body2">{row.title}</Typography>
                    {row.description && <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }} data-testid={`person-request-description-${row.requestId}`}>{row.description}</Typography>}
                    <Typography variant="body2" color="text.secondary">{row.detail}</Typography>
                    {row.reasons?.map((reason, idx) => (
                      <Typography key={idx} variant="body2" color="error" sx={{ whiteSpace: "pre-line" }} data-testid={`person-request-reason-${row.requestId}`}>{reason}</Typography>
                    ))}
                  </TableCell>
                  <TableCell align="right"><StatusBadge tone={row.tone}>{row.status}</StatusBadge></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        {allVerb && (
          <VerbRow>
            {rows.length > shown.length && <span>{Locale.label("people.personRecord.showingLatest", "showing latest {count}").replace("{count}", String(shown.length))}</span>}
            {allVerb}
          </VerbRow>
        )}
      </Stack>
    );
  };

  return <Section id="person-requests-heading" title={title} testId="person-requests-section">{body()}</Section>;
};

interface TasksProps { personId: string; onViewAll?: () => void; title?: string }

// Tasks about this person (open and closed, workflow cards included); the Api returns them newest first.
export const PersonTasksSummary: React.FC<TasksProps> = ({ personId, onViewAll, title: titleProp }) => {
  const tasks = useQuery<TaskInterface[]>({ queryKey: ["/tasks/person/" + personId, "DoingApi"], enabled: !UniqueIdHelper.isMissing(personId) });
  const title = titleProp ?? Locale.label("people.personNavigation.tasks", "Tasks");
  const rows = tasks.data || [];
  const allVerb = onViewAll ? <ViewAll label={Locale.label("people.personRecord.allTasks", "All tasks")} onClick={onViewAll} testId="person-tasks-all" /> : null;

  const body = () => {
    if (tasks.isLoading) return <Loading size="sm" />;
    if (tasks.isError) return <LoadError what={title.toLowerCase()} onRetry={() => tasks.refetch()} />;
    if (rows.length === 0) return <Muted>{Locale.label("people.personRecord.noTasks", "No tasks yet.")}</Muted>;
    const shown = onViewAll ? rows.slice(0, 3) : rows;
    return (
      <Stack spacing={1.5}>
        <Box sx={tableScrollSx} role="region" aria-label={title} tabIndex={0}>
          <Table size="small" sx={plainTableSx} data-testid="person-tasks-table">
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("donation.page.date")}</TableCell>
                <TableCell>{Locale.label("people.personRecord.task", "Task")}</TableCell>
                <TableCell align="right">{Locale.label("people.personRecord.status", "Status")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((t) => {
                const day = toDay(t.dateCreated);
                const detail = [t.assignedToLabel, t.workflowId ? Locale.label("people.personRecord.workflow", "Workflow") : ""].filter(Boolean).join(" · ");
                return (
                  <TableRow key={t.id} data-testid="person-task-row">
                    <TableCell>{day ? pretty(day) : "—"}</TableCell>
                    <TableCell>
                      <Link component={RouterLink} to={"/serving/tasks/" + t.id} variant="body2">{t.title || "—"}</Link>
                      {detail && <Typography variant="body2" color="text.secondary">{detail}</Typography>}
                    </TableCell>
                    <TableCell align="right"><StatusBadge tone={t.status === "Open" ? "warning" : "success"}>{taskStatusLabel(t.status)}</StatusBadge></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Box>
        {allVerb && (
          <VerbRow>
            {rows.length > shown.length && <span>{Locale.label("people.personRecord.showingLatest", "showing latest {count}").replace("{count}", String(shown.length))}</span>}
            {allVerb}
          </VerbRow>
        )}
      </Stack>
    );
  };

  return <Section id="person-tasks-heading" title={title} testId="person-tasks-section">{body()}</Section>;
};

interface DeliveryFailure { attemptTime?: string; deliveryMethod?: string; deliveryAddress?: string; errorMessage?: string }

const channelLabel = (method?: string) => {
  switch (method) {
    case "email": return Locale.label("people.deliveryProblems.email", "Email");
    case "sesBounce": return Locale.label("people.deliveryProblems.bounce", "Email bounced");
    case "sesComplaint": return Locale.label("people.deliveryProblems.complaint", "Marked as spam");
    case "sms": return Locale.label("people.deliveryProblems.sms", "Text");
    case "push": return Locale.label("people.deliveryProblems.push", "App notification");
    default: return method || "";
  }
};

// Shown only to People editors and only when something failed; the Api returns no message content.
export const PersonDeliveryProblemsSummary: React.FC<{ personId: string; title?: string }> = ({ personId, title: titleProp }) => {
  const failures = useQuery<DeliveryFailure[]>({
    queryKey: [`/deliverylogs/person/${personId}/failures`, "MessagingApi"],
    enabled: !UniqueIdHelper.isMissing(personId)
  });
  const theme = useTheme();
  const narrow = useMediaQuery(theme.breakpoints.down("md"));
  const [showAll, setShowAll] = React.useState(false);
  React.useEffect(() => { setShowAll(false); }, [personId]);
  const list = failures.data || [];
  if (list.length === 0) return null;
  // The Api returns newest first, so the head of the list is the most recent failures.
  const shown = showAll ? list : list.slice(0, 3);
  const moreRow = list.length > shown.length && (
    <VerbRow>
      <span>{Locale.label("people.personRecord.showingLatest", "showing latest {count}").replace("{count}", String(shown.length))}</span>
      <ViewAll label={Locale.label("people.deliveryProblems.all", "All problems")} onClick={() => setShowAll(true)} testId="person-delivery-problems-all" />
    </VerbRow>
  );
  const title = titleProp ?? Locale.label("people.deliveryProblems.title", "Delivery problems");
  const when = (f: DeliveryFailure) => (f.attemptTime ? DateHelper.prettyDateTime(new Date(f.attemptTime)) : "");
  // A push address is a device token, which means nothing to staff.
  const address = (f: DeliveryFailure) => (f.deliveryMethod === "push" ? "" : f.deliveryAddress);

  // On a phone a four-column table leaves the error a few characters wide, so stack each failure instead.
  if (narrow) {
    return (
      <Section id="person-delivery-problems-heading" title={title} testId="person-delivery-problems-section">
        <Stack spacing={1.5}>
          <Stack divider={<Divider flexItem />} spacing={1}>
            {shown.map((f, i) => (
              <Box key={i} data-testid="person-delivery-problem">
                <Typography variant="body2" color="text.secondary">{[when(f), channelLabel(f.deliveryMethod)].filter(Boolean).join(" · ")}</Typography>
                {address(f) && <Typography variant="body2" sx={{ overflowWrap: "break-word" }}>{address(f)}</Typography>}
                <Typography variant="body2" sx={{ overflowWrap: "break-word" }}>{f.errorMessage}</Typography>
              </Box>
            ))}
          </Stack>
          {moreRow}
        </Stack>
      </Section>
    );
  }

  return (
    <Section id="person-delivery-problems-heading" title={title} testId="person-delivery-problems-section">
      <Stack spacing={1.5}>
        <Box sx={tableScrollSx}>
          <Table size="small" sx={plainTableSx}>
            <TableHead>
              <TableRow>
                <TableCell>{Locale.label("people.deliveryProblems.date", "Date")}</TableCell>
                <TableCell>{Locale.label("people.deliveryProblems.channel", "Channel")}</TableCell>
                <TableCell>{Locale.label("people.deliveryProblems.address", "Address")}</TableCell>
                <TableCell>{Locale.label("people.deliveryProblems.error", "Error")}</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((f, i) => (
                <TableRow key={i} data-testid="person-delivery-problem">
                  <TableCell sx={{ whiteSpace: "nowrap" }}>{when(f)}</TableCell>
                  <TableCell>{channelLabel(f.deliveryMethod)}</TableCell>
                  <TableCell sx={{ overflowWrap: "break-word" }}>{address(f)}</TableCell>
                  <TableCell sx={{ overflowWrap: "break-word" }}>{f.errorMessage}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
        {moreRow}
      </Stack>
    </Section>
  );
};
