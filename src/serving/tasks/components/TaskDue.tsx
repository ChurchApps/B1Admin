import React from "react";
import { Stack } from "@mui/material";
import { type TaskInterface } from "@churchapps/helpers";
import { DateHelper, Locale } from "@churchapps/apphelper";
import { StatusBadge } from "../../../components/ui";
import { isOverdue } from "../taskDue";

export const TaskDue: React.FC<{ task: TaskInterface }> = ({ task }) => {
  if (!task.dueDate) return null;
  return (
    <Stack component="span" direction="row" spacing={1} alignItems="center" sx={{ display: "inline-flex", whiteSpace: "nowrap" }}>
      <span>{DateHelper.prettyDate(DateHelper.toDate(task.dueDate))}</span>
      {isOverdue(task) && <StatusBadge tone="danger" data-testid={"task-overdue-" + task.id}>{Locale.label("tasks.workflowCard.overdue")}</StatusBadge>}
    </Stack>
  );
};
