import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, Link, Stack, Typography } from "@mui/material";
import { DateHelper, Loading, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { type EventInterface, type GroupInterface, type GroupJoinRequestInterface, type GroupMemberInterface } from "@churchapps/helpers";
import { RecordHeading, TextAction, VerbRow, filterChipSx } from "../../components/ui";
import { useContentConversation } from "../../components/ContentNotes";
import { PersonNotesSummary } from "../../people/components/PersonSummaries";
import { canRecordAttendance } from "../../helpers";
import { CustomBlocks, useSectionLayout, type SlotContext } from "../../customizations";

interface SessionRow {
  id?: string;
  sessionDate?: string;
  displayName?: string;
}

interface GroupHealthData {
  memberCount: number;
  joins90: number;
  leaves90: number;
}

interface LinkedForm {
  id: string;
  name: string;
  description?: string;
  open: boolean;
}

interface Props {
  group: GroupInterface;
  onView: (view: string) => void;
  onEnableAttendance: () => void;
  /** Refetch the group after a customization block saves. */
  onSaved?: () => void;
}

const PREVIEW_COUNT = 6;

const prettyDate = (d?: string | Date) => {
  if (!d) return "";
  const date = typeof d === "string" ? DateHelper.toDate(d) : d;
  return Number.isNaN(date.getTime()) ? "" : DateHelper.prettyDate(date);
};

const Section = ({ id, title, children, testId }: { id: string; title: string; children: React.ReactNode; testId?: string }) => (
  <Box component="section" aria-labelledby={id} data-testid={testId}>
    <RecordHeading id={id} label={title} />
    {children}
  </Box>
);

const Muted = ({ children }: { children: React.ReactNode }) => <Typography variant="body1" color="text.secondary">{children}</Typography>;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

// Default slice of the group record: one quiet summary per area, each with an "All …" verb into its slice.
// "forms" isn't a registry section, so manifests can't target it; it keeps its place among the others.
const PLATE_SECTIONS = ["members", "sessions", "calendar", "forms", "notes", "health"];

export const GroupPlate = ({ group, onView, onEnableAttendance, onSaved }: Props) => {
  const isStandard = (group?.tags?.indexOf("standard") ?? -1) > -1;
  const canViewMembers = UserHelper.checkAccess(Permissions.membershipApi.groupMembers.view);
  const canOpenProfile = UserHelper.checkAccess(Permissions.membershipApi.people.view);
  const canSeeRoster = canViewMembers || canRecordAttendance();
  const canEditGroup = UserHelper.checkAccess(Permissions.membershipApi.groups.edit);
  const trackAttendance = !!group?.trackAttendance;
  const layout = useSectionLayout("group.overview", PLATE_SECTIONS);
  const slotContext = React.useMemo<SlotContext>(() => ({ entityType: "group", entityId: group?.id, record: group, onSaved }), [group, onSaved]);

  const members = useQuery<GroupMemberInterface[]>({
    queryKey: [`/groupmembers?groupId=${group?.id}`, "MembershipApi"],
    enabled: !!group?.id
  });
  const canViewNotes = !!members.data?.some((m) => m.leader && m.personId === UserHelper.person?.id);
  const noteConversations = useContentConversation("groupNote", canViewNotes ? group?.id : undefined);

  const isFormsAdmin = UserHelper.checkAccess(Permissions.membershipApi.forms.admin);
  const linkedForms = useQuery<LinkedForm[]>({
    queryKey: [`/forms/group/${group?.id}`, "MembershipApi"],
    enabled: !!group?.id && (canViewNotes || isFormsAdmin)
  });

  const pending = useQuery<GroupJoinRequestInterface[]>({
    queryKey: [`/groupjoinrequests/group/${group?.id}`, "MembershipApi"],
    enabled: !!group?.id && canViewMembers
  });

  const sessions = useQuery<SessionRow[]>({
    queryKey: [`/sessions?groupId=${group?.id}`, "AttendanceApi"],
    enabled: !!group?.id && isStandard && trackAttendance
  });

  const events = useQuery<EventInterface[]>({
    queryKey: [`/events/group/${group?.id}`, "ContentApi"],
    enabled: !!group?.id && isStandard
  });

  const health = useQuery<GroupHealthData>({
    queryKey: [`/groups/${group?.id}/health`, "MembershipApi"],
    enabled: !!group?.id && isStandard && canViewMembers
  });

  const people = members.data || [];
  const leaders = people.filter((m) => m.leader);
  const pendingCount = (pending.data || []).length;

  const sessionRows = [...(sessions.data || [])].sort((a, b) => {
    const da = a.sessionDate ? new Date(a.sessionDate).getTime() : 0;
    const db = b.sessionDate ? new Date(b.sessionDate).getTime() : 0;
    return db - da;
  });
  const latestSession = sessionRows[0];

  const now = Date.now();
  const allEvents = (events.data || []).filter((e) => e.start);
  const upcoming = allEvents.filter((e) => new Date(e.start!).getTime() >= now).sort((a, b) => new Date(a.start!).getTime() - new Date(b.start!).getTime());
  const nextEvent = upcoming[0] || [...allEvents].sort((a, b) => new Date(b.start!).getTime() - new Date(a.start!).getTime())[0];

  const allMembers = <TextAction small onClick={() => onView("members")} data-testid="group-all-members">{Locale.label("groups.groupRecord.allMembers", "All members")}</TextAction>;
  const allSessions = <TextAction small onClick={() => onView("sessions")} data-testid="group-all-sessions">{Locale.label("groups.groupRecord.allSessions", "All sessions")}</TextAction>;
  const allEventsVerb = <TextAction small onClick={() => onView("calendar")} data-testid="group-all-events">{Locale.label("groups.groupRecord.allEvents", "All events")}</TextAction>;
  const healthVerb = <TextAction small onClick={() => onView("health")} data-testid="group-see-health">{Locale.label("groups.groupRecord.seeHealth", "See health")}</TextAction>;

  const membersBody = () => {
    if (members.isLoading) return <Loading size="sm" />;
    if (people.length === 0) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("groups.groupRecord.noMembers", "No members yet.")}</Muted>
          <VerbRow>{allMembers}</VerbRow>
        </Stack>
      );
    }
    return (
      <Stack spacing={1.5}>
        <Box component="ul" aria-label={Locale.label("groups.groupNavigation.members")} sx={{ display: "flex", flexWrap: "wrap", gap: 1, listStyle: "none", m: 0, p: 0 }}>
          {people.slice(0, PREVIEW_COUNT).map((m) => {
            const nameSx = { ...filterChipSx(false), display: "inline-flex", alignItems: "center", gap: 0.75, minHeight: { xs: 36, md: 36 } };
            const nameText = (
              <>
                {m.person?.name?.display || Locale.label("groups.groupMembers.unknown")}
                {m.leader && <Typography component="span" variant="caption" color="text.secondary">{Locale.label("groups.groupMembers.leader")}</Typography>}
              </>
            );
            return (
              <Box component="li" key={m.id}>
                {canOpenProfile ? (
                  <Link component={RouterLink} to={"/people/" + m.personId} underline="none" sx={nameSx}>{nameText}</Link>
                ) : (
                  <Box sx={nameSx}>{nameText}</Box>
                )}
              </Box>
            );
          })}
        </Box>
        <VerbRow>
          <span>{plural(people.length, Locale.label("groups.groupMembers.member"), Locale.label("groups.groupMembers.members"))}</span>
          {leaders.length > 0 && <span>{plural(leaders.length, Locale.label("groups.groupMembers.leaderLower"), Locale.label("groups.groupMembers.leadersLower"))}</span>}
          {pendingCount > 0 && <span>{Locale.label("groups.groupRecord.pendingCount", "{count} pending").replace("{count}", String(pendingCount))}</span>}
          {allMembers}
        </VerbRow>
      </Stack>
    );
  };

  const sessionsBody = () => {
    if (!trackAttendance) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("groups.sessionsDisabled.description")}</Muted>
          <VerbRow>
            {canEditGroup && <TextAction small onClick={onEnableAttendance} data-testid="enable-attendance-button">{Locale.label("groups.sessionsDisabled.enable")}</TextAction>}
            {allSessions}
          </VerbRow>
        </Stack>
      );
    }
    if (sessions.isLoading) return <Loading size="sm" />;
    if (!latestSession) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("groups.groupRecord.noSessions", "No sessions yet.")}</Muted>
          <VerbRow>{allSessions}</VerbRow>
        </Stack>
      );
    }
    return (
      <Stack spacing={1}>
        <Typography variant="body1">
          {Locale.label("groups.groupRecord.latestSession", "Latest {date}").replace("{date}", prettyDate(latestSession.sessionDate) || latestSession.displayName || "")}
        </Typography>
        <VerbRow>
          <span>{sessionRows.length === 1 ? Locale.label("groups.groupRecord.sessionCountOne", "1 session") : Locale.label("groups.groupRecord.sessionCount", "{count} sessions").replace("{count}", String(sessionRows.length))}</span>
          {allSessions}
        </VerbRow>
      </Stack>
    );
  };

  const calendarBody = () => {
    if (events.isLoading) return <Loading size="sm" />;
    if (!nextEvent) {
      return (
        <Stack spacing={1}>
          <Muted>{Locale.label("groups.groupCalendar.noEvents")}</Muted>
          <VerbRow>{allEventsVerb}</VerbRow>
        </Stack>
      );
    }
    const isUpcoming = new Date(nextEvent.start!).getTime() >= now;
    return (
      <Stack spacing={1}>
        <Typography variant="body1">{nextEvent.title}</Typography>
        <VerbRow>
          <span>
            {(isUpcoming ? Locale.label("groups.groupRecord.nextEvent", "Next") : Locale.label("groups.groupRecord.lastEvent", "Last")) + " "}
            {new Date(nextEvent.start!).toLocaleString(DateHelper.locale, { dateStyle: "medium", timeStyle: "short" })}
          </span>
          {allEventsVerb}
        </VerbRow>
      </Stack>
    );
  };

  const formRows = linkedForms.data || [];

  const formsBody = () => (
    <Stack spacing={1}>
      {formRows.map((f) => (
        <Box key={f.id} sx={{ display: "flex", alignItems: "baseline", gap: 1 }} data-testid={`group-linked-form-${f.id}`}>
          {isFormsAdmin ? (
            <Link component={RouterLink} to={"/forms/" + f.id} variant="body1">{f.name}</Link>
          ) : (
            <Typography variant="body1">{f.name}</Typography>
          )}
          <Typography component="span" variant="caption" color="text.secondary">
            {f.open ? Locale.label("groups.groupRecord.formOpen", "Open") : Locale.label("groups.groupRecord.formClosed", "Closed")}
          </Typography>
        </Box>
      ))}
      <VerbRow>
        <span>{plural(formRows.length, Locale.label("groups.groupRecord.formCountOne", "form"), Locale.label("groups.groupRecord.formCount", "forms"))}</span>
        {isFormsAdmin && <TextAction small component={RouterLink} to="/forms" data-testid="group-all-forms">{Locale.label("groups.groupRecord.allForms", "All forms")}</TextAction>}
      </VerbRow>
    </Stack>
  );

  const healthBody = () => {
    if (health.isLoading) return <Loading size="sm" />;
    if (!health.data) return <VerbRow>{healthVerb}</VerbRow>;
    return (
      <VerbRow>
        <span>
          {Locale.label("groups.groupRecord.healthSummary", "{members} members · {joined} joined · {left} left in 90 days")
            .replace("{members}", String(health.data.memberCount))
            .replace("{joined}", String(health.data.joins90))
            .replace("{left}", String(health.data.leaves90))}
        </span>
        {healthVerb}
      </VerbRow>
    );
  };

  const builtIn: Record<string, React.ReactNode> = {
    members: (
      <Section id="group-plate-members" title={layout.label("members", Locale.label("groups.groupNavigation.members"))} testId="group-plate-members">
        {canSeeRoster ? membersBody() : <VerbRow>{allMembers}</VerbRow>}
      </Section>
    ),
    sessions: isStandard && (
      <Section id="group-plate-sessions" title={layout.label("sessions", Locale.label("groups.groupNavigation.sessions"))} testId="group-plate-sessions">
        {sessionsBody()}
      </Section>
    ),
    calendar: isStandard && (
      <Section id="group-plate-calendar" title={layout.label("calendar", Locale.label("groups.groupNavigation.calendar"))} testId="group-plate-calendar">
        {calendarBody()}
      </Section>
    ),
    forms: formRows.length > 0 && (
      <Section id="group-plate-forms" title={Locale.label("groups.groupNavigation.forms", "Linked forms")} testId="group-plate-forms">
        {formsBody()}
      </Section>
    ),
    notes: canViewNotes && (
      <Section id="group-plate-notes" title={layout.label("notes", Locale.label("groups.groupNavigation.notes", "Leader notes"))} testId="group-plate-notes">
        <PersonNotesSummary conversationId={noteConversations.data?.[0]?.id || ""} onViewAll={() => onView("notes")} />
      </Section>
    ),
    health: isStandard && canViewMembers && (
      <Section id="group-plate-health" title={layout.label("health", Locale.label("groups.groupNavigation.health"))} testId="group-plate-health">
        {healthBody()}
      </Section>
    )
  };

  return (
    <>
      {layout.sections.map((s) => (s.custom && s.block
        ? (
          <Box key={s.id} component="section" data-testid={`group-plate-${s.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}>
            <CustomBlocks screenId="group.overview" blocks={[s.block]} context={slotContext} />
          </Box>
        )
        : <React.Fragment key={s.id}>{builtIn[s.id]}</React.Fragment>))}
    </>
  );
};
