import React, { memo, useCallback, useMemo } from "react";
import { Box, Link as MuiLink, Stack, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel, Tooltip, Typography } from "@mui/material";
import { PillTabs, ResultsBar, StatusBadge, tableScrollSx } from "../../../components/ui";
import { type GroupMemberInterface, type TaskInterface } from "@churchapps/helpers";
import { ApiHelper, ArrayHelper, DateHelper, Locale, UserHelper, Loading } from "@churchapps/apphelper";
import { Link } from "react-router-dom";
import { NewTask, TaskPartyLink } from "./";
import UserContext from "../../../UserContext";
import { useQuery } from "@tanstack/react-query";
import { newestFirst } from "../taskOrder";
import { soonestDueFirst } from "../taskDue";
import { TaskDue } from "./TaskDue";
import { canViewWorkflows } from "../workflows/permissions";
import { useSortableData } from "../../../hooks/useSortableData";
import { CustomCell, TableColumnsButton, useTableCustomization } from "../../../customizations";
import { taskStatusLabel } from "../../../helpers/enumLabels";

interface Props {
  status: string;
  onStatusChange: (status: string) => void;
  /** The page's Add Task button opens the inline form at the bottom. */
  adding: boolean;
  onAddClose: () => void;
}

const wideCellSx = { display: { xs: "none", md: "table-cell" } };
const taskId = (t: TaskInterface) => t.id;

export const TaskList = memo((props: Props) => {
  const [tab, setTab] = React.useState("assigned");
  const context = React.useContext(UserContext);

  const tasks = useQuery<TaskInterface[]>({
    queryKey: props.status === "Closed" ? ["/tasks/closed", "DoingApi"] : ["/tasks", "DoingApi"],
    placeholderData: []
  });

  const groupMembers = useQuery<GroupMemberInterface[]>({
    queryKey: ["/groupmembers?personId=" + UserHelper.person?.id, "MembershipApi"],
    enabled: !!UserHelper.person?.id,
    placeholderData: []
  });

  const groupIds = useMemo(() => (groupMembers.data && groupMembers.data.length > 0 ? ArrayHelper.getIds(groupMembers.data, "groupId") : []), [groupMembers.data]);

  const groupTasks = useQuery<TaskInterface[]>({
    queryKey: ["/tasks/loadForGroups", "DoingApi", groupIds, props.status],
    enabled: groupIds.length > 0,
    placeholderData: [],
    queryFn: async () => {
      if (groupIds.length === 0) return [];
      return ApiHelper.post("/tasks/loadForGroups", { groupIds, status: props.status }, "DoingApi");
    }
  });

  // Everyone's open tasks, for people who can view tasks beyond their own.
  const canSeeAll = canViewWorkflows() && props.status === "Open";
  const allOpen = useQuery<TaskInterface[]>({ queryKey: ["/tasks/open", "DoingApi"], enabled: canSeeAll, placeholderData: [] });

  const refetch = useCallback(() => {
    if (canSeeAll) allOpen.refetch();
    tasks.refetch();
    groupMembers.refetch();
    groupTasks.refetch();
  }, [tasks, groupMembers, groupTasks, allOpen, canSeeAll]);

  const assignedToMyGroups = useMemo(() => {
    if (groupIds.length === 0 || !groupTasks.data?.length) return [];
    return [...ArrayHelper.getAllArray(groupTasks.data, "assignedToId", groupIds)].sort(newestFirst);
  }, [groupIds, groupTasks.data]);

  const assignedToMe = useMemo(() => (tasks.data?.length ? [...ArrayHelper.getAll(tasks.data, "assignedToId", context?.person?.id)].sort(newestFirst) : []), [tasks.data, context?.person?.id]);
  const createdByMe = useMemo(() => (tasks.data?.length ? [...ArrayHelper.getAll(tasks.data, "createdById", context?.person?.id)].sort(newestFirst) : []), [tasks.data, context?.person?.id]);

  const allOpenTasks = useMemo(() => [...(allOpen.data || [])].sort(newestFirst), [allOpen.data]);

  const active = tab === "all" && canSeeAll ? allOpenTasks : tab === "groups" ? assignedToMyGroups : tab === "created" ? createdByMe : assignedToMe;

  // Church column customization ("tasks.list"); with none, the columns below are exactly the built-ins in this order.
  const tc = useTableCustomization({
    tableId: "tasks.list",
    builtInColumns: [
      { id: "title", label: Locale.label("tasks.taskList.task", "Task"), bind: "task.title" },
      { id: "associatedWith", label: Locale.label("tasks.taskList.associatedWith"), bind: "task.associatedWithLabel" },
      { id: "assignedTo", label: Locale.label("tasks.taskList.assignedTo"), bind: "task.assignedToLabel" },
      { id: "due", label: Locale.label("tasks.taskPage.due"), bind: "task.dueDate" },
      { id: "opened", label: Locale.label("tasks.taskPage.opened"), bind: "task.dateCreated" },
      { id: "status", label: Locale.label("tasks.taskList.statusColumn", "Status"), bind: "task.status" }
    ],
    rows: active,
    getRowId: taskId
  });
  // Due date and custom columns sort; otherwise the order stays newest first.
  const comparators = useMemo(() => ({ ...tc.comparators, due: soonestDueFirst }), [tc.comparators]);
  const { sorted, sortBy, sortDirection, handleSort } = useSortableData<TaskInterface>(active, tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", comparators);

  if (tasks.isLoading || groupMembers.isLoading) return <Loading />;

  const countLabel = (text: string, count: number) => `${text} ${count}`;

  const headerCells: Record<string, React.ReactNode> = {
    title: <TableCell>{Locale.label("tasks.taskList.task", "Task")}</TableCell>,
    associatedWith: <TableCell sx={wideCellSx}>{Locale.label("tasks.taskList.associatedWith")}</TableCell>,
    assignedTo: <TableCell sx={wideCellSx}>{Locale.label("tasks.taskList.assignedTo")}</TableCell>,
    due: (
      <TableCell sortDirection={sortBy === "due" ? sortDirection : false}>
        <TableSortLabel active={sortBy === "due"} direction={sortBy === "due" ? sortDirection : "asc"} onClick={() => handleSort("due")}>{Locale.label("tasks.taskPage.due")}</TableSortLabel>
      </TableCell>
    ),
    opened: <TableCell sx={wideCellSx}>{Locale.label("tasks.taskPage.opened")}</TableCell>,
    status: <TableCell align="right">{Locale.label("tasks.taskList.statusColumn", "Status")}</TableCell>
  };
  const nativeCellSx: Record<string, object | undefined> = { associatedWith: wideCellSx, assignedTo: wideCellSx, opened: wideCellSx };

  const builtInCell = (id: string, task: TaskInterface): React.ReactNode => {
    switch (id) {
      case "title":
        return (
          <TableCell sx={{ py: 1.5 }}>
            <MuiLink component={Link} to={`/serving/tasks/${task.id}`} underline="hover" sx={{ fontWeight: 600, wordBreak: "break-word" }}>{task.title}</MuiLink>
            <Typography variant="body2" color="text.secondary">#{task.taskNumber}</Typography>
          </TableCell>
        );
      case "associatedWith":
        return <TableCell sx={{ ...wideCellSx, color: "text.secondary" }}><TaskPartyLink type={task.associatedWithType} id={task.associatedWithId} label={task.associatedWithLabel} fallback={Locale.label("tasks.taskList.notSpecified")} testId="task-list-associated" /></TableCell>;
      case "assignedTo":
        return <TableCell sx={{ ...wideCellSx, color: "text.secondary" }}><TaskPartyLink type={task.assignedToType} id={task.assignedToId} label={task.assignedToLabel} fallback={Locale.label("tasks.taskList.unassigned")} testId="task-list-assigned" /></TableCell>;
      case "due":
        return <TableCell sx={{ color: "text.secondary" }}><TaskDue task={task} /></TableCell>;
      case "opened":
        return (
          <TableCell sx={{ ...wideCellSx, color: "text.secondary", whiteSpace: "nowrap" }}>
            <Tooltip title={DateHelper.prettyDateTime(DateHelper.toDateTime(task.dateCreated))}>
              <span>{DateHelper.getDisplayDuration(DateHelper.toDateTime(task.dateCreated))} {Locale.label("tasks.taskPage.ago")}</span>
            </Tooltip>
            <Typography variant="body2" color="text.secondary">{Locale.label("tasks.taskPage.by")} {task.createdByLabel}</Typography>
          </TableCell>
        );
      case "status":
        return <TableCell align="right"><StatusBadge tone={task.status === "Open" ? "warning" : "success"}>{taskStatusLabel(task.status)}</StatusBadge></TableCell>;
      default:
        return <TableCell />;
    }
  };

  const table = active.length === 0
    ? <Typography color="text.secondary">{Locale.label("tasks.taskList.noTasks")}</Typography>
    : (
      <Box sx={tableScrollSx} role="region" aria-label={Locale.label("tasks.taskList.tasks")} tabIndex={0}>
        <Table>
          <TableHead>
            <TableRow>
              {tc.columns.map((c) => {
                const native = headerCells[c.id];
                if (c.builtIn && native && !tc.relabeledIds.has(c.id)) return <React.Fragment key={c.id}>{native}</React.Fragment>;
                const cellSx = c.builtIn ? nativeCellSx[c.id] : undefined;
                if (c.builtIn) return <TableCell key={c.id} sx={cellSx} align={c.align ?? (c.id === "status" ? "right" : undefined)}>{c.label}</TableCell>;
                return (
                  <TableCell key={c.id} align={c.align} sx={{ minWidth: c.width }} sortDirection={sortBy === c.id ? sortDirection : false}>
                    {c.sortable !== false
                      ? <TableSortLabel active={sortBy === c.id} direction={sortBy === c.id ? sortDirection : "asc"} onClick={() => handleSort(c.id)}>{c.label}</TableSortLabel>
                      : c.label}
                  </TableCell>
                );
              })}
              {tc.rowActions.length > 0 && <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>}
            </TableRow>
          </TableHead>
          <TableBody>
            {sorted.map((task) => (
              <TableRow key={task.id} hover>
                {tc.columns.map((c) => (c.builtIn
                  ? <React.Fragment key={c.id}>{builtInCell(c.id, task)}</React.Fragment>
                  : <CustomCell key={c.id} tc={tc} row={task} col={c} />))}
                {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(task)}</TableCell>}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
    );

  const statusPills = (
    <PillTabs
      aria-label={Locale.label("tasks.taskList.status", "Task status")}
      value={props.status === "Open" ? "Open" : "Closed"}
      onChange={(v) => props.onStatusChange(v)}
      options={[
        { value: "Open", label: Locale.label("tasks.taskPage.open"), "data-testid": "show-open-tasks-button" },
        { value: "Closed", label: Locale.label("tasks.taskPage.closed"), "data-testid": "show-closed-tasks-button" }
      ]}
    />
  );

  return (
    <Box data-testid="task-list">
      <Stack spacing={2}>
        <ResultsBar
          end={tc.active
            ? (
              <Stack direction="row" spacing={1} alignItems="center">
                {statusPills}
                <TableColumnsButton tableId="tasks.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} />
              </Stack>
            )
            : statusPills}>
          <PillTabs
            aria-label={Locale.label("tasks.taskList.tasks")}
            value={tab === "all" && !canSeeAll ? "assigned" : tab}
            onChange={setTab}
            options={[
              { value: "assigned", label: countLabel(Locale.label("tasks.taskList.assignMe"), assignedToMe.length), "data-testid": "tasklist-tab-assigned" },
              { value: "groups", label: countLabel(Locale.label("tasks.taskList.assignGroup"), assignedToMyGroups.length), "data-testid": "tasklist-tab-groups" },
              { value: "created", label: countLabel(Locale.label("tasks.taskList.reqMe"), createdByMe.length), "data-testid": "tasklist-tab-created" },
              ...(canSeeAll ? [{ value: "all", label: countLabel(Locale.label("tasks.taskList.allOpen", "All open"), allOpenTasks.length), "data-testid": "tasklist-tab-all" }] : [])
            ]}
          />
        </ResultsBar>
        {table}
      </Stack>
      {props.adding && (
        <Box id="add-task-bar" data-testid="add-task-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3, scrollMarginTop: 24 }}>
          <NewTask onCancel={props.onAddClose} onSave={() => { refetch(); props.onAddClose(); }} />
        </Box>
      )}
    </Box>
  );
});
