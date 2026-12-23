import { useState, useEffect, useMemo } from "react";
import dayjs from "dayjs";
import { Calendar, dayjsLocalizer } from "react-big-calendar";
import "react-big-calendar/lib/css/react-big-calendar.css";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
  FormControl,
  FormControlLabel,
  InputLabel,
  Select,
  MenuItem,
  RadioGroup,
  Radio,
  Stack,
  Button,
  Alert
} from "@mui/material";
import type { SelectChangeEvent } from "@mui/material/Select";
import useMediaQuery from "@mui/material/useMediaQuery";
import { useTheme } from "@mui/material/styles";
import { Loading, EventHelper, ApiHelper, Locale } from "@churchapps/apphelper";
import { type GroupInterface, type EventInterface } from "@churchapps/helpers";
import { applyWeekStart } from "../../hooks";
import { getCalendarLocaleProps } from "../../helpers/uiLocale";

interface Props {
  churchId: string;
  curatedCalendarId: string;
  firstDayOfWeek?: number;
  onDone?: () => void;
}

export function EditCalendarEventModal(props: Props) {
  const [isLoadingGroups, setIsLoadingGroups] = useState<boolean>(false);
  const [groups, setGroups] = useState<GroupInterface[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>("");
  const [addType, setAddType] = useState<string>("group");
  const [groupEvents, setGroupEvents] = useState<EventInterface[]>([]);
  const [eventIdsList, setEventIdsList] = useState<string[]>([]);

  const localizer = useMemo(() => {
    applyWeekStart(props.firstDayOfWeek);
    return dayjsLocalizer(dayjs);
  }, [props.firstDayOfWeek]);

  const theme = useTheme();
  const fullScreen = useMediaQuery(theme.breakpoints.down(396));

  const loadData = () => {
    setIsLoadingGroups(true);
    ApiHelper.get("/groups/tag/standard", "MembershipApi").then((data: GroupInterface[]) => {
      setGroups(data);
      setIsLoadingGroups(false);
    });
  };

  const getGroupEvents = () => {
    if (selectedGroupId) {
      ApiHelper.get("/events/public/group/" + props.churchId + "/" + selectedGroupId, "ContentApi").then((data: EventInterface[]) => {
        setGroupEvents(data);
      });
    }
  };

  const handleDone = () => {
    setSelectedGroupId("");
    setAddType("group");
    setGroupEvents([]);
    setEventIdsList([]);
    if (props.onDone) props.onDone();
  };

  const handleSave = () => {
    const data: { curatedCalendarId: string; groupId: string; eventIds?: string[] } = { curatedCalendarId: props.curatedCalendarId, groupId: selectedGroupId };
    if (addType === "events" && eventIdsList.length > 0) data.eventIds = eventIdsList;

    ApiHelper.post("/curatedEvents", [data], "ContentApi").then(() => {
      handleDone();
    });
  };

  const handleEventsListChange = (slotInfo: EventInterface) => {
    const selectedEvent = slotInfo.id!;
    const selectedIndex = eventIdsList.indexOf(selectedEvent);
    const list = [...eventIdsList];

    if (selectedIndex === -1) list.push(selectedEvent);
    else list.splice(selectedIndex, 1);

    setEventIdsList(list);
  };

  const selectedEventStyle = (event: EventInterface) => {
    const id = eventIdsList.find((id) => id === event.id);
    const backgroundColor = id ? "var(--b1-success)" : "var(--c1)";
    const borderColor = id ? "white" : "var(--c1)";
    return {
      style: {
        backgroundColor,
        borderColor
      }
    };
  };

  const expandedGroupEvents: EventInterface[] = [];
  const startRange = new Date();
  const endRange = new Date();
  startRange.setFullYear(startRange.getFullYear() - 1);
  endRange.setFullYear(endRange.getFullYear() + 1);

  groupEvents.forEach((event) => {
    const ev = { ...event };
    ev.start = new Date(ev.start!);
    ev.end = new Date(ev.end!);
    if (ev.recurrenceRule) {
      const dates: Date[] = EventHelper.getRange(ev, startRange, endRange);
      dates.forEach((date) => {
        const evt = { ...event };
        const diff = new Date(evt.end!).getTime() - new Date(evt.start!).getTime();
        evt.start = date;
        evt.end = new Date(date.getTime() + diff);
        expandedGroupEvents.push(evt);
      });
    } else {
      expandedGroupEvents.push(ev);
    }
  });

  useEffect(() => {
    getGroupEvents();
  }, [selectedGroupId]);

  useEffect(() => {
    loadData();
  }, []);

  return (
    <Dialog open={true} onClose={handleDone} fullWidth scroll="body" fullScreen={fullScreen}>
      <DialogTitle>{Locale.label("calendars.editEvent.addGroup")}</DialogTitle>
      <DialogContent>
        {isLoadingGroups ? (
          <Loading />
        ) : (
          <>
            {groups?.length > 0 ? (
              <FormControl fullWidth>
                <InputLabel>{Locale.label("calendars.editEvent.selectGroup")}</InputLabel>
                <Select inputProps={{ "aria-label": Locale.label("calendars.editEvent.selectGroup") }}
                  fullWidth
                  label={Locale.label("calendars.editEvent.selectGroup")}
                  value={selectedGroupId}
                  onChange={(e: SelectChangeEvent) => setSelectedGroupId(e.target.value)}
                  data-testid="calendar-group-select"
                >
                  {groups.map((group) => (
                    <MenuItem key={group.id} value={group.id}>
                      {group.name}
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            ) : (
              <Typography>{Locale.label("calendars.calendarEvent.noGroups")}</Typography>
            )}
          </>
        )}
        {selectedGroupId && (
          <FormControl fullWidth>
            <RadioGroup value={addType} onChange={(e) => setAddType(e.target.value)}>
              <Stack direction={{ xs: "column", sm: "row" }}>
                <FormControlLabel control={<Radio size="small" />} value="group" label={Locale.label("calendars.editEvent.addAllEvents")} />
                <FormControlLabel control={<Radio size="small" />} value="events" label={Locale.label("calendars.editEvent.addSpecificEvents")} />
              </Stack>
            </RadioGroup>
          </FormControl>
        )}
        {addType === "events" && groupEvents.length > 0 && (
          <div style={{ marginTop: 11 }}>
            <Typography align="center" fontStyle="italic" marginBottom={3} color="text.secondary">
              {Locale.label("calendars.editEvent.clickToAdd")}
            </Typography>
            <Calendar
              localizer={localizer}
              {...getCalendarLocaleProps()}
              views={["month", "week", "day"]}
              events={expandedGroupEvents}
              startAccessor="start"
              endAccessor="end"
              style={{ height: 500 }}
              onSelectEvent={handleEventsListChange}
              eventPropGetter={selectedEventStyle}
            />
          </div>
        )}
        {addType === "events" && groupEvents.length <= 0 && (
          <div style={{ marginTop: 11 }}>
            <Alert sx={{ align: "center", fontSize: "15px", fontStyle: "italic", marginBottom: "3" }} severity="error">
              {Locale.label("calendars.editEvent.noEventsFound")}
            </Alert>
          </div>
        )}
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={handleDone} data-testid="calendar-edit-cancel-button">
          {Locale.label("calendars.editEvent.cancel")}
        </Button>
        <Button
          variant="contained"
          onClick={handleSave}
          disabled={!selectedGroupId || (addType === "events" && eventIdsList.length === 0)}
          data-testid="calendar-edit-save-button"
        >
          {Locale.label("calendars.editEvent.save")}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
