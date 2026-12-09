import React from "react";
import { Box, Icon } from "@mui/material";
import {
  type PlanInterface,
  type PositionInterface,
  type TimeInterface
} from "@churchapps/helpers";
import {
  ArrayHelper,
  DateHelper,
  Locale
} from "@churchapps/apphelper";
import { RecordHeading, TextAction } from "../../components/ui";
import { TimeEdit } from "./TimeEdit";

interface Props {
  times: TimeInterface[];
  plan: PlanInterface;
  positions: PositionInterface[];
  canEdit: boolean;
  onUpdate: () => void;
}

export const TimeList = (props: Props) => {
  const [time, setTime] = React.useState<TimeInterface | null>(null);
  const { canEdit } = props;
  // Hoisted null-safe view: the compiler emits non-optional guard reads (props.plan.id)
  // for the handleAdd closure deps, which crash while the parent's plan is still null.
  const plan: PlanInterface = props.plan || ({} as PlanInterface);

  const handleAdd = () => {
    // serviceDate is a calendar date sent as midnight UTC; read it as a local date (like PlanEdit does) so the new time
    // is not pre-filled on the day before the plan for users west of Greenwich.
    const planDay = DateHelper.formatHtml5Date(plan.serviceDate || new Date());
    const startTime = DateHelper.toDate(planDay);
    startTime.setHours(9);
    startTime.setMinutes(0);
    const endTime = DateHelper.toDate(planDay);
    endTime.setHours(10);
    endTime.setMinutes(30);

    setTime({
      planId: plan.id,
      displayName: Locale.label("plans.timeList.sunServ"),
      startTime,
      endTime,
      serviceTimeType: "service"
    });
  };

  const handleSelect = (t: TimeInterface) => {
    setTime({ ...t, startTime: new Date(t.startTime || new Date()), endTime: new Date(t.endTime || new Date()) });
  };

  const getAddTimeLink = () => canEdit ? (
    <TextAction small onClick={handleAdd} data-testid="add-time-button">{Locale.label("plans.timeList.addTime", "Add time")}</TextAction>
  ) : null;

  const getRows = () => {
    const result: JSX.Element[] = [];
    props.times.forEach((t, i) => {
      const teamList = t.teams?.split(",") || [];
      const startTime = new Date(t.startTime || new Date());
      //startTime.setMinutes(startTime.getMinutes() - startTime.getTimezoneOffset());
      const endTime = new Date(t.endTime || new Date());
      //endTime.setMinutes(endTime.getMinutes() - endTime.getTimezoneOffset());
      const typeIcon = t.serviceTimeType === "rehearsal" ? "music_note" : t.serviceTimeType === "other" ? "event_note" : "schedule";
      const typeLabel = t.serviceTimeType === "rehearsal"
        ? Locale.label("plans.timeEdit.typeRehearsal")
        : t.serviceTimeType === "other"
          ? Locale.label("plans.timeEdit.typeOther")
          : Locale.label("plans.timeEdit.typeService");
      result.push(
        <tr key={t.id || `time-${i}`}>
          <td style={{ verticalAlign: "top" }}>
            <Icon>{typeIcon}</Icon>
          </td>
          <td style={{ width: "90%" }}>
            {canEdit ? (
              <button
                type="button"
                onClick={() => handleSelect(t)}
                style={{ background: "none", border: 0, padding: 0, color: "var(--b1-primary)", cursor: "pointer" }}>
                {t.displayName}
              </button>
            ) : (
              <span>{t.displayName}</span>
            )}
            <span style={{ marginLeft: 8, fontSize: 11, color: "var(--b1-muted)", textTransform: "uppercase" }}>{typeLabel}</span>
            <div style={{ fontSize: 12 }}>
              {DateHelper.prettyDateTime(startTime)}
              {t.endTime ? " - " + DateHelper.prettyTime(endTime) : ""}
              <br />
              <i style={{ color: "var(--b1-muted)" }}>{teamList.join(", ")}</i>
            </div>
          </td>
        </tr>
      );
    });
    if (props.times.length === 0) {
      result.push(
        <tr key="no-times">
          <td colSpan={2}>{Locale.label("plans.timeList.noTime")}</td>
        </tr>
      );
    }
    return result;
  };

  if (time && canEdit) {
    const categories = ArrayHelper.getUniqueValues(props.positions, "categoryName").sort();
    return (
      <TimeEdit
        time={time}
        categories={categories}
        onUpdate={() => {
          setTime(null);
          props.onUpdate();
        }}
      />
    );
  } else {
    return (
      <Box component="section" data-testid="plan-times">
        <RecordHeading label={Locale.label("plans.timeList.times")}>{getAddTimeLink()}</RecordHeading>
        <table style={{ width: "100%" }}><tbody>{getRows()}</tbody></table>
      </Box>
    );
  }
};
