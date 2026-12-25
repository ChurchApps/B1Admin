import { ApiHelper } from "@churchapps/apphelper";
import type { AssignmentInterface, PersonInterface, PositionInterface } from "@churchapps/helpers";

export async function loadPlanAssignments(planId: string) {
  const [positions, assignments]: [PositionInterface[], AssignmentInterface[]] = await Promise.all([
    ApiHelper.get("/positions/plan/" + planId, "DoingApi"),
    ApiHelper.get("/assignments/plan/" + planId, "DoingApi")
  ]);
  return { positions: positions || [], assignments: assignments || [] };
}

export async function loadAssignedPeople(assignments: AssignmentInterface[]): Promise<PersonInterface[]> {
  const ids = [...new Set(assignments.map(a => a.personId).filter(Boolean))];
  if (!ids.length) return [];
  return (await ApiHelper.get("/people/ids?ids=" + ids.join(","), "MembershipApi")) || [];
}
