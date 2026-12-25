import type { AssignmentInterface, PersonInterface, PositionInterface, TimeInterface } from "@churchapps/helpers";
import type { PlanItemInterface, PlanItemTimeInterface } from "../../helpers";

export function coverage(positions: PositionInterface[], assignments: AssignmentInterface[]) {
  const active: AssignmentInterface[] = [];
  const byPosition = new Map<string | undefined, AssignmentInterface[]>();
  const declinedPositions = new Set<string | undefined>();
  for (const assignment of assignments) {
    const { positionId, status, personId } = assignment;
    if (status === "Declined") {
      declinedPositions.add(positionId);
      continue;
    }
    if (!personId) continue;
    active.push(assignment);
    const group = byPosition.get(positionId);
    if (group) group.push(assignment);
    else byPosition.set(positionId, [assignment]);
  }
  const assigned = (id?: string) => byPosition.get(id) || [];
  const filled = (list: PositionInterface[]) => list.reduce((n, p) => n + Math.min(assigned(p.id).length, p.count || 0), 0);
  return { active, assigned, filled, totalFilled: filled(positions), declinedPositions };
}

export function serviceTimesOnly(times: TimeInterface[]) {
  return times.filter(t => (t.serviceTimeType ?? "service") === "service")
    .sort((a, b) => new Date(a.startTime || 0).getTime() - new Date(b.startTime || 0).getTime());
}

export interface PositionLabel {
  text: string;
  assigned: boolean;
}

export function positionRoster(positions: PositionInterface[], assignments: AssignmentInterface[], people: Pick<PersonInterface, "name" | "id">[]) {
  const positionsByPerson = new Map<string | undefined, Set<string | undefined>>();
  for (const { status, personId, positionId } of assignments) {
    if (status === "Declined") continue;
    const ids = positionsByPerson.get(personId);
    if (ids) ids.add(positionId);
    else positionsByPerson.set(personId, new Set([positionId]));
  }

  const names = new Map<string | undefined, string[]>();
  for (const person of people) {
    const display = person.name?.display || "";
    for (const id of positionsByPerson.get(person.id) || []) {
      const list = names.get(id);
      if (list) list.push(display);
      else names.set(id, [display]);
    }
  }

  const labels: Record<string, PositionLabel> = {};
  for (const { id, name } of positions) {
    if (!id) continue;
    const text = names.get(id)?.filter(Boolean).join(", ");
    labels[id] = { text: text || name || "", assigned: !!text };
  }
  return { labels, names };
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
