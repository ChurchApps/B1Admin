import { GroupBanner, GroupDetailsEdit } from "./components";
import { type GroupInterface, type GroupMemberInterface } from "@churchapps/helpers";
import { Navigate, useParams } from "react-router-dom";
import { GroupMembersTab } from "./components/GroupMembersTab";
import { GroupSessionsTab } from "./components/GroupSessionsTab";
import { GroupCalendarTab } from "./components/GroupCalendarTab";
import { GroupHealthTab } from "./components/GroupHealthTab";
import { GroupPlate } from "./components/GroupPlate";
import { TeamBlockoutsCard } from "./components/TeamBlockoutsCard";
import React from "react";
import { Box, Button, Stack } from "@mui/material";
import { CalendarMonth as AttendanceIcon } from "@mui/icons-material";
import { ApiHelper, UserHelper, Permissions, Locale } from "@churchapps/apphelper";
import { BackVerb, EmptyState, PageContainer, RecordLayout, useRecordView } from "../components/ui";
import { canSeeConfidentialGroups } from "../helpers";
import { useQuery } from "@tanstack/react-query";
import { ContentNotes } from "../components/ContentNotes";
import { CustomBlocks, CustomSlot, useSectionLayout, type SlotContext } from "../customizations";

export const GroupPage = () => {
  const params = useParams();
  // Edit replaces history so Back doesn't reopen a finished form.
  const { view: requestedView, setView } = useRecordView("view", { replace: ["edit"] });

  const group = useQuery<GroupInterface>({
    queryKey: [`/groups/${params.id}`, "MembershipApi"],
    placeholderData: {} as GroupInterface
  });
  const groupData = group.data as GroupInterface;

  const isStandard = (groupData?.tags?.indexOf("standard") ?? -1) > -1;
  const isTeam = (groupData?.tags?.indexOf("team") ?? -1) > -1;
  const canEdit = UserHelper.checkAccess(Permissions.membershipApi.groups.edit);
  const members = useQuery<GroupMemberInterface[]>({ queryKey: [`/groupmembers?groupId=${params.id}`, "MembershipApi"], enabled: !!params.id });
  const canViewNotes = !!members.data?.some((m) => m.leader && m.personId === UserHelper.person?.id);
  const allowedViews: Record<string, boolean> = {
    edit: canEdit && !!groupData?.id,
    members: true,
    notes: canViewNotes && !!groupData?.id,
    sessions: isStandard,
    calendar: isStandard,
    health: isStandard && UserHelper.checkAccess(Permissions.membershipApi.groupMembers.view)
  };
  // Church custom views open at ?view=custom:<id>.
  const { sections, getCustomView } = useSectionLayout("group.overview", ["members", "sessions", "calendar", "notes", "health"]);
  const customView = groupData?.id && requestedView.startsWith("custom:") ? getCustomView(requestedView) : undefined;
  const view = allowedViews[requestedView] || customView ? requestedView : "";
  const refetchGroup = group.refetch;
  const handleSaved = React.useCallback(() => { refetchGroup(); }, [refetchGroup]);
  const slotContext = React.useMemo<SlotContext>(() => ({ entityType: "group", entityId: groupData?.id, record: groupData, onSaved: handleSaved }), [groupData, handleSaved]);

  const enableAttendance = () => {
    ApiHelper.post("/groups", [{ ...groupData, trackAttendance: true }], "MembershipApi").then(() => group.refetch());
  };

  const handleUpdated = () => {
    setView("");
    group.refetch();
  };

  const sessionsSlice = () => {
    if (groupData.id && !groupData.trackAttendance) {
      return (
        <EmptyState
          icon={<AttendanceIcon />}
          title={Locale.label("groups.sessionsDisabled.title")}
          description={Locale.label("groups.sessionsDisabled.description")}
          action={canEdit && (
            <Button variant="contained" onClick={enableAttendance} data-testid="enable-attendance-button">
              {Locale.label("groups.sessionsDisabled.enable")}
            </Button>
          )}
        />
      );
    }
    return <GroupSessionsTab key={"sessions-" + groupData.id} group={groupData} />;
  };

  const back = (
    <Box>
      <BackVerb name={groupData?.name || ""} onClick={() => setView("")} data-testid="group-record-back" />
    </Box>
  );

  // Teams and ministries skip the plate, so their custom overview cards follow the members list.
  const customCards = () => sections.filter((s) => s.custom && s.block).map((s) => (
    <Box key={s.id} component="section" data-testid={`group-plate-${s.id.replace(/[^a-zA-Z0-9_-]/g, "-")}`}>
      <CustomBlocks screenId="group.overview" blocks={[s.block!]} context={slotContext} />
    </Box>
  ));

  const overview = () => {
    if (!groupData?.id) return null;
    // Teams and ministries only have members, so a one-block plate would just be a detour.
    if (isTeam) return <Stack spacing={3}><GroupMembersTab key="members" group={groupData} /><TeamBlockoutsCard group={groupData} />{customCards()}</Stack>;
    if (!isStandard) return <><GroupMembersTab key="members" group={groupData} />{customCards()}</>;
    return <GroupPlate group={groupData} onView={setView} onEnableAttendance={enableAttendance} onSaved={handleSaved} />;
  };

  const slice = () => {
    if (customView) return <>{back}<CustomBlocks key={view} screenId="group.overview" blocks={customView.blocks} context={slotContext} /></>;
    switch (view) {
      case "edit": return <GroupDetailsEdit key={"edit-" + groupData.id} id="groupDetailsBox" group={groupData} updatedFunction={handleUpdated} />;
      case "members": return <>{back}<GroupMembersTab key="members" group={groupData} /></>;
      case "sessions": return <>{back}{sessionsSlice()}</>;
      case "calendar": return <>{back}<GroupCalendarTab key="calendar" group={groupData} /></>;
      case "health": return <>{back}<GroupHealthTab key="health" group={groupData} /></>;
      case "notes": return <>{back}<ContentNotes key="notes" contentType="groupNote" contentId={groupData.id || ""} title={(groupData.name || "") + Locale.label("groups.groupRecord.notesSuffix", " Leader Notes")} /></>;
      default:
        if (!groupData?.id) return null;
        return (
          <>
            <CustomSlot screenId="group.overview" slot="overview.top" context={slotContext} />
            {overview()}
            <CustomSlot screenId="group.overview" slot="overview.bottom" context={slotContext} />
          </>
        );
    }
  };

  const isMember = !!members.data?.some((m) => m.personId === UserHelper.person?.id);
  if (groupData?.confidential && !canSeeConfidentialGroups()) {
    if (!members.isFetched) return null;
    if (!isMember) return <Navigate to="/" replace />;
  }

  return (
    <PageContainer>
      <RecordLayout
        spacing={view ? 3 : 5}
        data-testid="group-record"
        identity={<GroupBanner group={groupData} onEdit={() => setView("edit")} editMode={view === "edit"} onView={setView} onSaved={handleSaved} />}>
        {slice()}
      </RecordLayout>
    </PageContainer>
  );
};
