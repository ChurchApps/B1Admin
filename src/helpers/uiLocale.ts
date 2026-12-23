import dayjs, { type ConfigType, type Dayjs } from "dayjs";
import "dayjs/locale/nl";
import type { DateLocalizer, DateRange, Formats, Messages } from "react-big-calendar";
import { nlNL } from "@mui/material/locale";
import { nlNL as pickersNlNL } from "@mui/x-date-pickers/locales";
import { Locale } from "@churchapps/apphelper";

// Month and day names and built-in MUI text follow the browser language, like Locale does. dayjs and MUI default to
// English; a language listed here gets its own. Everything returned for English is undefined/empty, so it is unchanged.
const isDutch = () => typeof navigator !== "undefined" && (navigator.language || "").split("-")[0].toLowerCase() === "nl";

/** Region used until the church picks one in settings; undefined keeps DateHelper's en-US. */
export const getDefaultRegion = (): string | undefined => (isDutch() ? "nl-NL" : undefined);

/** dayjs locale name for pickers and calendars; undefined means dayjs's own English. */
export const getDayjsLocale = (): string | undefined => (isDutch() ? "nl" : undefined);

/** Extra createTheme arguments with MUI's built-in text (table paging, autocomplete, pickers). */
export const getMuiLocales = (): object[] => (isDutch() ? [nlNL, pickersNlNL] : []);

/** Formats with the English pattern, or the Dutch one when the browser is Dutch. */
export const formatDayjs = (value: ConfigType | Dayjs, english: string, dutch: string) => (isDutch() ? dayjs(value).locale("nl").format(dutch) : dayjs(value).format(english));

const dutchFormats: Formats = {
  dayFormat: "dd D",
  dayHeaderFormat: "dddd D MMMM",
  dayRangeHeaderFormat: ({ start, end }: DateRange, culture?: string, localizer?: DateLocalizer) => localizer
    ? localizer.format(start, localizer.eq(start, end, "month") ? "D" : "D MMMM", culture) + " – " + localizer.format(end, "D MMMM", culture)
    : "",
  agendaDateFormat: "ddd D MMM"
};

const calendarMessages = (): Messages => ({
  date: Locale.label("calendars.toolbar.date"),
  time: Locale.label("calendars.toolbar.time"),
  event: Locale.label("calendars.toolbar.event"),
  allDay: Locale.label("calendars.toolbar.allDay"),
  week: Locale.label("calendars.toolbar.week"),
  work_week: Locale.label("calendars.toolbar.workWeek"),
  day: Locale.label("calendars.toolbar.day"),
  month: Locale.label("calendars.toolbar.month"),
  previous: Locale.label("calendars.toolbar.back"),
  next: Locale.label("calendars.toolbar.next"),
  yesterday: Locale.label("calendars.toolbar.yesterday"),
  tomorrow: Locale.label("calendars.toolbar.tomorrow"),
  today: Locale.label("calendars.toolbar.today"),
  agenda: Locale.label("calendars.toolbar.agenda"),
  noEventsInRange: Locale.label("calendars.toolbar.noEvents"),
  showMore: (total: number) => Locale.label("calendars.toolbar.showMore").replace("{count}", total.toString())
});

/** react-big-calendar props: its toolbar text, plus day and month names for a non-English browser. */
export const getCalendarLocaleProps = (): { messages: Messages; culture?: string; formats?: Formats } => (isDutch()
  ? { messages: calendarMessages(), culture: "nl", formats: dutchFormats }
  : { messages: calendarMessages() });
