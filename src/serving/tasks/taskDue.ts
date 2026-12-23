import { type TaskInterface } from "@churchapps/helpers";
import { DateHelper } from "@churchapps/apphelper";

const dueTime = (task: TaskInterface) => (task.dueDate ? DateHelper.toDate(task.dueDate).getTime() : Infinity);

// Soonest due first; tasks without a due date last.
export const soonestDueFirst = (a: TaskInterface, b: TaskInterface) => {
  const x = dueTime(a);
  const y = dueTime(b);
  return x === y ? 0 : x - y;
};

// A due date is a day, so a task is overdue once that day is over.
export const isOverdue = (task: TaskInterface) => {
  if (!task.dueDate || task.status !== "Open") return false;
  return DateHelper.toDate(task.dueDate).setHours(23, 59, 59, 999) < Date.now();
};
