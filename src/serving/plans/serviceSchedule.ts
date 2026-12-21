import type { AssignmentInterface, PositionInterface } from "@churchapps/helpers";
import type { PlanItemInterface, PlanItemTimeInterface } from "../../helpers";

export function coverage(positions: PositionInterface[], assignments: AssignmentInterface[]) {
  const active = assignments.filter(a => a.status !== "Declined" && !!a.personId);
  const assigned = (id?: string) => active.filter(a => a.positionId === id);
  const filled = (list: PositionInterface[]) => list.reduce((n, p) => n + Math.min(assigned(p.id).length, p.count || 0), 0);
  return { active, assigned, filled, totalFilled: filled(positions) };
}

// Resolve a whole service at once. A section exclusion also suppresses nested items.
export function serviceSchedule(items: PlanItemInterface[], rules: PlanItemTimeInterface[], timeId?: string,
  duration: (item: PlanItemInterface) => number = item => item.seconds || 0) {
  const rulesById = new Map(rules.filter(r => timeId && r.timeId === timeId && r.planItemId).map(r => [r.planItemId, r]));
  const excluded = new Set<string>();
  const seconds = new Map<string, number>();
  let estimated = false;
  const visit = (item: PlanItemInterface, hidden = false): number => {
    const skip = hidden || !!rulesById.get(item.id)?.excluded;
    if (skip && item.id) excluded.add(item.id);
    const own = skip || item.itemType === "header" ? 0 : duration(item);
    if (own && !item.seconds) estimated = true;
    const length = own + (item.children || []).reduce((n, c) => n + visit(c, skip), 0);
    if (item.id) seconds.set(item.id, length);
    return length;
  };
  const total = items.reduce((sum, item) => sum + visit(item), 0);
  return { total, estimated, excluded, seconds };
}

export function serviceException(services: { label?: string; schedule: ReturnType<typeof serviceSchedule> }[], id?: string) {
  if (!id || !services.some(t => t.schedule.excluded.has(id))) return undefined;
  return services.filter(t => !t.schedule.excluded.has(id)).map(t => t.label).filter(Boolean).join(", ");
}
