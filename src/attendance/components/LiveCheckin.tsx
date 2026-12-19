import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Alert, Box, Button, Chip, LinearProgress, MenuItem, Stack, Tab, Tabs, TextField, Typography } from "@mui/material";
import { Permissions, UserHelper } from "@churchapps/apphelper";
import { formatClockTime } from "../checkinDetails";
import { liveAttendance, staffNeeded, type Visit } from "../live";
import { LiveAction, type LiveActionRequest } from "./LiveAction";
import { StationManager } from "./StationManager";

const tabs = ["Rooms", "Recent families", "Pickup history", "Evacuation roster", "Stations"];
const responsive = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5 };
interface Service { id: string; name: string; campus?: { name?: string } }

export function LiveCheckin({ canEdit }: { canEdit: boolean }) {
  const [serviceId, setService] = React.useState("");
  const [tab, setTab] = React.useState(0);
  const [roomId, setRoom] = React.useState("");
  const [date, setDate] = React.useState("");
  const [filter, setFilter] = React.useState("");
  const [action, setAction] = React.useState<LiveActionRequest>();
  const [notice, setNotice] = React.useState("");
  const [snapshot, setSnapshot] = React.useState<Visit[]>();
  const canManage = UserHelper.checkAccess(Permissions.membershipApi.settings.edit);
  const services = useQuery<Service[]>({ queryKey: ["/services", "AttendanceApi"] });
  const service = services.data?.find(s => s.id === serviceId) || services.data?.[0];
  const id = service?.id || "";
  const history = tab === 2;
  const selectedDate = history ? date : "";
  const query = useQuery({
    queryKey: ["live-checkin", id, selectedDate],
    queryFn: () => liveAttendance(id, selectedDate),
    enabled: !!id && tab !== 4 && !snapshot,
    refetchInterval: history && date ? false : 15000,
    retry: false,
    gcTime: 0
  });
  const data = query.data;
  const reset = () => {
    setFilter("");
    setRoom("");
    setSnapshot(undefined);
    setNotice("");
    setDate("");
  };
  const name = (v: Visit) => data?.people.get(v.personId)?.name?.display || "Missing person · " + v.personId;
  const rooms = data?.rooms || [];
  const where = (v: Visit) => v.visitSessions.map(l => {
    const room = rooms.find(r => r.id === l.session?.groupId);
    const time = data?.times.find(t => t.id === l.session?.serviceTimeId);
    return [room?.name || "Unassigned", time?.name].filter(Boolean).join(" · ");
  }).join(", ") || "Unassigned";
  const visits = data?.visits || [];
  const active = visits.filter(v => !v.checkoutTime);
  const present = [...new Map(active.map(v => [v.personId, v])).values()];
  const room = rooms.find(r => r.id === roomId);
  const matches = (v: Visit) => name(v).toLowerCase().includes(filter.trim().toLowerCase());
  const roster = room ? active.filter(v => v.visitSessions.some(l => l.session?.groupId === room.id)) : active;
  const families = new Map<string, Visit[]>();
  for (const visit of active) {
    const key = data?.people.get(visit.personId)?.householdId || visit.personId;
    if (!families.has(key)) families.set(key, []);
    families.get(key)!.push(visit);
  }
  const pickups = visits.filter(v => v.checkoutTime && (matches(v) || v.checkedOutBy?.toLowerCase().includes(filter.toLowerCase())))
    .sort((a, b) => String(b.checkoutTime).localeCompare(String(a.checkoutTime)));
  const row = (v: Visit) => <Box key={v.id} sx={{ ...responsive, py: 1.75, borderBottom: 1, borderColor: "divider" }}>
    <Box sx={{ flex: 1, minWidth: 185 }}>
      <Typography fontWeight={600}>{name(v)}</Typography>
      <Typography variant="body2" color="text.secondary">{where(v)} · {v.checkinType || "member"} · {formatClockTime(v.checkinTime)}</Typography>
      {history && <Typography>Picked up by {v.checkedOutBy || "Unrecorded"} · {formatClockTime(v.checkoutTime)}</Typography>}
    </Box>
    {!history && canEdit && <Box sx={{ ...responsive, gap: 0.5 }}>
      <Button size="small" onClick={() => setAction({ kind: "page", visit: v, name: name(v) })}>Page parent</Button>
      <Button size="small" disabled={!v.visitSessions.length} onClick={() => setAction({ kind: "move", visit: v, name: name(v) })}>Move room</Button>
      <Button size="small" onClick={() => setAction({ kind: "correct", visit: v, name: name(v) })}>Correct type</Button>
    </Box>}
  </Box>;
  const search = <TextField label={history ? "Find child or collecting adult" : "Find a person"} size="small" value={filter} onChange={e => setFilter(e.target.value)} />;
  const evacuation = snapshot || present;
  return <Stack spacing={2.5} sx={{ minWidth: 0 }}>
    <Box sx={responsive}>
      <Typography variant="h2" sx={{ flex: 1 }}>Live Check-in</Typography>
      {canEdit && tab !== 4 && !history && <Button variant="outlined" color="error" disabled={!active.length || query.isError} onClick={() => setAction({ kind: "broadcast" })}>Emergency broadcast</Button>}
    </Box>
    {tab !== 4 && <Box sx={responsive}>
      <TextField size="small" select label="Service" value={id} sx={{ minWidth: 200, maxWidth: "100%" }} onChange={e => { reset(); setService(e.target.value); }}>
        {(services.data || []).map(s => <MenuItem key={s.id} value={s.id}>{s.name}{s.campus?.name && " · " + s.campus.name}</MenuItem>)}
      </TextField>
      {history && <TextField type="date" size="small" label="Pickup date" slotProps={{ inputLabel: { shrink: true } }} value={date || data?.date || ""} onChange={e => setDate(e.target.value)} />}
      <Typography variant="body2" color="text.secondary">{snapshot ? "Frozen" : "Updated"} {query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString() : "…"}</Typography>
      {!snapshot && <Button onClick={() => query.refetch()} disabled={!id || query.isFetching}>Refresh</Button>}
    </Box>}
    <Tabs value={tab} onChange={(_, next) => { reset(); setTab(next); }} variant="scrollable" allowScrollButtonsMobile aria-label="Check-in tools">
      {tabs.slice(0, canManage ? 5 : 4).map(label => <Tab key={label} label={label} />)}
    </Tabs>
    {tab === 4 ? <StationManager /> : <>
      {(services.isLoading || query.isLoading) && <LinearProgress />}
      {services.isSuccess && !service && <Alert severity="info">Set up a service first.</Alert>}
      {(services.isError || query.isError) && <Alert severity="error">Attendance unavailable. Refresh before using this roster.</Alert>}
      {notice && <Alert severity="info" onClose={() => setNotice("")}>{notice}</Alert>}
      {data && !query.isError && <>
        {tab === 0 && !room && <>
          <Box sx={responsive}>
            <Typography variant="h3">{present.length} present</Typography>
            <Chip label={active.filter(v => v.checkinType === "volunteer").length + " volunteers"} />
            <Typography color="text.secondary" variant="body2">Room limits count active sessions across services today.</Typography>
          </Box>
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,230px),1fr))", gap: 1.5 }}>
            {rooms.map(r => {
              const left = r.capacity == null ? undefined : Math.max(0, r.capacity - r.total);
              const needed = staffNeeded(r);
              const count = active.filter(v => v.visitSessions.some(l => l.session?.groupId === r.id)).length;
              return <Button key={r.id} variant="outlined" onClick={() => setRoom(r.id)} sx={{ alignItems: "stretch", textAlign: "left", flexDirection: "column", textTransform: "none", p: 2, borderColor: "divider", borderRadius: 2, gap: 0.75, color: "text.primary" }}>
                <Typography fontWeight={600}>{r.name}</Typography>
                <Box sx={{ ...responsive, justifyContent: "space-between" }}>
                  <Typography variant="h3">{count} here</Typography>
                  <Typography variant="body2" color={r.closed || left === 0 ? "error" : "text.secondary"}>{r.closed ? "Closed" : left == null ? "No limit" : !left ? "Full" : left + " spots left"}</Typography>
                </Box>
                {r.capacity != null && <LinearProgress variant="determinate" color={left ? "primary" : "error"} value={Math.min(100, 100 * r.total / Math.max(1, r.capacity))} />}
                <Typography variant="body2" color={needed ? "error" : "text.secondary"}>{r.total} total{r.capacity != null && " / " + r.capacity} · {r.volunteers} volunteers{r.volunteerRatio ? " · 1:" + r.volunteerRatio : ""}{needed ? " · Need " + needed + " more" : ""}</Typography>
              </Button>;
            })}
          </Box>
          {!rooms.length && <Typography>No rooms scheduled for this service.</Typography>}
        </>}
        {tab === 0 && room && <>
          <Box sx={responsive}>
            <Button onClick={() => { setRoom(""); setFilter(""); }}>All rooms</Button>
            <Typography variant="h3">{room.name}</Typography>
            <Button component={Link} to={"/groups/" + room.id}>Group settings</Button>
          </Box>
          {search}
          <Box>{roster.filter(matches).map(row)}{!roster.some(matches) && "No matching check-ins."}</Box>
        </>}
        {tab === 1 && <>
          {search}
          {[...families].filter(([, members]) => members.some(matches)).map(([key, members]) => <Box key={key} sx={{ border: 1, borderColor: "divider", borderRadius: 2, px: 2 }}>{members.map(row)}</Box>)}
          {!active.some(matches) && <Typography>No matching families.</Typography>}
        </>}
        {history && <>{search}<Box>{pickups.map(row)}{!pickups.length && "No matching pickups."}</Box></>}
        {tab === 3 && <>
          <Box sx={responsive}>
            <Typography variant="h3">{evacuation.length} people · {service?.name}</Typography>
            <Button variant="outlined" onClick={() => setSnapshot(snapshot ? undefined : present)}>{snapshot ? "Resume live" : "Freeze roster"}</Button>
            <Button onClick={() => window.print()}>Print roster</Button>
          </Box>
          <Typography variant="body2">This service only. Check each person against the physical headcount. Freeze to keep the list stable.</Typography>
          <Box id="evacuation-list">
            <style>{"@media print {body * {visibility:hidden} #evacuation-list,#evacuation-list * {visibility:visible} #evacuation-list {position:absolute;inset:0;overflow:visible} #evacuation-list p {break-inside:avoid}}"}</style>
            <Typography sx={{ display: "none", displayPrint: "block" }}>Evacuation · {service?.name} · {new Date(query.dataUpdatedAt).toLocaleString()} · {evacuation.length} people</Typography>
            {evacuation.slice().sort((a, b) => where(a).localeCompare(where(b)) || name(a).localeCompare(name(b))).map(v => <Typography key={v.id} sx={{ py: 1, borderBottom: 1, borderColor: "divider" }}>□ {name(v)} · {where(v)} · {v.checkinType || "member"}</Typography>)}
          </Box>
        </>}
      </>}
      {action && data && <LiveAction action={action} data={data} service={id} serviceName={service?.name || ""} close={message => { setAction(undefined); setNotice(message || ""); query.refetch(); }} />}
    </>}
  </Stack>;
}
