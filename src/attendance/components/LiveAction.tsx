import React from "react";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { checkinTypeLabel, type LiveData, type Visit } from "../live";

export type LiveActionRequest = { kind: "broadcast" } | { kind: "page" | "move" | "correct"; visit: Visit; name: string };
interface Props {
  action: LiveActionRequest;
  service: string;
  serviceName: string;
  data: LiveData;
  close: (message?: string) => void;
}
const getTitles = () => ({
  broadcast: Locale.label("attendance.liveCheckin.emergencyBroadcast"),
  page: Locale.label("attendance.liveCheckin.pageParent"),
  move: Locale.label("attendance.liveCheckin.moveRoom"),
  correct: Locale.label("attendance.liveCheckin.correctAttendance")
});
const getLabels = () => ({
  broadcast: Locale.label("attendance.liveCheckin.sendBroadcast"),
  page: Locale.label("attendance.liveCheckin.sendPage"),
  move: Locale.label("attendance.liveCheckin.confirmMove"),
  correct: Locale.label("attendance.liveCheckin.saveCorrection")
});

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
  const roomName = (id?: string) => data.rooms.find(room => room.id === id)?.name || Locale.label("attendance.liveCheckin.unassigned");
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
        close(Locale.label("attendance.liveCheckin.sendResult")
          .replace("{sent}", String(result.sent)).replace("{failed}", String(result.failed || 0)).replace("{skipped}", String((result.skippedOptedOut || 0) + (result.skippedNoPhone || 0))));
      } else if (kind === "move") {
        const result = await ApiHelper.post("/visits/move", { ...identifiers, linkId, sessionId: link?.sessionId, groupId: value }, "AttendanceApi");
        if (!result?.moved) throw new Error();
        close(Locale.label("attendance.liveCheckin.roomUpdated"));
      } else {
        const result = await ApiHelper.post("/visits/correct", { ...identifiers, from: current, to: value }, "AttendanceApi");
        if (!result?.corrected) throw new Error();
        close(Locale.label("attendance.liveCheckin.corrected"));
      }
    } catch {
      setError(sending ? Locale.label("attendance.liveCheckin.sendUnconfirmed") : Locale.label("attendance.liveCheckin.changeUnconfirmed"));
      setBusy(false);
    }
  };
  return <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && close()}>
    <DialogTitle>{getTitles()[kind]}</DialogTitle>
    <DialogContent>
      <Stack spacing={2} sx={{ pt: 1 }}>
        <Typography fontWeight={600}>{action.kind === "broadcast" ? serviceName : action.name}</Typography>
        {kind === "move" && <>
          <TextField select label={Locale.label("attendance.liveCheckin.currentRoom")} value={linkId} onChange={e => { setLinkId(e.target.value); setValue(""); }}>
            {links.map(l => <MenuItem key={l.id} value={l.id}>{data.times.find(t => t.id === l.session?.serviceTimeId)?.name} · {roomName(l.session?.groupId)}</MenuItem>)}
          </TextField>
          <TextField select label={Locale.label("attendance.liveCheckin.destination")} value={value} onChange={e => setValue(e.target.value)}>
            {destinations.map(r => {
              const status = r.closed ? Locale.label("attendance.liveCheckin.closed") : r.capacity != null && r.total >= r.capacity ? Locale.label("attendance.liveCheckin.full") : "";
              return <MenuItem disabled={!!status} key={r.id} value={r.id}>{r.name}{status && " · " + status}</MenuItem>;
            })}
          </TextField>
          <Typography variant="body2">{Locale.label("attendance.liveCheckin.moveHint")}</Typography>
        </>}
        {kind === "correct" && <>
          <Typography>{Locale.label("attendance.liveCheckin.correctHint").replace("{type}", checkinTypeLabel(current))}</Typography>
          <TextField select label={Locale.label("attendance.liveCheckin.correctType")} value={value} onChange={e => setValue(e.target.value)}>
            {["member", "guest", "volunteer"].filter(type => type !== current).map(type => <MenuItem key={type} value={type}>{checkinTypeLabel(type)}</MenuItem>)}
          </TextField>
        </>}
        {sending && <>
          <Alert severity={kind === "broadcast" ? "warning" : "info"}>{kind === "broadcast" ? Locale.label("attendance.liveCheckin.broadcastHint") : Locale.label("attendance.liveCheckin.pageHint")}</Alert>
          <TextField label={Locale.label("attendance.liveCheckin.message")} multiline minRows={3} slotProps={{ htmlInput: { maxLength: 480 } }} value={value} onChange={e => setValue(e.target.value)} />
          {kind === "broadcast" && <TextField label={Locale.label("attendance.liveCheckin.typeToConfirm").replace("{word}", "SEND")} value={confirm} onChange={e => setConfirm(e.target.value)} />}
        </>}
        {!active && <Alert severity="warning">{Locale.label("attendance.liveCheckin.visitInactive")}</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
      </Stack>
    </DialogContent>
    <DialogActions>
      <Button disabled={busy} onClick={() => close()}>{Locale.label("common.cancel")}</Button>
      <Button disabled={!valid || busy || !!error} color={kind === "broadcast" ? "error" : "primary"} variant="contained" onClick={save}>{getLabels()[kind]}</Button>
    </DialogActions>
  </Dialog>;
}
