import { useEffect, useState } from "react";
import type { SelectChangeEvent } from "@mui/material";
import { FormControl, InputLabel, Select, MenuItem, TextField } from "@mui/material";
import { ApiHelper, Loading, Locale } from "@churchapps/apphelper";
import type { GroupInterface, CuratedCalendarInterface } from "@churchapps/helpers";

type CalendarAnswers = {
  calendarType?: string;
  calendarId?: string;
  display?: string;
  layout?: string;
  groupBadge?: string;
  tag?: string;
  itemCount?: string | number;
};

interface Props {
  parsedData: CalendarAnswers;
  handleChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement> | SelectChangeEvent<string>) => void;
}

export const CalendarElementEdit = ({ parsedData, handleChange }: Props) => {
  const [calendars, setCalendars] = useState<GroupInterface[] | CuratedCalendarInterface[] | null>(null);

  const loadCalendars = () => {
    const apiCalls = () => {
      if (parsedData.calendarType === "group") ApiHelper.get("/groups/my", "MembershipApi").then((data: GroupInterface[]) => setCalendars(data));
      else ApiHelper.get("/curatedCalendars", "ContentApi").then((data: CuratedCalendarInterface[]) => setCalendars(data));
    };

    if (parsedData.calendarType) apiCalls();
  };

  useEffect(() => { loadCalendars(); }, [parsedData?.calendarType]);

  return (
    <>
      <FormControl fullWidth>
        <InputLabel>{Locale.label("site.calendarElementEdit.select")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("site.calendarElementEdit.select") }} fullWidth size="small" label={Locale.label("site.calendarElementEdit.select")} name="calendarType" onChange={handleChange} value={parsedData.calendarType || ""}>
          <MenuItem value="group">{Locale.label("site.calendarElementEdit.groupCalendar")}</MenuItem>
          <MenuItem value="curated">{Locale.label("site.calendarElementEdit.curatedCalendar")}</MenuItem>
        </Select>
      </FormControl>
      <div style={{ marginTop: 15 }}>
        {parsedData.calendarType && (<>{calendars && calendars.length > 0 ? (<><FormControl fullWidth><InputLabel>{Locale.label("site.calendarElementEdit.selectCalendar")}</InputLabel><Select inputProps={{ "aria-label": Locale.label("site.calendarElementEdit.selectCalendar") }} fullWidth size="small" label={Locale.label("site.calendarElementEdit.selectCalendar")} name="calendarId" onChange={handleChange} value={parsedData.calendarId || ""}>{calendars.map((calendar) => <MenuItem value={calendar.id}>{calendar.name}</MenuItem>)}</Select></FormControl></>) : (<Loading />)}</>)}
      </div>
      <FormControl fullWidth sx={{ mt: 2 }}>
        <InputLabel>{Locale.label("site.calendarElementEdit.display")}</InputLabel>
        <Select inputProps={{ "aria-label": Locale.label("site.calendarElementEdit.display") }} fullWidth size="small" label={Locale.label("site.calendarElementEdit.display")} name="display" onChange={handleChange} value={parsedData.display || "month"} data-testid="calendar-display-select">
          <MenuItem value="month">{Locale.label("site.calendarElementEdit.displayMonth")}</MenuItem>
          <MenuItem value="upcoming">{Locale.label("site.calendarElementEdit.displayUpcoming")}</MenuItem>
        </Select>
      </FormControl>
      {parsedData.display === "upcoming" && (
        <FormControl fullWidth sx={{ mt: 2 }}>
          <InputLabel>{Locale.label("site.calendarElementEdit.layout")}</InputLabel>
          <Select inputProps={{ "aria-label": Locale.label("site.calendarElementEdit.layout") }} fullWidth size="small" label={Locale.label("site.calendarElementEdit.layout")} name="layout" onChange={handleChange} value={parsedData.layout || "grid"} data-testid="calendar-layout-select">
            <MenuItem value="grid">{Locale.label("site.calendarElementEdit.layoutGrid")}</MenuItem>
            <MenuItem value="autoscroll">{Locale.label("site.calendarElementEdit.layoutAutoscroll")}</MenuItem>
          </Select>
        </FormControl>
      )}
      {parsedData.display === "upcoming" && (
        <TextField fullWidth size="small" type="number" sx={{ mt: 2 }} label={Locale.label("site.calendarElementEdit.itemCount")} name="itemCount" value={parsedData.itemCount ?? 12} onChange={handleChange} slotProps={{ htmlInput: { min: 1 } }} data-testid="calendar-item-count-input" />
      )}
      {parsedData.display === "upcoming" && parsedData.calendarType === "curated" && (
        <FormControl fullWidth sx={{ mt: 2 }}>
          <InputLabel>{Locale.label("site.calendarElementEdit.groupBadge")}</InputLabel>
          <Select inputProps={{ "aria-label": Locale.label("site.calendarElementEdit.groupBadge") }} fullWidth size="small" label={Locale.label("site.calendarElementEdit.groupBadge")} name="groupBadge" onChange={handleChange} value={parsedData.groupBadge || "hide"} data-testid="calendar-group-badge-select">
            <MenuItem value="hide">{Locale.label("site.calendarElementEdit.groupBadgeHide")}</MenuItem>
            <MenuItem value="show">{Locale.label("site.calendarElementEdit.groupBadgeShow")}</MenuItem>
          </Select>
        </FormControl>
      )}
      <TextField fullWidth size="small" sx={{ mt: 2 }} label={Locale.label("site.calendarElementEdit.tag")} name="tag" value={parsedData.tag || ""} onChange={handleChange} helperText={Locale.label("site.calendarElementEdit.tagHelp")} data-testid="calendar-tag-input" />
    </>
  );
};
