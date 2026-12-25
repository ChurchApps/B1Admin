import React from "react";
import { ApiHelper } from "@churchapps/apphelper";
import { loadAssignedPeople, loadPlanAssignments } from "./planTeam";
import {
  type AssignmentInterface,
  type BlockoutDateInterface,
  type PersonInterface,
  type PositionInterface,
  type TimeInterface
} from "@churchapps/helpers";

export interface PlanTeamData {
  positions: PositionInterface[];
  assignments: AssignmentInterface[];
  people: PersonInterface[];
  times: TimeInterface[];
  blockoutDates: BlockoutDateInterface[];
  loaded: boolean;
  failed: boolean;
  reload: () => Promise<void>;
}

// Positions, assignments, people, times and blockouts for one plan: what the overview's team summary, times and validation read.
export function usePlanTeam(planId?: string): PlanTeamData {
  const [positions, setPositions] = React.useState<PositionInterface[]>([]);
  const [assignments, setAssignments] = React.useState<AssignmentInterface[]>([]);
  const [people, setPeople] = React.useState<PersonInterface[]>([]);
  const [times, setTimes] = React.useState<TimeInterface[]>([]);
  const [blockoutDates, setBlockoutDates] = React.useState<BlockoutDateInterface[]>([]);
  const [failed, setFailed] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  const reload = React.useCallback(async () => {
    if (!planId) return;
    try {
      const [team, timesData, blockoutData] = await Promise.all([
        loadPlanAssignments(planId),
        ApiHelper.get("/times/plan/" + planId, "DoingApi"),
        ApiHelper.get("/blockoutDates/upcoming", "DoingApi")
      ]);
      setPositions(team.positions);
      setAssignments(team.assignments);
      setTimes(timesData || []);
      setBlockoutDates(blockoutData || []);
      setPeople(await loadAssignedPeople(team.assignments));
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoaded(true);
    }
  }, [planId]);

  React.useEffect(() => { reload(); }, [reload]);

  return { positions, assignments, people, times, blockoutDates, loaded, failed, reload };
}
