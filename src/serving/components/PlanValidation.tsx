import React, { useEffect } from "react";
import { CardWithHeader } from "../../components/ui";
import { Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button } from "@mui/material";
import { ApiHelper, ArrayHelper, CommonEnvironmentHelper, DateHelper, Locale, type PersonInterface, UserHelper } from "@churchapps/apphelper";
import { type AssignmentInterface, type BlockoutDateInterface, type PositionInterface, type TimeInterface } from "@churchapps/helpers";
import { type PlanInterface, type SchedulingPreferenceInterface } from "../../helpers";
import { useConfirmDelete } from "../../hooks";
import { type CreateNotificationRequest } from "../types";

interface Props {
  plan: PlanInterface;
  positions: PositionInterface[];
  assignments: AssignmentInterface[];
  people: PersonInterface[];
  times: TimeInterface[];
  blockoutDates: BlockoutDateInterface[];
  canEdit: boolean;
  onUpdate: () => void;
  /** "summary": one line of conflicts + un-notified volunteers linking to the team page (unfilled counts are shown elsewhere). */
  variant?: "panel" | "summary";
}

const servesTime = (t: TimeInterface, categoryName?: string) => !!categoryName && (t?.teams || "").split(",").includes(categoryName);

export const PlanValidation = (props: Props) => {
  const [notificationError, setNotificationError] = React.useState<string | null>(null);
  const [errors, setErrors] = React.useState<JSX.Element[]>([]);
  const [conflictCount, setConflictCount] = React.useState(0);
  const { canEdit } = props;
  const [plans, setPlans] = React.useState<PlanInterface[]>([]);
  const [planTimeConflicts, setPlanTimeConflicts] = React.useState<{ time: TimeInterface; overlapingTimes: TimeInterface[] }[]>([]);
  const [externalPositions, setExternalPositions] = React.useState<PositionInterface[]>();
  const [externalAssignments, setExternalAssignments] = React.useState<AssignmentInterface[]>();
  const [preferences, setPreferences] = React.useState<SchedulingPreferenceInterface[]>([]);
  const [monthCounts, setMonthCounts] = React.useState<{ personId: string; count: number }[]>([]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const validateBlockout = (issues: JSX.Element[]) => {
    const conflicts: { person: PersonInterface; blockout: BlockoutDateInterface }[] = [];
    props.people.forEach((person) => {
      const assignments: AssignmentInterface[] = ArrayHelper.getAll(props.assignments, "personId", person.id);
      const positionIds = ArrayHelper.getIds(assignments, "positionId");
      const positions: PositionInterface[] = ArrayHelper.getAllArray(props.positions, "id", positionIds);

      const times: TimeInterface[] = [];
      positions.forEach((p) => {
        const posTimes = props.times.filter((t) => servesTime(t, p.categoryName));
        times.push(...posTimes);
      });

      const blockouts: BlockoutDateInterface[] = ArrayHelper.getAll(props.blockoutDates, "personId", person.id);
      blockouts.forEach((b) => {
        // Blockouts are calendar dates; read them as local days so a US browser doesn't shift them back.
        const start = DateHelper.toDate(b.startDate || 0);
        start.setHours(0, 0, 0, 0);
        const end = DateHelper.toDate(b.endDate || 0);
        end.setHours(23, 59, 59, 999);
        let conflict = false;
        times.forEach((t) => {
          if (start < new Date(t.endTime || 0) && end > new Date(t.startTime || 0)) conflict = true;
        });
        if (conflict) conflicts.push({ person, blockout: b });
      });
    });

    conflicts.forEach((c) => {
      issues.push(
        <>
          <b>{c.person?.name?.display || Locale.label("person.unknown")}:</b> {Locale.label("plans.planValidation.blockCon")} {DateHelper.prettyDate(DateHelper.toDate(c.blockout.startDate || 0))} {Locale.label("plans.planValidation.to")}{" "}
          {DateHelper.prettyDate(DateHelper.toDate(c.blockout.endDate || 0))}.
        </>
      );
    });
  };

  const validatePoisitionsFilled = (issues: JSX.Element[]) => {
    props.positions.forEach((p) => {
      const assignments = props.assignments.filter((a) => a.positionId === p.id);
      if (assignments.length < (p.count || 0)) {
        const needed = (p.count || 0) - assignments.length;
        issues.push(
          <>
            <b>{p.name}:</b> {needed} {Locale.label("plans.planValidation.more")} {needed === 1 ? Locale.label("plans.planValidation.person") : Locale.label("plans.planValidation.ppl")}{" "}
            {Locale.label("plans.planValidation.needed")}
          </>
        );
      }
    });
  };

  const checkPersonTimeConflicts = (person: PersonInterface, issues: JSX.Element[]) => {
    const assignments = props.assignments.filter((a) => a.personId === person.id);
    const duties: { position: PositionInterface; times: TimeInterface[] }[] = [];
    assignments.forEach((a) => {
      const position = props.positions.find((p) => p.id === a.positionId);
      if (position) {
        const posTimes = props.times.filter((t) => servesTime(t, position.categoryName));
        duties.push({ position, times: posTimes });
      }
    });

    for (let i = 0; i < duties.length; i++) {
      for (let j = i + 1; j < duties.length; j++) {
        const a = duties[i];
        const b = duties[j];
        a.times.forEach((at) => {
          b.times.forEach((bt) => {
            if (new Date(at.startTime || 0) < new Date(bt.endTime || 0) && new Date(at.endTime || 0) > new Date(bt.startTime || 0)) {
              issues.push(
                <>
                  <b>{person?.name?.display || Locale.label("person.unknown")}:</b> {Locale.label("plans.planValidation.timeCon")} {a.position.name} {Locale.label("plans.planValidation.and")} {b.position.name}{" "}
                  {Locale.label("plans.planValidation.during")} {at.displayName}.
                </>
              );
            }
          });
        });
      }
    }
  };

  const checkPlanTimeConflicts = (person: PersonInterface, issues: JSX.Element[]) => {
    if (props.assignments.length > 0) {
      const assignments = externalAssignments?.filter((ea) => ea.personId === person.id);
      const duties: { position: PositionInterface }[] = [];
      assignments?.forEach((a) => {
        const position = externalPositions?.find((p) => p.id === a.positionId);
        if (position) duties.push({ position });
      });

      for (let i = 0; i < duties.length; i++) {
        const a = duties[i];
        const plan = plans.find((p) => p.id === a.position.planId);
        planTimeConflicts.forEach((tc) => {
          const filtered = tc.overlapingTimes.filter((ot) => a.position.planId === ot.planId && servesTime(ot, a.position.categoryName));
          if (filtered.length > 0) {
            issues.push(
              <>
                <hr />
                <b
                  style={{
                    display: "flex",
                    justifyContent: "center",
                    alignItems: "center",
                    fontStyle: "italic"
                  }}>
                  {plan?.name} {Locale.label("plans.planValidation.cons")}
                </b>
              </>
            );
            filtered.forEach((f) => {
              issues.push(
                <>
                  <b>{person?.name?.display || Locale.label("person.unknown")}:</b> {Locale.label("plans.planValidation.timeCon2")} {a.position.name} {Locale.label("plans.planValidation.between")} {tc.time.displayName}{" "}
                  {Locale.label("plans.planValidation.and")} {f.displayName}
                </>
              );
            });
          }
        });
      }
    }
  };

  const validateTimeConflicts = (issues: JSX.Element[]) => {
    props.people.forEach((person) => {
      checkPersonTimeConflicts(person, issues);
      checkPlanTimeConflicts(person, issues);
    });
  };

  const matchesPreferredTime = (preferredTimes: string) => {
    const tokens = (preferredTimes || "").split(",").map((t) => t.trim().toLowerCase()).filter((t) => t.length > 0);
    if (tokens.length === 0 || props.times.length === 0) return null;
    const candidates: string[] = [];
    props.times.forEach((t) => {
      if (t.displayName) candidates.push(t.displayName.toLowerCase());
      if (t.startTime) {
        const d = new Date(t.startTime);
        const h24 = d.getHours();
        const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
        const mm = d.getMinutes().toString().padStart(2, "0");
        const ampm = h24 < 12 ? "am" : "pm";
        candidates.push(`${h12}:${mm}`, `${h12}:${mm} ${ampm}`, `${h12}:${mm}${ampm}`, `${h24.toString().padStart(2, "0")}:${mm}`);
      }
    });
    return tokens.some((token) => candidates.some((c) => c.includes(token)));
  };

  const validatePreferences = (issues: JSX.Element[]) => {
    const assignedPeople = props.people.filter((person) => props.assignments.some((a) => a.personId === person.id && a.status !== "Declined"));
    assignedPeople.forEach((person) => {
      const pref = preferences.find((p) => p.personId === person.id);
      if (!pref) return;
      const name = person?.name?.display || Locale.label("person.unknown");
      const count = monthCounts.find((c) => c.personId === person.id)?.count || 0;
      if (pref.maxPerMonth && count > pref.maxPerMonth) {
        issues.push(
          <>
            <b>{name}:</b> {Locale.label("plans.planValidation.overMaxPerMonth") || "is scheduled"} {count} {Locale.label("plans.planValidation.timesThisMonth") || "times this month, over their preferred max of"} {pref.maxPerMonth}.
          </>
        );
      }
      if (matchesPreferredTime(pref.preferredTimes || "") === false) {
        issues.push(
          <>
            <b>{name}:</b> {Locale.label("plans.planValidation.prefTimeMismatch") || "prefers serving at"} {pref.preferredTimes}.
          </>
        );
      }
      if (pref.householdScheduling === "apart") {
        const partners = assignedPeople.filter((other) => other.id !== person.id && other.householdId && other.householdId === person.householdId);
        partners.forEach((other) => {
          issues.push(
            <>
              <b>{name}:</b> {Locale.label("plans.planValidation.householdApart") || "prefers not to serve the same day as"} {other?.name?.display || Locale.label("person.unknown")}.
            </>
          );
        });
      }
    });
  };

  const validate = () => {
    const result: JSX.Element[] = [];
    validatePoisitionsFilled(result);
    const unfilled = result.length;
    validateTimeConflicts(result);
    validateBlockout(result);
    validatePreferences(result);
    setErrors(result);
    setConflictCount(result.length - unfilled);
    return result.length === 0;
  };

  const loadPreferenceData = () => {
    const personIds = ArrayHelper.getUniqueValues(props.assignments, "personId").filter((id) => id);
    if (personIds.length === 0) {
      setPreferences([]);
      setMonthCounts([]);
      return;
    }
    ApiHelper.get("/schedulingPreferences/people?ids=" + personIds.join(","), "DoingApi").then((data: SchedulingPreferenceInterface[]) => setPreferences(data || []));
    if (props.plan?.serviceDate) {
      ApiHelper.get("/assignments/monthCounts?date=" + new Date(props.plan.serviceDate).toISOString().split("T")[0], "DoingApi").then((data: { personId: string; count: number }[]) => setMonthCounts(data || []));
    }
  };

  const clearExternal = () => {
    setPlans([]);
    setPlanTimeConflicts([]);
    setExternalAssignments([]);
    setExternalPositions([]);
  };

  const getAll = async () => {
    // Only the times around this plan: a church's whole history can be too large for one response.
    const starts = props.times.map((t) => new Date(t.startTime || 0).getTime());
    const ends = props.times.map((t) => new Date(t.endTime || 0).getTime());
    if (props.assignments.length > 0 && props.times.length > 0) {
      const range = `startDate=${new Date(Math.min(...starts)).toISOString()}&endDate=${new Date(Math.max(...ends)).toISOString()}`;
      const data = await ApiHelper.get(`/times/all?${range}`, "DoingApi");
      if (!data?.length) clearExternal();
      else {
        let filteredTimes: TimeInterface[] = [];
        let timeConflicts: { time: TimeInterface; overlapingTimes: TimeInterface[] }[] = [];
        for (const t of props.times) {
          const overlapingTimes = data.filter((d: TimeInterface) => new Date(d.startTime || 0) < new Date(t.endTime || 0) && new Date(d.endTime || 0) > new Date(t.startTime || 0));
          const removedcurrentPlan = overlapingTimes.filter((ot: TimeInterface) => ot.planId !== props.plan.id);
          // ponytail: dedupe across loop iterations before accumulating
          filteredTimes = [...filteredTimes, ...removedcurrentPlan.filter((c: TimeInterface) => !filteredTimes.includes(c))];
          timeConflicts = [...timeConflicts, { time: t, overlapingTimes: [...removedcurrentPlan] }];
        }
        setPlanTimeConflicts(timeConflicts);
        if (filteredTimes.length > 0) {
          const planIds = ArrayHelper.getIds(filteredTimes, "planId");
          const allPlans: PlanInterface[] = await ApiHelper.get("/plans/ids?ids=" + planIds.join(","), "DoingApi");
          setPlans(allPlans);
          const allPositions: PositionInterface[] = await ApiHelper.get("/positions/plan/ids?planIds=" + planIds, "DoingApi");
          setExternalPositions(allPositions);
          const allAssignments: AssignmentInterface[] = await ApiHelper.get("/assignments/plan/ids?planIds=" + planIds, "DoingApi");
          setExternalAssignments(allAssignments);
        } else {
          setPlans([]);
          setExternalAssignments([]);
          setExternalPositions([]);
        }
      }
    } else clearExternal();
  };

  useEffect(() => {
    validate();
  }, [externalPositions, externalAssignments]);

  useEffect(() => {
    getAll();
    loadPreferenceData();
    validate();
  }, [props.assignments, props.positions, props.people]);

  useEffect(() => {
    validate();
  }, [preferences, monthCounts]);

  const getErrorList = () => {
    if (errors.length === 0) return <p>{Locale.label("plans.planValidation.valPlan")}</p>;
    else {
      const lines = errors.map((e, i) => <li key={i}>{e}</li>);
      return <ul>{lines}</ul>;
    }
  };

  const getPendingNotifications = () => {
    const pending: AssignmentInterface[] = [];
    props.assignments.forEach((a) => {
      if (!a.notified && (!props.plan.confirmationWorkflowId || a.status === "Unconfirmed")) pending.push(a);
    });
    return pending;
  };

  // Only people whose request went out are marked notified, so anyone missed stays pending for the next try.
  const sendNotifications = async (pending: AssignmentInterface[]) => {
    const failed: AssignmentInterface[] = [];
    const sent: AssignmentInterface[] = [];
    await Promise.all(pending.map(async (a) => {
      const position: PositionInterface | null = ArrayHelper.getOne(props.positions, "id", a.positionId);
      const data: CreateNotificationRequest = {
        peopleIds: [a.personId],
        contentType: "assignment",
        contentId: props.plan.id,
        message: Locale.label("plans.planValidation.volReq") + props.plan.name + (position?.name ? " - " + position.name : "") + "." + Locale.label("plans.planValidation.pleaseConfirm"),
        link: CommonEnvironmentHelper.B1Root.replace("{key}", UserHelper.currentUserChurch.church.subDomain || "") + "/mobile/plans/" + props.plan.id
      };
      try {
        await ApiHelper.post("/notifications/create", data, "MessagingApi");
        sent.push({ ...a, notified: new Date() });
      } catch {
        failed.push(a);
      }
    }));
    if (failed.length > 0) {
      const names = ArrayHelper.getUniqueValues(failed, "personId").map((id: string) => ArrayHelper.getOne(props.people, "id", id)?.name?.display || Locale.label("person.unknown"));
      setNotificationError(Locale.label("plans.planValidation.notifyFailed", "Could not notify {names}. Check that your role can send notifications, then try again.").replace("{names}", names.join(", ")));
    }
    if (sent.length > 0) {
      try {
        await ApiHelper.post("/assignments", sent, "DoingApi");
      } catch {
        setNotificationError(Locale.label("plans.planValidation.notifySaveFailed", "The requests were sent, but the plan could not be updated to show it. Volunteers may still be listed as not notified."));
      }
    }
  };

  const notifying = React.useRef(false);
  const notify = () => {
    if (notifying.current) return;
    notifying.current = true;
    setNotificationError(null);
    if (props.plan.confirmationWorkflowId) {
      ApiHelper.post("/plans/" + props.plan.id + "/issueRequests", {}, "DoingApi")
        .then(props.onUpdate)
        .catch(() => setNotificationError(Locale.label("plans.confirmation.issueError", "Requests could not be issued. Check that the selected workflow is active and the plan is published, then try again.")))
        .finally(() => { notifying.current = false; });
      return;
    }
    sendNotifications(getPendingNotifications()).then(props.onUpdate).finally(() => { notifying.current = false; });
  };

  const publish = () => {
    const plan: PlanInterface = { ...props.plan, prepared: false };
    ApiHelper.post("/plans", [plan], "DoingApi").then(() => {
      const pending = getPendingNotifications();
      if (pending.length > 0) notify();
      else props.onUpdate();
    }).catch(() => setNotificationError(Locale.label("plans.planValidation.publishFailed", "The plan could not be published. Please try again.")));
  };

  const handlePublishClick = async () => {
    const pending = getPendingNotifications();
    const message = pending.length > 0
      ? Locale.label("plans.planValidation.publishNotifyConfirm").replace("{count}", pending.length.toString())
      : Locale.label("plans.planValidation.publishConfirm");
    const confirmed = await confirm(message, {
      title: Locale.label("plans.planValidation.publishConfirmTitle"),
      confirmLabel: Locale.label("plans.planValidation.publishConfirmLabel"),
      destructive: false
    });
    if (confirmed) publish();
  };

  const getNotificationLink = () => {
    if (!canEdit) return null;

    const pending = getPendingNotifications();

    if (props.plan?.prepared) {
      return (
        <>
          <p>{Locale.label("plans.planValidation.penciledIn") || "Penciled in — volunteers can't see these assignments yet."}</p>
          <Button variant="contained" fullWidth onClick={handlePublishClick} data-testid="publish-plan-button">
            {pending.length > 0
              ? (Locale.label("plans.planValidation.publishNotify") || "Publish & Notify") + " " + pending.length + " " + Locale.label("plans.planValidation.vol")
              : Locale.label("plans.planValidation.publish") || "Publish Plan"}
          </Button>
        </>
      );
    }

    if (pending.length === 0) return props.assignments.some((a) => a.personId) ? <p>{Locale.label("plans.planValidation.volNotif")}</p> : null;
    else {
      return (
        <p>
          <button type="button" onClick={notify} style={{ background: "none", border: 0, padding: 0, color: "var(--link)", cursor: "pointer" }}>
            {Locale.label("plans.planValidation.notify")} {pending.length} {Locale.label("plans.planValidation.vol")}
          </button>
        </p>
      );
    }
  };

  if (props.variant === "summary") {
    const pendingCount = canEdit ? getPendingNotifications().filter((a) => a.personId).length : 0;
    const parts: string[] = [];
    if (conflictCount > 0) parts.push(Locale.label(conflictCount === 1 ? "plans.planValidation.conflictCountOne" : "plans.planValidation.conflictCount", conflictCount === 1 ? "1 conflict" : "{count} conflicts").replace("{count}", String(conflictCount)));
    if (pendingCount > 0) parts.push(Locale.label("plans.planValidation.notNotifiedCount", "{count} not notified").replace("{count}", String(pendingCount)));
    if (parts.length === 0) return null;
    return (
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 1, mt: 2, px: 1.5, py: 1, borderRadius: "var(--b1-radius-control)", bgcolor: "var(--b1-warning-bg)", typography: "body2" }} data-testid="plan-attention">
        <Box component="span" sx={{ color: "var(--b1-warning)", fontWeight: 600 }}>{parts.join(" · ")}</Box>
        <Box component={RouterLink} to={"/serving/plans/" + props.plan.id + "/team"} sx={{ ml: "auto", color: "var(--link)" }} data-testid="plan-attention-link">
          {Locale.label("plans.planValidation.review", "Review")} →
        </Box>
      </Box>
    );
  }

  return (
    <>
      {ConfirmDialogElement}
      <CardWithHeader title={Locale.label("plans.planValidation.val")}>
        {notificationError && <Alert severity="error">{notificationError}</Alert>}
        {props.plan?.confirmationWorkflowId && <Alert severity="info" sx={{ mb: 2 }}>{Locale.label("plans.confirmation.enabled", "New requests use the confirmation workflow. App alerts stay enabled. Follow-ups stop when each request is accepted or declined.")}</Alert>}
        {getErrorList()}
        {getNotificationLink()}
      </CardWithHeader>
    </>
  );
};
