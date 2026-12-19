import React from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ApiHelper } from "@churchapps/apphelper";
import type { LiveData, Visit } from "../live";

export type LiveActionRequest = { kind: "broadcast" } | { kind: "page" | "move" | "correct"; visit: Visit; name: string };
interface Props {
  action: LiveActionRequest;
  service: string;
  serviceName: string;
  data: LiveData;
  close: (message?: string) => void;
}
const titles = { broadcast: "Emergency broadcast", page: "Page parent", move: "Move room", correct: "Correct attendance" };
const labels = { broadcast: "Send broadcast", page: "Send page", move: "Confirm move", correct: "Save correction" };

export function LiveAction({ action, data, service, serviceName, close }: Props) {
  const { kind } = action;
  const visit = action.kind === "broadcast" ? undefined : action.visit;
  const links = visit?.visitSessions || [];
  const [linkId, setLinkId] = React.useState(links[0]?.id || "");
  const link = links.find(l => l.id === linkId);
  const [value, setValue] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const lock = React.useRef(false);
  const roomName = (id?: string) => data.rooms.find(room => room.id === id)?.name || "Unassigned";
  const destinations = data.rooms.filter(r => r.times.includes(link?.session?.serviceTimeId || "") && r.id !== link?.session?.groupId);
  const current = visit?.checkinType || "member";
  const sending = kind === "broadcast" || kind === "page";
  const active = !visit || data.visits.some(v => v.id === visit.id && !v.checkoutTime);
  const valid = active && !!value.trim() && (kind !== "broadcast" || confirm === "SEND")
    && (kind !== "move" || destinations.some(r => r.id === value && !r.closed && (r.capacity == null || r.total < r.capacity)));
  const save = async () => {
    if (lock.current || !valid) return;
    lock.current = true;
    setBusy(true);
    try {
      const identifiers = { visitId: visit?.id, personId: visit?.personId };
      if (sending) {
        const body = kind === "page" ? { visitId: visit!.id } : { serviceId: service };
        const result = await ApiHelper.post("/checkin/" + kind, { ...body, message: value.trim() }, "AttendanceApi");
        if (typeof result?.sent !== "number") throw new Error();
        close("Sent to " + result.sent + " phones · " + (result.failed || 0) + " failed · " + ((result.skippedOptedOut || 0) + (result.skippedNoPhone || 0)) + " skipped");
      } else if (kind === "move") {
        const result = await ApiHelper.post("/visits/move", { ...identifiers, linkId, sessionId: link?.sessionId, groupId: value }, "AttendanceApi");
        if (!result?.moved) throw new Error();
        close("Room updated. Reprint the corrected label at the station.");
      } else {
        const result = await ApiHelper.post("/visits/correct", { ...identifiers, from: current, to: value }, "AttendanceApi");
        if (!result?.corrected) throw new Error();
        close("Attendance corrected.");
      }
    } catch {
      setError(sending ? "Delivery unconfirmed. Check texting status before sending again." : "Change unconfirmed. Refresh the roster and check capacity and staffing.");
      setBusy(false);
    }
  };
  return <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && close()}>
    <DialogTitle>{titles[kind]}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Typography fontWeight={600}>{action.kind === "broadcast" ? serviceName : action.name}</Typography>
        {kind === "move" && <>
          <TextField select label="Current room" value={linkId} onChange={e => { setLinkId(e.target.value); setValue(""); }}>
            {links.map(l => <MenuItem key={l.id} value={l.id}>{data.times.find(t => t.id === l.session?.serviceTimeId)?.name} · {roomName(l.session?.groupId)}</MenuItem>)}
          </TextField>
          <TextField select label="Destination" value={value} onChange={e => setValue(e.target.value)}>
            {destinations.map(r => {
              const status = r.closed ? "Closed" : r.capacity != null && r.total >= r.capacity ? "Full" : "";
              return <MenuItem disabled={!!status} key={r.id} value={r.id}>{r.name}{status && " · " + status}</MenuItem>;
            })}
          </TextField>
          <Typography variant="body2">Verify the age and grade range before moving. The original visit and pickup code stay intact.</Typography>
        </>}
        {kind === "correct" && <>
          <Typography>Currently recorded as {current}. Changing the attendance type affects room staffing and guest counts.</Typography>
          <TextField select label="Correct type" value={value} onChange={e => setValue(e.target.value)}>
            {["member", "guest", "volunteer"].filter(type => type !== current).map(type => <MenuItem key={type} value={type}>{type}</MenuItem>)}
          </TextField>
        </>}
        {sending && <>
          <Alert severity={kind === "broadcast" ? "warning" : "info"}>{kind === "broadcast" ? "Texts all eligible household adults for active check-ins in this service." : "Texts eligible adults in this household."}</Alert>
          <TextField label="Message" multiline minRows={3} slotProps={{ htmlInput: { maxLength: 480 } }} value={value} onChange={e => setValue(e.target.value)} />
          {kind === "broadcast" && <TextField label="Type SEND to confirm" value={confirm} onChange={e => setConfirm(e.target.value)} />}
        </>}
        {!active && <Alert severity="warning">This visit is no longer active.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={() => close()}>Cancel</Button>
      <Button disabled={!valid || busy || !!error} color={kind === "broadcast" ? "error" : "primary"} variant="contained" onClick={save}>{labels[kind]}</Button>
    </DialogActions>
  </Dialog>;
}
