import React, { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, LinearProgress, Table, TableBody, TableCell, TableContainer, TableRow, Avatar, IconButton, TextField, Tooltip, Typography } from "@mui/material";
import { EventRepeat as EventRepeatIcon, Tune as TuneIcon } from "@mui/icons-material";
import { type AssignmentInterface, type BlockoutDateInterface, type GroupMemberInterface, type PositionInterface } from "@churchapps/helpers";
import { ApiHelper, DateHelper, Locale, PersonHelper } from "@churchapps/apphelper";
import { FormCard, StatusBadge } from "../../components/ui";
import { PersonAdd } from "../../components";
import { useConfirmDelete } from "../../hooks";
import { SchedulingPreferenceEdit } from "./SchedulingPreferenceEdit";
import { UnavailableBadge } from "./UnavailableBadge";
import { findBlockout } from "../helpers/blockoutHelper";

interface SameDayAssignment { personId: string; planName?: string; positionName?: string }
interface PickerContext { lastServed: { personId: string; serviceDate: string }[]; sameDay: SameDayAssignment[] }

interface Props {
  assignment: AssignmentInterface;
  position: PositionInterface;
  peopleNeeded: number;
  updatedFunction: (done: boolean) => void;
  assignedPersonIds?: string[];
  blockoutDates?: BlockoutDateInterface[];
  serviceDate?: Date | string;
}

export const AssignmentEdit = (props: Props) => {
  const [searchText, setSearchText] = React.useState("");
  const [preferencePerson, setPreferencePerson] = React.useState<{ id: string; name: string } | null>(null);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  // Positions without a Volunteer Group can be filled by anyone in the church.
  const useSearch = !props.position?.groupId;

  const handleSave = () => {
    props.updatedFunction(true);
  };

  const handleDelete = async () => {
    if (!(await confirm(Locale.label("plans.assignmentEdit.confirmDelete")))) return;
    ApiHelper.delete("/assignments/" + props.assignment.id, "DoingApi").then(() => props.updatedFunction(true));
  };

  const groupId = props.position?.groupId;
  const positionId = props.position?.id;
  // Availability changes the sort order. Publish both results together so a
  // volunteer cannot move out from under a click when scheduling history arrives.
  const picker = useQuery({
    queryKey: ["assignmentPicker", groupId, positionId, props.assignment?.id],
    enabled: !!groupId,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const [members, context, counts]: [GroupMemberInterface[], PickerContext | null, { personId: string; count: number }[] | null] = await Promise.all([
        ApiHelper.get("/groupmembers?groupId=" + groupId, "MembershipApi"),
        positionId ? ApiHelper.get("/assignments/picker/" + positionId, "DoingApi").catch(() => null) : null,
        props.serviceDate ? ApiHelper.get("/assignments/monthCounts?date=" + new Date(props.serviceDate).toISOString().slice(0, 10), "DoingApi").catch(() => null) : null
      ]);
      return { members, counts, lastServed: context?.lastServed || [], sameDay: context?.sameDay || [] };
    }
  });

  const selectPersonId = (personId: string) => {
    const a = { ...props.assignment } as AssignmentInterface;
    a.personId = personId;
    ApiHelper.post("/assignments", [a], "DoingApi").then(() => {
      props.updatedFunction(props.peopleNeeded <= 1);
    });
  };

  const selectPerson = (gm: GroupMemberInterface) => selectPersonId(gm.personId);

  const getMembers = () => {
    const rows: JSX.Element[] = [];
    const pickerContext = picker.data;
    if (!pickerContext) return rows;
    // Someone already in this position can't fill a second spot in it.
    const assigned = props.assignedPersonIds || [];
    // Blocked-out and already-serving members stay selectable but sort after everyone free,
    // then least recently served first, as auto-schedule ranks them.
    const blockoutFor = (gm: GroupMemberInterface) => findBlockout(props.blockoutDates, gm.personId, props.serviceDate);
    const lastServed = new Map(pickerContext.lastServed.map((l) => [l.personId, DateHelper.toDate(l.serviceDate)]));
    const term = searchText.trim().toLowerCase();
    const available = pickerContext.members.filter((gm) => !assigned.includes(gm.personId))
      .filter((gm) => !term || (gm.person?.name?.display || "").toLowerCase().includes(term))
      .map((gm) => ({
        gm,
        blockout: blockoutFor(gm),
        sameDay: pickerContext.sameDay.filter((s) => s.personId === gm.personId),
        lastServed: lastServed.get(gm.personId)
      }))
      .sort((a, b) => {
        const rank = (r: typeof a) => (r.blockout ? 2 : r.sameDay.length > 0 ? 1 : 0);
        return rank(a) - rank(b) || (a.lastServed?.getTime() || 0) - (b.lastServed?.getTime() || 0);
      });
    if (available.length === 0) {
      rows.push(
        <TableRow key="0">
          <TableCell>{Locale.label("plans.assignmentEdit.noMem")}</TableCell>
        </TableRow>
      );
      return rows;
    }

    for (let i = 0; i < available.length; i++) {
      const { gm, blockout, sameDay, lastServed: served } = available[i];
      const personName = gm.person?.name?.display || Locale.label("person.unknown");
      rows.push(
        <TableRow key={gm.personId}>
          <TableCell>
            <Avatar src={PersonHelper.getPhotoUrl(gm.person!)} sx={{ width: 32, height: 32 }} />
          </TableCell>
          <TableCell style={{ width: "80%" }}>
            <button
              type="button"
              onClick={() => selectPerson(gm)}
              style={{ background: "none", border: 0, padding: 0, color: "var(--link)", cursor: "pointer" }}>
              {personName}
            </button>
            {blockout && <Box component="span" sx={{ ml: 1 }}><UnavailableBadge blockout={blockout} /></Box>}
            {sameDay.length > 0 && (
              <Tooltip title={sameDay.map((s) => [s.positionName, s.planName].filter(Boolean).join(" — ")).join(", ")}>
                <Box component="span" sx={{ ml: 1, display: "inline-flex" }}>
                  <StatusBadge tone="warning" data-testid="serving-that-day-badge">
                    <EventRepeatIcon sx={{ fontSize: 14 }} />
                    {Locale.label("plans.assignmentEdit.servingThatDay", "Serving that day")}
                  </StatusBadge>
                </Box>
              </Tooltip>
            )}
            <Typography variant="caption" component="div" sx={{ color: "var(--text-muted)" }} data-testid={"last-served-" + gm.personId}>
              {served
                ? Locale.label("plans.assignmentEdit.lastServed", "Last served {date}").replace("{date}", DateHelper.prettyDate(served))
                : Locale.label("plans.assignmentEdit.neverServed", "Hasn't served yet")}
              {pickerContext.counts && " · " + Locale.label("plans.assignmentEdit.monthCount").replace("{count}", String(pickerContext.counts.find(c => c.personId === gm.personId)?.count || 0))}
            </Typography>
          </TableCell>
          <TableCell align="right" className="rowActions">
            <Tooltip title={Locale.label("plans.schedulingPreference.title") || "Scheduling Preferences"}>
              <IconButton
                size="small"
                onClick={() => setPreferencePerson({ id: gm.personId, name: personName })}
                aria-label={Locale.label("plans.schedulingPreference.title")}
                data-testid={"preferences-button-" + gm.personId}>
                <TuneIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </TableCell>
        </TableRow>
      );
    }
    return rows;
  };

  useEffect(() => {
    setPreferencePerson(null);
  }, [props.position?.id, props.position?.groupId, props.assignment?.id]);

  return (
    <>
      {ConfirmDialogElement}
      <FormCard
        title={props.assignment?.id ? Locale.label("plans.assignmentEdit.editAssign") : Locale.label("plans.assignmentEdit.assignPos")}
        icon="assignment"
        onSave={handleSave}
        onCancel={() => props.updatedFunction(true)}
        onDelete={props.assignment.id ? handleDelete : undefined}
        saveText={Locale.label("plans.assignmentEdit.done")}>
        {useSearch ? (
          <>
            <Typography variant="body2" sx={{ color: "var(--text-muted)", mb: 1 }}>{Locale.label("plans.assignmentEdit.searchAnyone")}</Typography>
            <PersonAdd
              getPhotoUrl={PersonHelper.getPhotoUrl}
              addFunction={(p) => selectPersonId(p.id!)}
              actionLabel={Locale.label("plans.assignmentEdit.assignPos")}
              filterList={props.assignedPersonIds || []}
            />
          </>
        ) : (
          <>
            <TextField
              fullWidth
              size="small"
              label={Locale.label("plans.assignmentEdit.searchTeam")}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
            {/* The FormCard clips overflow, so a long team scrolls here and Done stays in view. */}
            <TableContainer sx={{ maxHeight: "max(200px, calc(100vh - 380px))" }}>
              {picker.isPending ? <LinearProgress /> : picker.isError ? (
                <Alert severity="error">{Locale.label("dashboard.loadError")}</Alert>
              ) : (
                <Table size="small"><TableBody>{getMembers()}</TableBody></Table>
              )}
            </TableContainer>
          </>
        )}
      </FormCard>
      {preferencePerson && <SchedulingPreferenceEdit personId={preferencePerson?.id} personName={preferencePerson?.name} onClose={() => setPreferencePerson(null)} />}
    </>
  );
};
