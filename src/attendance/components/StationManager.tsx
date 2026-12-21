import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ApiHelper } from "@churchapps/apphelper";

const modes = { self: "Self Check-in", manned: "Assisted Check-in", checkout: "Checkout" };
interface Device { id: string; name: string; mode: keyof typeof modes; lastUsedAt?: string }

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
    <Typography>Register each tablet in B1Checkin under Admin Settings. A mode change resets the station on its next check. Finish active check-ins and waiting arrivals first.</Typography>
    {query.isError && <Alert severity="error">Station list unavailable.</Alert>}
    {query.data?.length === 0 && <Alert severity="info">No registered stations.</Alert>}
    {query.data?.map(device => <Stack key={device.id} direction="row" alignItems="center" flexWrap="wrap" gap={1} sx={{ borderBottom: 1, borderColor: "divider", pb: 2 }}>
      <Box sx={{ flex: 1, minWidth: 180 }}>
        <Typography fontWeight={600}>{device.name}</Typography>
        <Typography variant="body2">{modes[device.mode]} · {device.id}</Typography>
        <Typography variant="body2" color="text.secondary">Last contact {device.lastUsedAt ? new Date(device.lastUsedAt).toLocaleString() : "pending"}</Typography>
      </Box>
      <Button onClick={() => { setDraft(device); setFailed(false); setRevoke(false); }}>Configure</Button>
      <Button color="error" onClick={() => { setDraft(device); setFailed(false); setRevoke(true); }}>Revoke</Button>
    </Stack>)}
    {draft && <Dialog open onClose={() => !busy && setDraft(undefined)} fullWidth maxWidth="xs">
      <DialogTitle>{revoke ? "Revoke " + draft.name + "?" : "Configure station"}</DialogTitle>
      <DialogContent>{revoke ? "This device will lose access and must be registered again." : <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField label="Station name" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })} />
        <TextField select label="Station mode" value={draft.mode} onChange={e => setDraft({ ...draft, mode: e.target.value as Device["mode"] })}>
          {Object.entries(modes).map(([id, name]) => <MenuItem key={id} value={id}>{name}</MenuItem>)}
        </TextField>
      </Stack>}
      {failed && <Alert severity="error">Could not verify the change. Refresh the list.</Alert>}</DialogContent>
      <DialogActions><Button disabled={busy} onClick={() => setDraft(undefined)}>Cancel</Button>
        <Button color={revoke ? "error" : "primary"} disabled={busy || !draft.name.trim() || draft.name.length > 60} onClick={save}>{revoke ? "Revoke access" : "Save"}</Button></DialogActions>
    </Dialog>}
  </Stack>;
}
