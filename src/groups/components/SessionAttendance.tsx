import React, { useCallback, memo, useMemo } from "react";
import { type GroupInterface, type GroupMemberInterface, type PersonInterface, type VisitInterface, type VisitSessionInterface } from "@churchapps/helpers";
import { Link } from "react-router-dom";
import { ApiHelper, ArrayHelper, Loading, Locale, PersonHelper, Permissions, UserHelper } from "@churchapps/apphelper";
import { MarkdownPreviewLight } from "@churchapps/apphelper/markdown";
import { Alert, Avatar, Box, Button, Checkbox, Chip, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, Typography } from "@mui/material";
import { Print as PrintIcon } from "@mui/icons-material";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { CountChip, ExportButton, Surface } from "../../components/ui";
import { SessionStatusDialog } from "./SessionStatusDialog";
import { useCanPrintRoster, type SessionInterface } from "../../helpers";
import { loadPeopleByIds } from "../../helpers/loadPeopleByIds";
import { withBase } from "../../helpers/basePath";
import { canReadGroupAttendance } from "../attendanceAccess";
import { type CheckinDetails, checkinDetailColumns, formatClockTime, visibleCheckinColumns } from "../../attendance/checkinDetails";

// notes is not on the session interfaces yet.
type SessionWithNotes = SessionInterface & { notes?: string };

interface Props {
  group: GroupInterface;
  session: SessionWithNotes | null;
  addedPerson?: PersonInterface;
  addedCallback?: (personId: string) => void;
  onSaved?: () => void;
}

type AttendanceMap = Record<string, boolean>;

// The Api adds the check-in details to each session visit; the shared interface does not list them yet.
type SessionVisit = VisitInterface & CheckinDetails;

const checkinTypeChip = (type?: string) => {
  if (type === "volunteer") return <Chip label={Locale.label("attendance.checkinType.volunteer")} color="info" size="small" variant="outlined" data-testid="checkin-type-chip" />;
  if (type === "guest") return <Chip label={Locale.label("attendance.checkinType.guest")} color="warning" size="small" variant="outlined" data-testid="checkin-type-chip" />;
  return null;
};

// Fall back to the last word of name.display when a payload lacks name.last.
const sortKey = (p?: PersonInterface) => {
  const display = (p?.name?.display || "").trim();
  const last = (p?.name?.last || display.split(" ").pop() || "").toLowerCase();
  const first = (p?.name?.first || display).toLowerCase();
  return `${last}|${first}`;
};

const toDateParam = (date?: Date | string) => {
  if (!date) return "";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().split("T")[0];
};

export const SessionAttendance: React.FC<Props> = memo((props) => {
  const { group, session, addedPerson, addedCallback, onSaved } = props;
  const [members, setMembers] = React.useState<GroupMemberInterface[]>([]);
  const [visitSessions, setVisitSessions] = React.useState<VisitSessionInterface[]>([]);
  const [people, setPeople] = React.useState<PersonInterface[]>([]);
  const [extraPeople, setExtraPeople] = React.useState<PersonInterface[]>([]);
  const [attendance, setAttendance] = React.useState<AttendanceMap>({});
  const [originalAttendance, setOriginalAttendance] = React.useState<AttendanceMap>({});
  const [loadState, setLoadState] = React.useState<"loading" | "ready" | "error">("loading");
  const [saving, setSaving] = React.useState(false);
  const [message, setMessage] = React.useState<{ type: "success" | "error"; text: string } | null>(null);
  const [downloadData, setDownloadData] = React.useState<Record<string, unknown>[]>([]);
  const [checkinTypes, setCheckinTypes] = React.useState<Record<string, string>>({});
  const [checkinDetails, setCheckinDetails] = React.useState<Record<string, CheckinDetails>>({});
  const [showStatus, setShowStatus] = React.useState(false);
  const canPrintRoster = useCanPrintRoster(group?.id);
  const loadSeqRef = React.useRef(0);

  const canEdit = useMemo(() => UserHelper.checkAccess(Permissions.attendanceApi.attendance.edit), []);
  const canOpenProfile = useMemo(() => UserHelper.checkAccess(Permissions.membershipApi.people.view), []);

  React.useEffect(() => {
    if (!group?.id) return;
    let cancelled = false;
    ApiHelper.get("/groupmembers?groupId=" + group.id, "MembershipApi").then((data: GroupMemberInterface[]) => {
      if (!cancelled) setMembers(data || []);
    });
    return () => {
      cancelled = true;
    };
  }, [group?.id]);

  const loadAttendance = useCallback(() => {
    const seq = ++loadSeqRef.current;
    setLoadState("loading");
    setExtraPeople([]);
    setMessage(null);
    setVisitSessions([]);
    setPeople([]);
    setCheckinTypes({});
    setCheckinDetails({});
    setAttendance({});
    setOriginalAttendance({});
    setDownloadData([]);
    if (session?.id && canReadGroupAttendance(group?.id)) {
      // A late CSV response must never be paired with the next session's notes.
      ApiHelper.get("/visitsessions/download/" + session.id, "AttendanceApi").then((data: Record<string, unknown>[]) => {
        if (seq === loadSeqRef.current) setDownloadData(data);
      }).catch(() => undefined);
      ApiHelper.get("/visitsessions?sessionId=" + session.id, "AttendanceApi").then((vs: VisitSessionInterface[]) => {
        if (seq !== loadSeqRef.current) return;
        setVisitSessions(vs);
        const types: Record<string, string> = {};
        const details: Record<string, CheckinDetails> = {};
        const present: AttendanceMap = {};
        vs.forEach((v) => {
          const visit = v.visit as SessionVisit | undefined;
          const personId = visit?.personId;
          if (!personId) return;
          present[personId] = true;
          if (visit.checkinType) types[personId] = visit.checkinType;
          details[personId] = visit;
        });
        setCheckinTypes(types);
        setCheckinDetails(details);
        setAttendance(present);
        setOriginalAttendance(present);
        const peopleIds = ArrayHelper.getUniqueValues(vs, "visit.personId");
        if (peopleIds.length > 0) {
          return loadPeopleByIds(peopleIds, (path) => ApiHelper.get(path, "MembershipApi")).then((data: PersonInterface[]) => {
            if (seq === loadSeqRef.current) setPeople(data);
          });
        }
      }).then(() => {
        if (seq === loadSeqRef.current) setLoadState("ready");
      }).catch(() => {
        if (seq === loadSeqRef.current) setLoadState("error");
      });
    } else {
      setLoadState("ready");
    }
  }, [session?.id, group?.id]);

  React.useEffect(() => {
    loadAttendance();
    return () => { ++loadSeqRef.current; };
  }, [loadAttendance]);

  // Full roster: every group member, plus anyone already marked present or added
  // from the search who isn't a member (visitors).
  const roster = useMemo(() => {
    const byId = new Map<string, PersonInterface>();
    members.forEach((gm) => { if (gm.person?.id) byId.set(gm.person.id, gm.person); });
    const memberIds = new Set(byId.keys());
    [...people, ...extraPeople].forEach((p) => { if (p?.id && !byId.has(p.id)) byId.set(p.id, p); });
    return Array.from(byId.values())
      .map((person) => ({ person, isMember: memberIds.has(person.id!) }))
      .sort((a, b) => sortKey(a.person).localeCompare(sortKey(b.person)));
  }, [members, people, extraPeople]);

  // A person picked from the search is ticked locally; the Save button records it.
  React.useEffect(() => {
    if (!addedPerson?.id || loadState !== "ready" || saving) return;
    const person = addedPerson;
    setExtraPeople((prev) => (prev.some((p) => p.id === person.id) ? prev : [...prev, person]));
    setAttendance((prev) => ({ ...prev, [person.id!]: true }));
    addedCallback?.(person.id!);
  }, [addedPerson, addedCallback, loadState, saving]);

  const toggle = useCallback((personId: string) => {
    setAttendance((prev) => ({ ...prev, [personId]: !prev[personId] }));
  }, []);

  const selectAll = useCallback(() => {
    setAttendance((prev) => {
      const next = { ...prev };
      roster.forEach((r) => { next[r.person.id!] = true; });
      return next;
    });
  }, [roster]);

  const selectNone = useCallback(() => setAttendance({}), []);

  const changes = useMemo(() => {
    const toAdd: string[] = [];
    const toRemove: string[] = [];
    const ids = new Set([...Object.keys(attendance), ...Object.keys(originalAttendance)]);
    ids.forEach((id) => {
      const now = !!attendance[id];
      const was = !!originalAttendance[id];
      if (now && !was) toAdd.push(id);
      else if (!now && was) toRemove.push(id);
    });
    return { toAdd, toRemove };
  }, [attendance, originalAttendance]);

  const hasChanges = changes.toAdd.length > 0 || changes.toRemove.length > 0;
  const presentCount = roster.filter((r) => attendance[r.person.id!]).length;

  // Closing or reloading the tab mid-save would drop whatever hasn't been sent yet.
  React.useEffect(() => {
    if (!saving) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [saving]);

  const handleSave = useCallback(async () => {
    if (!session?.id || loadState !== "ready") return;
    const seq = loadSeqRef.current;
    setSaving(true);
    setMessage(null);
    try {
      // Each change is a different person, so they can all go out at once.
      await Promise.all([
        ...changes.toAdd.map((personId) => {
          const v = { checkinTime: new Date(), personId, visitSessions: [{ sessionId: session.id }] } as VisitInterface;
          return ApiHelper.post("/visitsessions/log", v, "AttendanceApi");
        }),
        ...changes.toRemove.map((personId) => ApiHelper.delete("/visitsessions?sessionId=" + session.id + "&personId=" + personId, "AttendanceApi"))
      ]);
      onSaved?.();
      if (seq !== loadSeqRef.current) return;
      loadAttendance();
      setMessage({ type: "success", text: Locale.label("groups.groupSessions.attendanceSaved") });
    } catch {
      if (seq === loadSeqRef.current) setMessage({ type: "error", text: Locale.label("groups.groupSessions.attendanceSaveFailed") });
    } finally {
      setSaving(false);
    }
  }, [session?.id, changes, loadAttendance, loadState, onSaved]);

  const openRoster = useCallback(
    (query: string) => {
      const date = toDateParam(session?.sessionDate);
      window.open(withBase("/groups/print-roster?" + query + (date ? "&date=" + date : "") + "&autoprint=1"), "_blank");
    },
    [session?.sessionDate]
  );

  const volunteerCount = useMemo(() => Object.values(checkinTypes).filter((t) => t === "volunteer").length, [checkinTypes]);

  const customHeaders = [
    { label: "id", key: "id" },
    { label: "sessionDate", key: "sessionDate" },
    { label: "personName", key: "personName" },
    { label: "status", key: "status" },
    { label: "personId", key: "personId" },
    { label: "visitId", key: "visitId" },
    ...checkinDetailColumns.map((c) => ({ label: c.csvLabel, key: c.key })),
    { label: "checkinType", key: "checkinType" },
    { label: "sessionNotes", key: "sessionNotes" }
  ];

  // Repeat the session's notes on every row so the file stays one flat, sortable table.
  // Clock times read as local times; the date is already in sessionDate.
  const exportData = useMemo(() => (downloadData || []).map((row) => {
    const details = row as CheckinDetails;
    return { ...row, checkinTime: formatClockTime(details.checkinTime), checkoutTime: formatClockTime(details.checkoutTime), sessionNotes: session?.notes || "" };
  }), [downloadData, session]);

  const checkinColumns = useMemo(() => visibleCheckinColumns(Object.values(checkinDetails)), [checkinDetails]);

  if (!session) {
    return (
      <Surface sx={{ textAlign: "center" }}>
        <Typography variant="body1" color="text.secondary">
          {Locale.label("groups.groupSessions.selectSession")}
        </Typography>
      </Surface>
    );
  }

  if (loadState === "loading") return <Loading />;
  if (loadState === "error") {
    return <Alert severity="error" action={<Button onClick={loadAttendance}>{Locale.label("common.retry", "Retry")}</Button>}>
      {Locale.label("groups.groupSessions.attendanceLoadFailed", "Couldn't load attendance.")}
    </Alert>;
  }

  const tableRows = roster.map(({ person, isMember }) => {
    const personId = person.id!;
    const checked = !!attendance[personId];
    return (
      <TableRow key={personId} data-testid="session-roster-row">
        <TableCell padding="checkbox">
          <Checkbox
            checked={checked}
            disabled={!canEdit || saving}
            onChange={() => toggle(personId)}
            inputProps={{ "aria-label": person.name?.display || "" }}
            data-testid={`attendance-checkbox-${personId}`}
          />
        </TableCell>
        <TableCell>
          <Avatar src={PersonHelper.getPhotoUrl(person)} sx={{ width: 40, height: 40 }} />
        </TableCell>
        <TableCell>
          {canOpenProfile ? (
            <Link className="personName" to={"/people/" + personId}>
              {person.name?.display}
            </Link>
          ) : (
            <span className="personName">{person.name?.display}</span>
          )}
        </TableCell>
        <TableCell>
          {checkinTypeChip(checkinTypes[personId])}
          {!isMember && !checkinTypes[personId] && <Chip label={Locale.label("attendance.checkinType.guest")} size="small" variant="outlined" />}
        </TableCell>
        {checkinColumns.map((c) => {
          const value = checkinDetails[personId] ? c.value(checkinDetails[personId]) : "";
          return (
            <TableCell key={c.key} data-testid={`session-${c.key}`} sx={{ whiteSpace: "nowrap" }}>
              {value || <Typography component="span" variant="body2" color="text.disabled">—</Typography>}
            </TableCell>
          );
        })}
      </TableRow>
    );
  });

  return (
    <Surface>
      <Stack direction="row" justifyContent="space-between" alignItems="flex-start" flexWrap="wrap" useFlexGap spacing={1} sx={{ mb: 2 }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
            <Typography variant="h3" component="h2" data-cy="session-present-msg">
              {Locale.label("groups.groupSessions.attFor")} {group.name}
            </Typography>
            {visitSessions.length > 0 && <CountChip count={visitSessions.length} />}
            {volunteerCount > 0 && <Chip label={`${volunteerCount} ${Locale.label("attendance.checkinType.volunteers")}`} color="info" size="small" variant="outlined" data-testid="volunteer-count-chip" />}
          </Stack>
          <Typography variant="body2" color="text.secondary">
            {Locale.label("groups.groupSessions.session")}: {session.displayName}
            {session.serviceTime?.name && ` • ${session.serviceTime.name}`}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
          {canPrintRoster && <AppIconButton label={Locale.label("groups.printRoster.print")} icon={<PrintIcon />} tone="card" onClick={() => openRoster("groupId=" + group.id + (session.serviceTimeId ? "&serviceTimeId=" + session.serviceTimeId : ""))} data-testid="session-print-roster-button" />}
          {session.serviceTimeId && (
            <>
              {UserHelper.checkAccess(Permissions.membershipApi.groupMembers.view) && (
                <Button size="small" onClick={() => openRoster("serviceTimeId=" + session.serviceTimeId)} data-testid="session-print-all-rosters-button">
                  {Locale.label("groups.printRoster.printAll")}
                </Button>
              )}
              <Button size="small" onClick={() => setShowStatus(true)} data-testid="session-attendance-status-button">
                {Locale.label("groups.groupSessions.statusButton")}
              </Button>
            </>
          )}
          {downloadData && downloadData.length > 0 && (
            <ExportButton data={exportData} filename={`${group.name}_visits.csv`} customHeaders={customHeaders} text={Locale.label("groups.groupsPage.export")} />
          )}
        </Stack>
      </Stack>

      {session.notes && (
        <Box sx={{ mb: 2, "& p": { mt: 0, mb: 1 }, "& p:last-child": { mb: 0 } }} data-testid="session-notes">
          <MarkdownPreviewLight value={session.notes} />
        </Box>
      )}

      {roster.length === 0 ? (
        <Typography variant="body2" color="text.secondary" sx={{ textAlign: "center", py: 4 }}>
          {Locale.label("groups.groupSessions.noAttendance")}
        </Typography>
      ) : (
        <>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
            <Typography variant="body2" sx={{ flexGrow: 1 }} data-testid="session-present-count">
              {Locale.label("groups.groupSessions.presentOf").replace("{present}", String(presentCount)).replace("{total}", String(roster.length))}
            </Typography>
            {canEdit && (
              <>
                <Button size="small" onClick={selectAll} disabled={saving} data-testid="attendance-select-all">{Locale.label("groups.groupSessions.selectAll")}</Button>
                <Button size="small" onClick={selectNone} disabled={saving} data-testid="attendance-select-none">{Locale.label("groups.groupSessions.selectNone")}</Button>
              </>
            )}
          </Stack>
          <TableContainer>
            <Table id="groupMemberTable" size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox"><span className="sr-only">{Locale.label("common.select")}</span></TableCell>
                  <TableCell><span className="sr-only">{Locale.label("people.peoplePage.photo")}</span></TableCell>
                  <TableCell>{Locale.label("common.name")}</TableCell>
                  <TableCell>{Locale.label("attendance.checkinType.header")}</TableCell>
                  {checkinColumns.map((c) => <TableCell key={c.key}>{c.label()}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>{tableRows}</TableBody>
            </Table>
          </TableContainer>
        </>
      )}

      {showStatus && session.serviceTimeId && (
        <SessionStatusDialog serviceTimeId={session.serviceTimeId} sessionDate={toDateParam(session.sessionDate)} onClose={() => setShowStatus(false)} />
      )}

      {message && <Alert severity={message.type} sx={{ mt: 2 }} data-testid="attendance-save-message">{message.text}</Alert>}

      {canEdit && roster.length > 0 && (
        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
          <Button variant="contained" onClick={handleSave} disabled={!hasChanges || saving} data-testid="save-attendance-button">
            {saving ? Locale.label("common.saving") : Locale.label("groups.groupSessions.saveAttendance")}
          </Button>
        </Stack>
      )}
    </Surface>
  );
});
