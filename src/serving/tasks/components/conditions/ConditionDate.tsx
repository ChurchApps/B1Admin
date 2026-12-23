import { FormControl, InputLabel, ListSubheader, MenuItem, Select, TextField, type SelectChangeEvent, Stack } from "@mui/material";
import React from "react";
import { Locale } from "@churchapps/apphelper";
import { type ConditionInterface } from "@churchapps/helpers";
import { ConditionHelper } from "../../../../helpers";
import { applyConditionChange } from "./conditionHelpers";
import { AppDatePicker } from "../../../../components";

interface Props {
  condition: ConditionInterface;
  onChange: (condition: ConditionInterface) => void;
}

export const ConditionDate = (props: Props) => {
  const init = () => {
    const c = { ...props.condition };
    if (!c.value) {
      c.value = "";
      c.operator = "=";
      c.fieldData = JSON.stringify({ datePart: "full" });
    }
    c.label = ConditionHelper.getLabel(c);
    props.onChange(c);
  };

  React.useEffect(init, [props.condition.field]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent) => {
    if (e.target.name !== "datePart") {
      props.onChange(applyConditionChange(props.condition, e.target.name, e.target.value));
      return;
    }
    const val = e.target.value;
    const c = { ...props.condition };
    c.fieldData = JSON.stringify({ datePart: val });
    if (val === "dayOfWeek" || val === "month" || val === "dayOfMonth" || val === "years") c.value = "1";
    c.label = ConditionHelper.getLabel(c);
    props.onChange(c);
  };

  const getDateField = () => {
    const label = ConditionHelper.getFieldLabel(props.condition.field || "");
    return (
      <AppDatePicker
        fullWidth

        label={label}
        value={props.condition.value || ""}
        name="value"
        onChange={handleChange}
        variant="outlined"
        InputLabelProps={{ shrink: true }}
      />
    );
  };

  const getNumberField = () => {
    const label = ConditionHelper.getFieldLabel(props.condition.field || "");
    return (
      <TextField
        fullWidth
        type="number"
        label={label}
        value={props.condition.value || ""}
        name="value"
        onChange={handleChange}
        data-testid="condition-number-input"
        aria-label={Locale.label("tasks.conditionDate.numberValueAria")}
        variant="outlined"
      />
    );
  };

  const getDayOfWeek = () => (
    <FormControl fullWidth variant="outlined">
      <InputLabel>{Locale.label("tasks.conditionDate.dayOf")}</InputLabel>
      <Select label={Locale.label("tasks.conditionDate.dayOf")} value={props.condition.value || "1"} name="value" onChange={handleChange} data-testid="day-of-week-select" inputProps={{ "aria-label": Locale.label("tasks.conditionDate.dayOfWeekAria") }}>
        <MenuItem value="1">{Locale.label("tasks.conditionDate.sun")}</MenuItem>
        <MenuItem value="2">{Locale.label("tasks.conditionDate.mon")}</MenuItem>
        <MenuItem value="3">{Locale.label("tasks.conditionDate.tues")}</MenuItem>
        <MenuItem value="4">{Locale.label("tasks.conditionDate.wed")}</MenuItem>
        <MenuItem value="5">{Locale.label("tasks.conditionDate.thurs")}</MenuItem>
        <MenuItem value="6">{Locale.label("tasks.conditionDate.fri")}</MenuItem>
        <MenuItem value="7">{Locale.label("tasks.conditionDate.sat")}</MenuItem>
      </Select>
    </FormControl>
  );

  // "Today" only makes sense on a person's date; the Today's Date field compares against itself.
  const getDayOfMonth = () => (
    <FormControl fullWidth variant="outlined">
      <InputLabel>{Locale.label("tasks.conditionDate.monthDay")}</InputLabel>
      <Select inputProps={{ "aria-label": Locale.label("tasks.conditionDate.monthDay") }}
        label={Locale.label("tasks.conditionDate.monthDay")}
        value={props.condition.value || "1"}
        name="value"
        onChange={handleChange}
        data-testid="day-of-month-select"
      >
        {props.condition.field !== "today" && <ListSubheader>{Locale.label("tasks.conditionDate.relative")}</ListSubheader>}
        {props.condition.field !== "today" && <MenuItem value="{currentDay}">{Locale.label("tasks.conditionDate.today")}</MenuItem>}
        <ListSubheader>{Locale.label("tasks.conditionDate.absolute")}</ListSubheader>
        {Array.from({ length: 31 }, (_, i) => (i + 1).toString()).map((d) => <MenuItem key={d} value={d}>{d}</MenuItem>)}
      </Select>
    </FormControl>
  );

  const getMonth = () => (
    <FormControl fullWidth variant="outlined">
      <InputLabel>{Locale.label("tasks.conditionDate.month")}</InputLabel>
      <Select inputProps={{ "aria-label": Locale.label("tasks.conditionDate.month") }}
        label={Locale.label("tasks.conditionDate.month")}
        value={props.condition.value || "1"}
        name="value"
        onChange={handleChange}
      >
        <ListSubheader>{Locale.label("tasks.conditionDate.absolute")}</ListSubheader>
        <MenuItem value="1">{Locale.label("month.jan")}</MenuItem>
        <MenuItem value="2">{Locale.label("month.feb")}</MenuItem>
        <MenuItem value="3">{Locale.label("month.mar")}</MenuItem>
        <MenuItem value="4">{Locale.label("month.apr")}</MenuItem>
        <MenuItem value="5">{Locale.label("month.may")}</MenuItem>
        <MenuItem value="6">{Locale.label("month.june")}</MenuItem>
        <MenuItem value="7">{Locale.label("month.july")}</MenuItem>
        <MenuItem value="8">{Locale.label("month.aug")}</MenuItem>
        <MenuItem value="9">{Locale.label("month.sep")}</MenuItem>
        <MenuItem value="10">{Locale.label("month.oct")}</MenuItem>
        <MenuItem value="11">{Locale.label("month.nov")}</MenuItem>
        <MenuItem value="12">{Locale.label("month.dec")}</MenuItem>
        <ListSubheader>{Locale.label("tasks.conditionDate.relative")}</ListSubheader>
        <MenuItem value="{previousMonth}">{Locale.label("tasks.conditionDate.prevMonth")}</MenuItem>
        <MenuItem value="{currentMonth}">{Locale.label("tasks.conditionDate.curMonth")}</MenuItem>
        <MenuItem value="{nextMonth}">{Locale.label("tasks.conditionDate.nextMonth")}</MenuItem>
      </Select>
    </FormControl>
  );

  const getField = () => {
    let result = getDateField();
    switch (fieldData?.datePart) {
      case "dayOfWeek": result = getDayOfWeek(); break;
      case "month": result = getMonth(); break;
      case "dayOfMonth": result = getDayOfMonth(); break;
      case "years": result = getNumberField(); break;
    }

    return result;
  };

  const fieldData = props.condition.fieldData ? JSON.parse(props.condition.fieldData) : {};

  return (
    <Stack spacing={2}>
      <FormControl fullWidth variant="outlined">
        <InputLabel>{Locale.label("tasks.conditionDate.datePart")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("tasks.conditionDate.datePart") }} label={Locale.label("tasks.conditionDate.datePart")} value={fieldData.datePart || "full"} name="datePart" onChange={handleChange}>
          <MenuItem value="full">{Locale.label("tasks.conditionDate.dateFull")}</MenuItem>
          <MenuItem value="dayOfWeek">{Locale.label("tasks.conditionDate.weekDay")}</MenuItem>
          <MenuItem value="dayOfMonth">{Locale.label("tasks.conditionDate.monthDay")}</MenuItem>
          <MenuItem value="month">{Locale.label("tasks.conditionDate.month")}</MenuItem>
          <MenuItem value="years">{Locale.label("tasks.conditionDate.yearsE")}</MenuItem>
        </Select>
      </FormControl>
      <FormControl fullWidth variant="outlined">
        <InputLabel>{Locale.label("tasks.conditionDate.op")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("tasks.conditionDate.op") }} label={Locale.label("tasks.conditionDate.op")} value={props.condition.operator || "="} name="operator" onChange={handleChange}>
          <MenuItem value="=">=</MenuItem>
          <MenuItem value=">">&gt;</MenuItem>
          <MenuItem value=">=">&gt;=</MenuItem>
          <MenuItem value="<">&lt;</MenuItem>
          <MenuItem value="<=">&lt;=</MenuItem>
          <MenuItem value="!=">!=</MenuItem>
        </Select>
      </FormControl>
      {getField()}
    </Stack>
  );
};
