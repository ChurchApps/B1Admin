import { useState, useEffect, useCallback } from "react";
import { ApiHelper, UserHelper, Loading, Locale, DateHelper } from "@churchapps/apphelper";
import { Permissions, type CuratedCalendarInterface, type IApiPermission, type PersonInterface } from "@churchapps/helpers";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormHelperText, MenuItem, Snackbar, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography } from "@mui/material";
import { PermissionDenied } from "../components";
import { ErrorState, AppIconButton, CountChip, PillTabs, StatusBadge, Surface, TextAction, VerbRow, tableScrollSx } from "../components/ui";
import { SwapHoriz as SwapHorizIcon } from "@mui/icons-material";
import { useConfirmDelete } from "../hooks";
import { CalendarChrome } from "./components/CalendarChrome";
import { EventModal } from "./components/EventModal";
import { RequesterDialog } from "./components/RequesterDialog";
import { RequestDiscussionDialog } from "./components/RequestDiscussionDialog";
import { type ApprovalEventInterface, type EventBookingInterface } from "./interfaces";

const calendarsAdmin: IApiPermission = { api: "ContentApi", contentType: "Calendars", action: "Admin" };

// One row of /conversations/eventRequests/counts: how many messages a request's discussion holds.
interface DiscussionCountInterface { eventId: string; postCount: number }

export const ApprovalsPage = () => {
  const [bookings, setBookings] = useState<EventBookingInterface[]>([]);
  const [events, setEvents] = useState<ApprovalEventInterface[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [showHistory, setShowHistory] = useState(false);
  const [people, setPeople] = useState<Record<string, PersonInterface>>({});
  const [snack, setSnack] = useState("");
  const [approvingId, setApprovingId] = useState("");
  const [editingEventId, setEditingEventId] = useState("");
  const [requesterEventId, setRequesterEventId] = useState("");
  // A discussion notification links here with ?request=<eventId>, so the thread opens straight away.
  const [searchParams, setSearchParams] = useSearchParams();
  const [discussEventId, setDiscussEventId] = useState(searchParams.get("request") || "");
  const [publish, setPublish] = useState(false);
  const [curatedCalendarId, setCuratedCalendarId] = useState("");
  const [curatedCalendars, setCuratedCalendars] = useState<CuratedCalendarInterface[] | null>(null);
  const [rejecting, setRejecting] = useState<{ kind: "event" | "booking"; id: string } | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const canEditContent = UserHelper.checkAccess(Permissions.contentApi.content.edit);
  const canResolve = canEditContent || UserHelper.checkAccess(calendarsAdmin);

  const loadData = useCallback(() => {
    setLoading(true);
    setLoadFailed(false);
    const list = showHistory ? "resolved" : "pending";
    const requests: Promise<EventBookingInterface[] | ApprovalEventInterface[] | undefined>[] = [ApiHelper.get("/eventBookings/" + list, "ContentApi")];
    if (canResolve) requests.push(ApiHelper.get("/events/" + list, "ContentApi"));
    Promise.all(requests).then(async ([b, e]) => {
      const rows = (b || []) as EventBookingInterface[];
      const eventRows = (e || []) as ApprovalEventInterface[];
      const ids = [...new Set([...rows.flatMap((r) => [r.requestedBy, r.resolvedBy]), ...eventRows.flatMap((r) => [r.requestedBy, r.resolvedBy])].filter(Boolean))];
      const found: PersonInterface[] = ids.length > 0 ? await ApiHelper.get("/people/ids?ids=" + ids.join(","), "MembershipApi").catch((): PersonInterface[] => []) : [];
      const map: Record<string, PersonInterface> = {};
      (found || []).forEach((p) => { if (p.id) map[p.id] = p; });
      setPeople(map);
      setBookings(rows);
      setEvents(eventRows);
    }).catch(() => setLoadFailed(true)).finally(() => setLoading(false));
  }, [canResolve, showHistory]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // The Api answers for at most 200 requests; both lists are short of that in practice.
  const discussionIds = events.map((e) => e.id).filter(Boolean).slice(0, 200).join(",");
  const discussionCounts = useQuery<DiscussionCountInterface[]>({
    queryKey: ["/conversations/eventRequests/counts?eventIds=" + discussionIds, "MessagingApi"],
    enabled: canResolve && !!discussionIds
  });

  const closeDiscussion = () => {
    setDiscussEventId("");
    if (searchParams.has("request")) {
      searchParams.delete("request");
      setSearchParams(searchParams, { replace: true });
    }
    void discussionCounts.refetch();
  };

  // #1546: Reject takes an optional reason, appended to the requester's notification.
  const openReject = (kind: "event" | "booking", id: string) => {
    setRejectReason("");
    setRejecting({ kind, id });
  };

  const confirmReject = () => {
    if (!rejecting) return;
    const url = (rejecting.kind === "event" ? "/events/" : "/eventBookings/") + rejecting.id + "/reject";
    setRejecting(null);
    ApiHelper.post(url, { reason: rejectReason.trim() || undefined }, "ContentApi").then(() => { notifyResolved("reject"); loadData(); });
  };

  const notifyResolved = (action: "approve" | "reject") =>
    setSnack(Locale.label(action === "approve" ? "calendars.approvals.approvedToast" : "calendars.approvals.rejectedToast"));

  const resolveBooking = (id: string, action: "approve" | "reject") => {
    if (action === "reject") return openReject("booking", id);
    ApiHelper.post("/eventBookings/" + id + "/" + action, {}, "ContentApi").then(() => { notifyResolved(action); loadData(); });
  };

  const openApproveBooking = (id: string) => {
    setPublish(false);
    setCuratedCalendarId("");
    setApprovingId(id);
    if (canEditContent && curatedCalendars === null) ApiHelper.get("/curatedCalendars", "ContentApi").then((data: CuratedCalendarInterface[]) => setCuratedCalendars(data || []));
  };

  const approveBooking = () => {
    const id = approvingId;
    setApprovingId("");
    const body = { publish, curatedCalendarId: publish ? curatedCalendarId || undefined : undefined };
    ApiHelper.post("/eventBookings/" + id + "/approve", body, "ContentApi").then(() => { notifyResolved("approve"); loadData(); });
  };

  const resolveEvent = (id: string, action: "approve" | "reject") => {
    if (action === "reject") return openReject("event", id);
    ApiHelper.post("/events/" + id + "/" + action, {}, "ContentApi").then(() => { notifyResolved(action); loadData(); });
  };

  const deleteEvent = async (id: string) => {
    if (!(await confirm(Locale.label("calendars.calendarEvent.confirmDelete", "Are you sure?"), { confirmLabel: Locale.label("common.delete"), destructive: true }))) return;
    ApiHelper.delete("/events/" + id, "ContentApi").then(() => loadData());
  };

  const deleteBooking = async (id: string) => {
    if (!(await confirm(Locale.label("calendars.approvals.confirmDeleteBooking"), { confirmLabel: Locale.label("common.delete"), destructive: true }))) return;
    ApiHelper.delete("/eventBookings/" + id, "ContentApi").then(() => loadData());
  };

  if (!canResolve) return <PermissionDenied permissions={[Permissions.contentApi.content.edit]} />;

  const sectionHead = (title: string, count: number) => (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ px: { xs: 2, md: 3 }, pt: { xs: 2, md: 3 }, pb: 2 }}>
      <Typography variant="h3" component="h2">{title}</Typography>
      <CountChip count={count} />
    </Stack>
  );

  const emptyLine = (text: string, testId: string) => (
    <Box sx={{ px: { xs: 2, md: 3 }, pb: 3 }} data-testid={testId}>
      <Typography variant="body2" color="text.secondary">{text}</Typography>
    </Box>
  );

  const when = (d?: Date | string) => (d ? DateHelper.prettyDateTime(new Date(d)) : "");

  const personLink = (personId?: string) => {
    const name = personId ? people[personId]?.name?.display : "";
    if (!personId || !name) return "—";
    return <Typography component={Link} to={"/people/" + personId} variant="body2" sx={{ textDecoration: "none", color: "primary.main", fontWeight: 600 }}>{name}</Typography>;
  };

  // #1603: the swap icon moves the whole request (event and its bookings) to another person.
  const requesterCell = (personId?: string, eventId?: string) => (
    <TableCell>
      <Stack direction="row" spacing={0.5} alignItems="center">
        {personLink(personId)}
        {eventId && (
          <AppIconButton
            className="no-print"
            label={Locale.label("calendars.approvals.changeRequester")}
            icon={<SwapHorizIcon />}
            onClick={() => setRequesterEventId(eventId)}
            data-testid={`change-requester-${eventId}`}
          />
        )}
      </Stack>
    </TableCell>
  );

  const decisionBadge = (status?: string) => (status === "approved"
    ? <StatusBadge tone="success">{Locale.label("calendars.approvals.approved")}</StatusBadge>
    : <StatusBadge tone="danger">{Locale.label("calendars.approvals.rejected")}</StatusBadge>);

  const decided = (b: Pick<EventBookingInterface, "resolvedBy" | "resolvedDate">) => {
    const name = b.resolvedBy ? people[b.resolvedBy]?.name?.display : "";
    if (!name || !b.resolvedDate) return "—";
    return <>{name}<Typography variant="caption" color="text.secondary" component="div">{DateHelper.prettyDate(new Date(b.resolvedDate))}</Typography></>;
  };

  const eventCell = (title?: string, start?: Date | string) => (
    <TableCell>
      <Typography variant="body2" sx={{ fontWeight: 500 }}>{title}</Typography>
      <Typography variant="caption" color="text.secondary">{when(start)}</Typography>
    </TableCell>
  );

  const discussAction = (id: string) => {
    const count = discussionCounts.data?.find((c) => c.eventId === id)?.postCount || 0;
    return (
      <TextAction small onClick={() => setDiscussEventId(id)} data-testid={`discuss-event-${id}`}>
        {count > 0 ? Locale.label("calendars.approvals.discussCount").replace("{}", String(count)) : Locale.label("calendars.approvals.discuss")}
      </TextAction>
    );
  };

  const eventActions = (id: string) => (
    <>
      <TextAction small onClick={() => setEditingEventId(id)} data-testid={`edit-event-${id}`}>{Locale.label("common.edit")}</TextAction>
      <TextAction small onClick={() => deleteEvent(id)} data-testid={`delete-event-${id}`}>{Locale.label("common.delete")}</TextAction>
    </>
  );

  // #1729: booking rows get Edit and Delete like event rows; DELETE /eventBookings needs content edit.
  const bookingActions = (b: EventBookingInterface) => (
    <>
      {b.eventId && <TextAction small onClick={() => setEditingEventId(b.eventId || "")} data-testid={`edit-booking-${b.id}`}>{Locale.label("common.edit")}</TextAction>}
      {canEditContent && <TextAction small onClick={() => deleteBooking(b.id || "")} data-testid={`delete-booking-${b.id}`}>{Locale.label("common.delete")}</TextAction>}
    </>
  );

  const roomCell = (b: EventBookingInterface) => (
    <TableCell>
      {b.roomName || b.resourceName}
      {b.resourceId && (b.quantity || 1) > 1 ? ` × ${b.quantity}` : ""}
    </TableCell>
  );

  const history = (
    <Stack spacing={3}>
      <Surface disablePadding>
        {sectionHead(Locale.label("calendars.approvals.bookingRequests"), bookings.length)}
        {bookings.length === 0 ? emptyLine(Locale.label("calendars.approvals.noResolvedBookings"), "no-resolved-bookings") : (
          <Box sx={tableScrollSx} role="region" aria-label={Locale.label("calendars.approvals.bookingRequests")} tabIndex={0}>
            <Table data-testid="history-bookings-table">
              <TableHead>
                <TableRow>
                  <TableCell>{Locale.label("calendars.approvals.event")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.roomResource")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.requestedBy")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.status")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.decided")}</TableCell>
                  <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {bookings.map((b) => (
                  <TableRow key={b.id} hover>
                    {eventCell(b.eventTitle, b.eventStart)}
                    {roomCell(b)}
                    {requesterCell(b.requestedBy, b.eventId)}
                    <TableCell>{decisionBadge(b.status)}</TableCell>
                    <TableCell>{decided(b)}</TableCell>
                    <TableCell align="right" className="rowActions">
                      <VerbRow sx={{ justifyContent: "flex-end" }}>
                        {b.status === "approved"
                          ? <TextAction small onClick={() => resolveBooking(b.id || "", "reject")} data-testid={`reject-booking-${b.id}`}>{Locale.label("calendars.approvals.reject")}</TextAction>
                          : <TextAction small onClick={() => openApproveBooking(b.id || "")} data-testid={`approve-booking-${b.id}`}>{Locale.label("calendars.approvals.approve")}</TextAction>}
                        {bookingActions(b)}
                      </VerbRow>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </Surface>

      <Surface disablePadding>
        {sectionHead(Locale.label("calendars.approvals.eventRequests"), events.length)}
        {events.length === 0 ? emptyLine(Locale.label("calendars.approvals.noResolvedEvents"), "no-resolved-events") : (
          <Box sx={tableScrollSx} role="region" aria-label={Locale.label("calendars.approvals.eventRequests")} tabIndex={0}>
            <Table data-testid="history-events-table">
              <TableHead>
                <TableRow>
                  <TableCell>{Locale.label("calendars.approvals.event")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.description")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.requestedBy")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.status")}</TableCell>
                  <TableCell>{Locale.label("calendars.approvals.decided")}</TableCell>
                  <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {events.map((e) => (
                  <TableRow key={e.id} hover>
                    {eventCell(e.title, e.start)}
                    <TableCell>{e.description}</TableCell>
                    {requesterCell(e.requestedBy, e.id)}
                    <TableCell>{decisionBadge(e.approvalStatus)}</TableCell>
                    <TableCell>{decided(e)}</TableCell>
                    <TableCell align="right" className="rowActions">
                      <VerbRow sx={{ justifyContent: "flex-end" }}>
                        {e.approvalStatus === "approved"
                          ? <TextAction small onClick={() => resolveEvent(e.id || "", "reject")} data-testid={`reject-event-${e.id}`}>{Locale.label("calendars.approvals.reject")}</TextAction>
                          : <TextAction small onClick={() => resolveEvent(e.id || "", "approve")} data-testid={`approve-event-${e.id}`}>{Locale.label("calendars.approvals.approve")}</TextAction>}
                        {discussAction(e.id || "")}
                        {eventActions(e.id || "")}
                      </VerbRow>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </Surface>
    </Stack>
  );

  return (
    <>
      {ConfirmDialogElement}
      <CalendarChrome selected="approvals" subtitle={Locale.label("calendars.approvals.subtitle")}>
        <PillTabs
          aria-label={Locale.label("calendars.approvals.title")}
          value={showHistory ? "history" : "pending"}
          onChange={(v) => setShowHistory(v === "history")}
          options={[
            { value: "pending", label: Locale.label("calendars.approvals.pending"), "data-testid": "approvals-pending-pill" },
            { value: "history", label: Locale.label("calendars.approvals.history"), "data-testid": "approvals-history-pill" }
          ]}
          sx={{ mb: 2 }}
        />
        {loadFailed ? <ErrorState onRetry={loadData} /> : loading ? <Loading /> : showHistory ? history : (
          <Stack spacing={3}>
            <Surface disablePadding>
              {sectionHead(Locale.label("calendars.approvals.bookingRequests"), bookings.length)}
              {bookings.length === 0 ? emptyLine(Locale.label("calendars.approvals.noPendingBookings"), "no-pending-bookings") : (
                <Box sx={tableScrollSx} role="region" aria-label={Locale.label("calendars.approvals.bookingRequests")} tabIndex={0}>
                  <Table data-testid="pending-bookings-table">
                    <TableHead>
                      <TableRow>
                        <TableCell>{Locale.label("calendars.approvals.event")}</TableCell>
                        <TableCell>{Locale.label("calendars.approvals.roomResource")}</TableCell>
                        <TableCell>{Locale.label("calendars.approvals.requestedBy")}</TableCell>
                        <TableCell>{Locale.label("calendars.approvals.status")}</TableCell>
                        <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {bookings.map((b) => (
                        <TableRow key={b.id} hover>
                          {eventCell(b.eventTitle, b.eventStart)}
                          {roomCell(b)}
                          {requesterCell(b.requestedBy, b.eventId)}
                          <TableCell>
                            {(b.conflicts?.length || 0) > 0 ? (
                              <Tooltip title={<>{(b.conflicts || []).map((c, i) => <div key={i}>{c.message}</div>)}</>}>
                                <Box component="span" tabIndex={0} data-testid={`booking-conflicts-${b.id}`}>
                                  <StatusBadge tone="warning">{Locale.label("calendars.approvals.conflicts")}</StatusBadge>
                                </Box>
                              </Tooltip>
                            ) : (
                              <StatusBadge tone="success">{Locale.label("calendars.approvals.noConflicts")}</StatusBadge>
                            )}
                          </TableCell>
                          <TableCell align="right" className="rowActions">
                            <VerbRow sx={{ justifyContent: "flex-end" }}>
                              <TextAction small onClick={() => openApproveBooking(b.id || "")} data-testid={`approve-booking-${b.id}`}>{Locale.label("calendars.approvals.approve")}</TextAction>
                              <TextAction small onClick={() => resolveBooking(b.id || "", "reject")} data-testid={`reject-booking-${b.id}`}>{Locale.label("calendars.approvals.reject")}</TextAction>
                              {bookingActions(b)}
                            </VerbRow>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Surface>

            <Surface disablePadding>
              {sectionHead(Locale.label("calendars.approvals.eventRequests"), events.length)}
              {events.length === 0 ? emptyLine(Locale.label("calendars.approvals.noPendingEvents"), "no-pending-events") : (
                <Box sx={tableScrollSx} role="region" aria-label={Locale.label("calendars.approvals.eventRequests")} tabIndex={0}>
                  <Table data-testid="pending-events-table">
                    <TableHead>
                      <TableRow>
                        <TableCell>{Locale.label("calendars.approvals.event")}</TableCell>
                        <TableCell>{Locale.label("calendars.approvals.description")}</TableCell>
                        <TableCell>{Locale.label("calendars.approvals.requestedBy")}</TableCell>
                        <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {events.map((e) => (
                        <TableRow key={e.id} hover>
                          {eventCell(e.title, e.start)}
                          <TableCell>{e.description}</TableCell>
                          {requesterCell(e.requestedBy, e.id)}
                          <TableCell align="right" className="rowActions">
                            <VerbRow sx={{ justifyContent: "flex-end" }}>
                              <TextAction small onClick={() => resolveEvent(e.id || "", "approve")} data-testid={`approve-event-${e.id}`}>{Locale.label("calendars.approvals.approve")}</TextAction>
                              <TextAction small onClick={() => resolveEvent(e.id || "", "reject")} data-testid={`reject-event-${e.id}`}>{Locale.label("calendars.approvals.reject")}</TextAction>
                              {discussAction(e.id || "")}
                              {eventActions(e.id || "")}
                            </VerbRow>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Box>
              )}
            </Surface>
          </Stack>
        )}
      </CalendarChrome>
      {editingEventId && (
        <EventModal
          churchId={UserHelper.currentUserChurch?.church?.id || ""}
          eventId={editingEventId}
          onDone={(saved) => { setEditingEventId(""); if (saved) loadData(); }}
        />
      )}
      {requesterEventId && <RequesterDialog eventId={requesterEventId} onClose={() => setRequesterEventId("")} onUpdated={loadData} />}
      {discussEventId && (() => {
        const discussed = events.find((e) => e.id === discussEventId);
        const requesterName = discussed?.requestedBy ? people[discussed.requestedBy]?.name?.display : undefined;
        return <RequestDiscussionDialog eventId={discussEventId} eventTitle={discussed?.title} requesterName={requesterName} onClose={closeDiscussion} />;
      })()}
      <Dialog open={!!approvingId} onClose={() => setApprovingId("")} fullWidth maxWidth="xs" data-testid="approve-booking-dialog">
        <DialogTitle>{Locale.label("calendars.approvals.approveBookingTitle")}</DialogTitle>
        <DialogContent>
          <FormControlLabel
            control={<Checkbox checked={publish} onChange={(e) => setPublish(e.target.checked)} data-testid="approve-booking-publish" />}
            label={Locale.label("calendars.approvals.publishToCalendar")}
          />
          <FormHelperText sx={{ mt: 0, mb: 2 }}>{Locale.label("calendars.approvals.publishHelp")}</FormHelperText>
          {publish && canEditContent && (
            <TextField fullWidth select label={Locale.label("calendars.approvals.curatedCalendar")} value={curatedCalendarId} onChange={(e) => setCuratedCalendarId(e.target.value)} data-testid="approve-booking-calendar" SelectProps={{ displayEmpty: true }} InputLabelProps={{ shrink: true }}>
              <MenuItem value="">{Locale.label("calendars.approvals.none")}</MenuItem>
              {(curatedCalendars || []).map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
          )}
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setApprovingId("")} data-testid="approve-booking-cancel">{Locale.label("common.cancel")}</Button>
          <Button variant="contained" onClick={approveBooking} data-testid="approve-booking-confirm">{Locale.label("calendars.approvals.approve")}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!rejecting} onClose={() => setRejecting(null)} fullWidth maxWidth="sm" data-testid="reject-request-dialog">
        <DialogTitle>{Locale.label("calendars.approvals.rejectTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>{Locale.label("calendars.approvals.confirmReject")}</Typography>
          <TextField
            autoFocus
            fullWidth
            multiline
            minRows={3}
            maxRows={5}
            label={Locale.label("calendars.approvals.rejectReason")}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            slotProps={{ htmlInput: { maxLength: 500 } }}
            data-testid="reject-request-reason"
          />
        </DialogContent>
        <DialogActions>
          <Button variant="outlined" onClick={() => setRejecting(null)} data-testid="reject-request-cancel">{Locale.label("common.cancel")}</Button>
          <Button variant="contained" color="error" onClick={confirmReject} data-testid="reject-request-confirm">{Locale.label("calendars.approvals.reject")}</Button>
        </DialogActions>
      </Dialog>
      <Snackbar
        open={!!snack}
        onClose={() => setSnack("")}
        autoHideDuration={2000}
        message={snack}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        data-testid="approvals-snackbar"
      />
    </>
  );
};

export default ApprovalsPage;
