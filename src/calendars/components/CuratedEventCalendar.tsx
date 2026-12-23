import { useState, useMemo } from "react";
import "react-big-calendar/lib/css/react-big-calendar.css";
import dayjs from "dayjs";
import { Calendar, dayjsLocalizer } from "react-big-calendar";
import { Button, Icon, Snackbar, Stack, Menu, MenuItem, Box } from "@mui/material";
import { Add as AddIcon, ArrowDropDown as ArrowDropDownIcon, Link as LinkIcon } from "@mui/icons-material";
import { EventHelper, UserHelper, Locale } from "@churchapps/apphelper";
import { type CuratedEventWithEventInterface } from "@churchapps/helpers";
import { EditCalendarEventModal } from "./EditCalendarEventModal";
import { DisplayCalendarEventModal } from "./DisplayCalendarEventModal";
import { EnvironmentHelper } from "../../helpers/EnvironmentHelper";
import { useFirstDayOfWeek, applyWeekStart } from "../../hooks";
import { getCalendarLocaleProps } from "../../helpers/uiLocale";

interface Props {
  events: CuratedEventWithEventInterface[];
  mode: "view" | "edit";
  curatedCalendarId?: string;
  churchId?: string;
  onRequestRefresh?: () => void;
  "data-testid"?: string;
}

export function CuratedEventCalendar(props: Props) {
  const [open, setOpen] = useState<boolean>(false);
  const [displayCalendarEvent, setDisplayCalendarEvent] = useState<CuratedEventWithEventInterface | null>(null);
  const [showCopy, setShowCopy] = useState<boolean>(false);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const firstDayOfWeek = useFirstDayOfWeek();

  const localizer = useMemo(() => {
    applyWeekStart(firstDayOfWeek);
    return dayjsLocalizer(dayjs);
  }, [firstDayOfWeek]);

  const getIcsUrl = () => {
    const contentApi = EnvironmentHelper.Common.ContentApi;
    return `${contentApi}/events/subscribe?curatedCalendarId=${props.curatedCalendarId}&churchId=${UserHelper.currentUserChurch?.church?.id}`;
  };

  const handleSubscribeClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleCopyIcsLink = () => {
    setShowCopy(true);
    navigator.clipboard.writeText(getIcsUrl());
    handleMenuClose();
  };

  const handleDownloadIcsFile = () => {
    const url = getIcsUrl();
    const link = document.createElement("a");
    link.href = url;
    link.download = "calendar.ics";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    handleMenuClose();
  };

  const handleEventClick = (event: CuratedEventWithEventInterface) => {
    const ev = { ...event };
    setDisplayCalendarEvent(ev);
  };

  const handleDone = () => {
    setOpen(false);
    setDisplayCalendarEvent(null);
    if (props.onRequestRefresh) props.onRequestRefresh();
  };

  const eventStyle = (event: CuratedEventWithEventInterface) => {
    const color = EventHelper.groupColor(event.groupId);
    return color ? { style: { backgroundColor: color, borderColor: color } } : {};
  };

  const expandedEvents: CuratedEventWithEventInterface[] = [];
  const startRange = new Date();
  const endRange = new Date();
  startRange.setFullYear(startRange.getFullYear() - 1);
  endRange.setFullYear(endRange.getFullYear() + 1);

  props.events.forEach((event) => {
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
        expandedEvents.push(evt);
      });
      EventHelper.removeExcludeDates(expandedEvents);
    } else {
      expandedEvents.push(ev);
    }
  });

  return (
    <div data-testid={props["data-testid"]}>
      <Stack className="no-print" direction="row" justifyContent="space-between" alignItems="center" marginBottom="17px" marginTop="12px">
        <div>
          <Button
            startIcon={<LinkIcon />}
            endIcon={<ArrowDropDownIcon />}
            title={Locale.label("calendars.calendar.subscribeTitle")}
            size="small"
            variant="outlined"
            onClick={handleSubscribeClick}
            data-testid="calendar-subscribe-button"
          >
            {Locale.label("calendars.calendar.subscribe")}
          </Button>
          <Menu anchorEl={anchorEl} open={Boolean(anchorEl)} onClose={handleMenuClose} data-testid="calendar-subscribe-menu">
            <MenuItem onClick={handleCopyIcsLink} data-testid="copy-ics-link-option">
              <Icon sx={{ marginRight: 1 }}>content_copy</Icon>
              {Locale.label("calendars.calendar.copyIcsLink")}
            </MenuItem>
            <MenuItem onClick={handleDownloadIcsFile} data-testid="download-ics-file-option">
              <Icon sx={{ marginRight: 1 }}>download</Icon>
              {Locale.label("calendars.calendar.downloadIcsFile")}
            </MenuItem>
          </Menu>
        </div>
        {props.mode === "edit" && (
          <Button size="small" startIcon={<AddIcon />} onClick={() => setOpen(true)} data-testid="calendar-add-event-button">
            {Locale.label("calendars.editEvent.addGroup")}
          </Button>
        )}
      </Stack>
      <Box sx={{
        "& .rbc-btn-group button": { color: (theme) => theme.palette.mode === "dark" ? "text.primary" : "inherit" },
        "& .rbc-btn-group button:hover, & .rbc-btn-group button:focus, & .rbc-btn-group button:active, & .rbc-btn-group button.rbc-active": {
          color: (theme) => theme.palette.mode === "dark" ? `${theme.palette.common.black} !important` : "inherit",
          backgroundColor: (theme) => theme.palette.mode === "dark" ? `${theme.palette.grey[300]} !important` : undefined
        },
        "& .rbc-toolbar-label": { color: (theme) => theme.palette.mode === "dark" ? "text.primary" : "inherit" },
        "& .rbc-off-range-bg": { backgroundColor: (theme) => theme.palette.mode === "dark" ? theme.palette.action.hover : undefined },
        "& .rbc-today": { backgroundColor: (theme) => theme.palette.mode === "dark" ? theme.palette.action.selected : undefined }
      }}>
        <Calendar
          localizer={localizer}
          {...getCalendarLocaleProps()}
          events={expandedEvents}
          startAccessor="start"
          endAccessor="end"
          style={{ height: 500 }}
          onSelectEvent={handleEventClick}
          eventPropGetter={eventStyle}
        />
      </Box>
      {open && props.mode === "edit" && (
        <EditCalendarEventModal onDone={handleDone} churchId={props.churchId || ""} curatedCalendarId={props.curatedCalendarId || ""} firstDayOfWeek={firstDayOfWeek} />
      )}
      {displayCalendarEvent && (
        <DisplayCalendarEventModal event={displayCalendarEvent} curatedCalendarId={props.curatedCalendarId} churchId={props.churchId} mode={props.mode} onDone={handleDone} />
      )}
      <Snackbar
        open={showCopy}
        onClose={() => setShowCopy(false)}
        autoHideDuration={2000}
        message={Locale.label("calendars.calendar.copiedToClipboard")}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        ContentProps={{ sx: { background: "var(--b1-success)" } }}
      />
    </div>
  );
}
