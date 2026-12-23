import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Typography,
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  Box,
  Stack,
  Link as MuiLink,
  LinearProgress,
  Button
} from "@mui/material";
import { Add as AddIcon, HowToReg as RegIcon, CalendarMonth as CalendarIcon } from "@mui/icons-material";
import { ApiHelper, EventHelper, Loading, Locale } from "@churchapps/apphelper";
import { type EventInterface } from "@churchapps/helpers";
import { ErrorState, EmptyState, FilterChip, HeaderPrimaryButton, HeaderTextButton, PageContainer, PageHeader, ResultsBar, SearchField, StatusBadge, Surface, tableScrollSx } from "../components/ui";
import { PermissionDenied } from "../components/PermissionDenied";
import { canEditContent, canOpenRegistrations, REGISTRATIONS_VIEW } from "../helpers/calendarAccess";
import { formatDateSafe } from "../helpers/DateFormatHelper";

export const RegistrationsPage = () => {
  const [events, setEvents] = useState<EventInterface[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [search, setSearch] = useState("");
  const [showPast, setShowPast] = useState(false);

  const loadData = async () => {
    setLoading(true);
    setLoadFailed(false);
    try {
      const [data] = await Promise.all([
        ApiHelper.get("/events/registerable", "ContentApi") as Promise<EventInterface[]>,
        EventHelper.ensureInitialized().catch(() => undefined)
      ]);
      setEvents(data || []);

      const countMap: Record<string, number> = {};
      if (data?.length > 0) {
        await Promise.all(data.map(async (event) => {
          const result = await ApiHelper.get("/registrations/event/" + event.id + "/count?churchId=" + event.churchId, "ContentApi").catch(() => null);
          countMap[event.id || ""] = result?.count || 0;
        }));
      }
      setCounts(countMap);
    } catch {
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);

  if (!canOpenRegistrations()) return <PermissionDenied permissions={[REGISTRATIONS_VIEW]} />;
  const canOpenCalendars = canEditContent();

  const getCapacityDisplay = (event: EventInterface) => {
    const count = counts[event.id || ""] || 0;
    if (!event.capacity) return <Typography variant="body2">{count} {Locale.label("registrations.registrationsPage.peopleRegistered", "people registered")}</Typography>;
    const pct = Math.min((count / event.capacity) * 100, 100);
    return (
      <Box sx={{ minWidth: 120 }}>
        <Typography variant="body2">{count} / {event.capacity} {Locale.label("registrations.registrationsPage.peopleRegistered", "people registered")}</Typography>
        <LinearProgress aria-label={Locale.label("registrations.registrationsPage.registrations")} variant="determinate" value={pct} color={pct >= 100 ? "error" : "primary"} sx={{ mt: 0.5 }} />
      </Box>
    );
  };

  // An event is past once it has ended; upcoming soonest first, past most recent first.
  const now = Date.now();
  const isPast = (e: EventInterface) => {
    if (e.recurrenceRule) {
      // A series stays upcoming while it has another date ahead.
      try { return !EventHelper.getFullRRule(e).after(new Date(now), true); } catch { return false; }
    }
    return new Date(e.end || e.start || 0).getTime() < now;
  };
  const timeOf = (e: EventInterface) => new Date(e.start || 0).getTime();
  const listEvents = events.filter((e) => isPast(e) === showPast).sort((a, b) => (showPast ? timeOf(b) - timeOf(a) : timeOf(a) - timeOf(b)));
  const query = search.trim().toLowerCase();
  const visibleEvents = query ? listEvents.filter((e) => (e.title || "").toLowerCase().includes(query) || (e.tags || "").toLowerCase().includes(query)) : listEvents;

  const getRows = () => visibleEvents.map((event) => (
    <TableRow key={event.id}>
      <TableCell>
        <MuiLink component={Link} to={"/registrations/" + event.id} underline="hover" sx={{ fontWeight: 600 }}>
          {event.title}
        </MuiLink>
      </TableCell>
      <TableCell>{formatDateSafe(event.start)}</TableCell>
      <TableCell>{getCapacityDisplay(event)}</TableCell>
      <TableCell>
        {event.tags && event.tags.split(",").map((tag) => (
          <Box key={tag} component="span" sx={{ mr: 0.5 }}><StatusBadge>{tag.trim()}</StatusBadge></Box>
        ))}
      </TableCell>
    </TableRow>
  ));

  return (
    <>
      <PageHeader title={Locale.label("registrations.registrationsPage.title")} subtitle={Locale.label("registrations.registrationsPage.subtitle")}>
        {canOpenCalendars && <><HeaderTextButton component={Link} to="/calendars" data-testid="registrations-calendars-link">{Locale.label("helpers.secondaryMenuHelper.calendars", "Calendars")}</HeaderTextButton>
          <HeaderPrimaryButton component={Link} to="/calendars" startIcon={<AddIcon />} title={Locale.label("registrations.registrationsPage.noEventsHint")} data-testid="registrations-add-from-calendars">
            {Locale.label("registrations.registrationsPage.turnOnRegistration", "Turn on registration")}
          </HeaderPrimaryButton></>}
      </PageHeader>
      <PageContainer>
        <Surface>
          {loadFailed ? <ErrorState bordered={false} onRetry={loadData} /> : loading ? (
            <Box sx={{ p: 3, textAlign: "center" }}><Loading /></Box>
          ) : events.length === 0 ? (
            <EmptyState
              variant="centered"
              icon={<RegIcon />}
              title={Locale.label("registrations.registrationsPage.noEvents")}
              description={Locale.label("registrations.registrationsPage.noEventsHint")}
              action={canOpenCalendars &&
                <Button variant="outlined" startIcon={<CalendarIcon />} component={Link} to="/calendars" data-testid="empty-state-go-to-calendars">
                  {Locale.label("registrations.registrationsPage.goToCalendars")}
                </Button>
              }
            />
          ) : (
            <Stack spacing={3}>
              <SearchField value={search} onChange={setSearch} label={Locale.label("registrations.registrationsPage.search", "Search events")} data-testid="registrations-search" />
              <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" role="group" aria-label={Locale.label("registrations.registrationsPage.when", "When")} data-testid="registrations-when-filter">
                <FilterChip selected={!showPast} onClick={() => setShowPast(false)} data-testid="registrations-filter-upcoming">{Locale.label("registrations.registrationsPage.upcoming", "Upcoming")}</FilterChip>
                <FilterChip selected={showPast} onClick={() => setShowPast(true)} data-testid="registrations-filter-past">{Locale.label("registrations.registrationsPage.past", "Past")}</FilterChip>
              </Stack>
              <ResultsBar>
                <Typography variant="body2" color="text.secondary">
                  {(showPast ? Locale.label("registrations.registrationsPage.pastEvents", "Past events") : Locale.label("registrations.registrationsPage.upcomingEvents", "Upcoming events"))}: {visibleEvents.length}
                </Typography>
                {query && <Button size="small" onClick={() => setSearch("")}>{Locale.label("common.clear", "Clear")}</Button>}
              </ResultsBar>
              <Box sx={tableScrollSx} role="region" aria-label={Locale.label("registrations.registrationsPage.enabledEvents")} tabIndex={0}>
                <Table>
                  <TableHead>
                    <TableRow>
                      <TableCell>{Locale.label("registrations.registrationsPage.event")}</TableCell>
                      <TableCell>{Locale.label("registrations.registrationsPage.date")}</TableCell>
                      <TableCell>{Locale.label("registrations.registrationsPage.registrations")}</TableCell>
                      <TableCell>{Locale.label("registrations.registrationsPage.tags")}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>{getRows()}</TableBody>
                </Table>
                {visibleEvents.length === 0 && (
                  <Typography variant="body2" color="text.secondary" sx={{ p: 2 }} data-testid="registrations-filter-empty">
                    {query ? Locale.label("registrations.registrationsPage.noMatches", "No events match your search.") : showPast ? Locale.label("registrations.registrationsPage.noPast", "No past events with registration.") : Locale.label("registrations.registrationsPage.noUpcoming", "No upcoming events with registration. Choose Past to see earlier ones.")}
                  </Typography>
                )}
              </Box>
            </Stack>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};

export default RegistrationsPage;
