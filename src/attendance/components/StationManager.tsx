import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ApiHelper, Locale } from "@churchapps/apphelper";

const getModes = () => ({ self: Locale.label("attendance.stationManager.self"), manned: Locale.label("attendance.stationManager.assisted"), checkout: Locale.label("attendance.stationManager.checkout") });
interface Device { id: string; name: string; mode: keyof ReturnType<typeof getModes>; lastUsedAt?: string }

export function StationManager() {
  const query = useQuery<Device[]>({
    queryKey: ["/apiKeys/stations", "MembershipApi"],
    queryFn: async () => {
      const devices = await ApiHelper.get("/apiKeys/stations", "MembershipApi");
      if (!Array.isArray(devices)) throw new Error();
      return devices;
    },
    refetchInterval: 30000
  });
  const [draft, setDraft] = React.useState<Device>();
  const [revoke, setRevoke] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const save = async () => {
    if (!draft || busy) return;
    setBusy(true);
    try {
      if (revoke) await ApiHelper.delete("/apiKeys/" + draft.id, "MembershipApi");
      else {
        const result = await ApiHelper.post("/apiKeys/stations", draft, "MembershipApi");
        if (result?.id !== draft.id) throw new Error();
      }
      const result = await query.refetch();
      const current = result.data?.find(d => d.id === draft.id);
      if (result.isError || (revoke ? current : current?.mode !== draft.mode || current?.name !== draft.name.trim())) throw new Error();
      setDraft(undefined);
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  return <Stack spacing={2}>
    <Typography>{Locale.label("attendance.stationManager.intro")}</Typography>
    {query.isError && <Alert severity="error">{Locale.label("attendance.stationManager.unavailable")}</Alert>}
    {query.data?.length === 0 && <Alert severity="info">{Locale.label("attendance.stationManager.none")}</Alert>}
    {query.data?.map(device => <Stack key={device.id} direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{ borderBottom: 1, borderColor: "divider", pb: 2 }}>
      <Box sx={{ flex: 1, minWidth: 180 }}>
        <Typography fontWeight={600}>{device.name}</Typography>
        <Typography variant="body2">{getModes()[device.mode]} · {device.id}</Typography>
        <Typography variant="body2" color="text.secondary">{Locale.label("attendance.stationManager.lastContact").replace("{time}", device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString() : Locale.label("attendance.stationManager.pending"))}</Typography>
      </Box>
      <Button onClick={() => { setDraft(device); setFailed(false); setRevoke(false); }}>{Locale.label("attendance.stationManager.configure")}</Button>
      <Button color="error" onClick={() => { setDraft(device); setFailed(false); setRevoke(true); }}>{Locale.label("attendance.stationManager.revoke")}</Button>
    </Stack>)}
    {draft && <Dialog open onClose={() => !busy && setDraft(undefined)} fullWidth maxWidth="xs">
      <DialogTitle>{revoke ? Locale.label("attendance.stationManager.revokeTitle").replace("{name}", draft.name) : Locale.label("attendance.stationManager.configureTitle")}</DialogTitle>
      <DialogContent>{revoke ? Locale.label("attendance.stationManager.revokeWarning") : <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField label={Locale.label("attendance.stationManager.name")} value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <TextField select label={Locale.label("attendance.stationManager.mode")} value={draft.mode} onChange={e => setDraft({ ...draft, mode: e.target.value as Device["mode"] })}>
          {Object.entries(getModes()).map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
        </TextField>
      </Stack>}
      {failed && <Alert severity="error">{Locale.label("attendance.stationManager.changeFailed")}</Alert>}</DialogContent>
      <DialogActions><Button disabled={busy} onClick={() => setDraft(undefined)}>{Locale.label("common.cancel")}</Button>
        <Button color={revoke ? "error" : "primary"} disabled={busy || !draft.name.trim() || draft.name.length > 60} onClick={save}>{revoke ? Locale.label("attendance.stationManager.revokeAccess") : Locale.label("common.save")}</Button></DialogActions>
    </Dialog>}
  </Stack>;
}
