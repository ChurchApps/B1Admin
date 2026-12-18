import React from "react";
import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from "@mui/material";
import { ApiHelper } from "@churchapps/apphelper";
import { AdminPanel } from "./AdminPanel";

const providers = {
  smtp: ["Outgoing mail", "SMTP_HOST", "SMTP_USER", "SMTP_PASS", "SMTP_SECURE", "SUPPORT_EMAIL"],
  photos: ["Pexels photos", "PEXELS_KEY"],
  youtube: ["YouTube imports", "YOUTUBE_API_KEY"],
  vimeo: ["Vimeo imports", "VIMEO_TOKEN"],
  openai: ["OpenAI", "OPENAI_API_KEY"],
  openrouter: ["OpenRouter", "OPENROUTER_API_KEY"],
  push: ["Web Push", "WEB_PUSH_PUBLIC_KEY", "WEB_PUSH_PRIVATE_KEY", "WEB_PUSH_SUBJECT"],
  captcha: ["reCAPTCHA", "GOOGLE_RECAPTCHA_SECRET_KEY"]
};
type Provider = keyof typeof providers;
type Action = "schedule" | "backup" | "upgrade" | "restore" | "rollback" | "configure";
interface Status {
  freeBytes?: number; lastNightly?: number; backupWarning?: boolean;
  schedule: string; version: string; channel: string; services: string[]; backups: string[]; enabled: string[];
  job?: { action: Action; state: string };
}
const labels = { schedule: "Schedule backups", backup: "Back up now", upgrade: "Upgrade", restore: "Restore", rollback: "Roll back", configure: "Save configuration" };
const fieldLabels: Record<string, string> = {
  SMTP_HOST: "SMTP host",
  SMTP_USER: "Username",
  SMTP_PASS: "Password",
  SUPPORT_EMAIL: "Sender address",
  WEB_PUSH_PUBLIC_KEY: "Public key",
  WEB_PUSH_PRIVATE_KEY: "Private key",
  WEB_PUSH_SUBJECT: "Contact (mailto: address)"
};
const request = async (path: string, body: object) => {
  const jwt = ApiHelper.getConfig("MembershipApi")?.jwt;
  if (!jwt) throw Error();
  const response = await fetch("/_b1/" + path, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    credentials: "omit",
    headers: { Authorization: "Bearer " + jwt, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw Error();
  return response.json();
};

export default function HostPanel() {
  const [status, setStatus] = React.useState<Status>();
  const [error, setError] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const [action, setAction] = React.useState<Action>();
  const [snapshot, setSnapshot] = React.useState("");
  const [provider, setProvider] = React.useState<Provider>("smtp");
  const [remove, setRemove] = React.useState(false);
  const [refresh, setRefresh] = React.useState(0);
  const secure = window.isSecureContext;
  const running = pending || status?.job?.state === "running";
  const busy = running || !secure;

  React.useEffect(() => {
    let stopped = false;
    let timer: number;
    const load = async () => {
      try {
        const data: Status = await request("status", {});
        if (stopped) return;
        if (!Array.isArray(data.services)) throw Error();
        setStatus(data);
        setError("");
        setPending(false);
        if (data.job?.state === "running") timer = window.setTimeout(load, 4000);
      } catch {
        if (stopped) return;
        setError("Cannot reach host management. During maintenance this page reconnects automatically. Otherwise check your server access and the host service.");
        timer = window.setTimeout(load, 10000);
      }
    };
    void load();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [refresh]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!action || busy) return;
    const values = action === "configure" && remove ? {} : Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    setAction(undefined);
    try {
      await request("run", { action, confirm: action, snapshot, group: provider, values });
      setRefresh(n => n + 1);
    } catch {
      setPending(false);
      setError("Could not confirm the request. Check status before retrying. Configuration fields must use printable ASCII without apostrophes or backslashes.");
    }
  };

  const edit = (key: Provider, clear: boolean) => {
    setProvider(key);
    setRemove(clear);
    setAction("configure");
  };
  const latest = status?.backups.find(s => !s.includes("/"));
  return <Stack spacing={3}>
    {error && <Alert severity="warning" action={<Button onClick={() => setRefresh(n => n + 1)}>Refresh</Button>}>{error}</Alert>}
    {!status && !error && <Typography>Checking server…</Typography>}
    {status && <>
      <AdminPanel headerText="Installation" subtitle={"Version " + status.version + " · " + status.channel}
        aside={<Button onClick={() => setRefresh(n => n + 1)}>Refresh status</Button>}>
        <Stack spacing={2}>
          {status.job && <Alert severity={running ? "info" : status.job.state === "complete" ? "success" : "error"}>
            {labels[status.job.action]} · {status.job.state}{running && " — the server may briefly disconnect."}
          </Alert>}
          {!secure && <Alert severity="warning">Open Admin over HTTPS or on localhost to run maintenance.</Alert>}
          {typeof status.freeBytes === "number" && <Typography variant="body2">{(status.freeBytes / 2 ** 30).toFixed(1)} GiB free on the installation drive</Typography>}
          {!running && <Stack direction="row" gap={1} flexWrap="wrap">
            {["api", "b1admin", "b1app", "caddy"].map(name => <Chip key={name} color={status.services.includes(name) ? "success" : "warning"}
              label={name + (status.services.includes(name) ? " running" : " stopped")} />)}
          </Stack>}
          <Box><Button variant="contained" disabled={busy} onClick={() => setAction("upgrade")}>Upgrade</Button></Box>
        </Stack>
      </AdminPanel>
      <AdminPanel headerText="Backups" subtitle="Snapshots include the database, files, settings and private keys. Times are UTC.">
        <Stack spacing={2}>
          <Stack direction="row" spacing={1}>
            <Button variant="contained" disabled={busy} onClick={() => setAction("backup")}>Back up now</Button>
            <Button disabled={busy} onClick={() => setAction("schedule")}>Schedule backups</Button>
            <Button disabled={busy || !latest} onClick={() => { setSnapshot(latest || ""); setAction("rollback"); }}>Roll back</Button>
          </Stack>
          <Typography variant="body2">{status.schedule ? "Scheduled daily at " + status.schedule + " (server time)" : "No schedule recorded on this host."}</Typography>
          {status.backupWarning && <Alert severity="error">A nightly backup failed or is overdue. Check storage and run sudo b1 doctor on the server.</Alert>}
          {status.lastNightly && <Typography variant="body2">Last nightly backup {new Date(status.lastNightly * 1000).toUTCString()}</Typography>}
          {status.backups.length === 0 && <Typography>No completed backups yet.</Typography>}
          {status.backups.map(s => <Stack direction="row" alignItems="center" justifyContent="space-between" key={s}>
            <Typography variant="body2">{s.replace("nightly/", "Nightly · ").replace(/(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)-.*/, "$1-$2-$3 $4:$5:$6")}</Typography>
            <Button disabled={busy} onClick={() => { setSnapshot(s); setAction("restore"); }}>Restore</Button>
          </Stack>)}
        </Stack>
      </AdminPanel>
      <AdminPanel headerText="Optional integrations" subtitle="Credentials stay on this server. Saving replaces the entire selected integration and restarts the API.">
        {!secure && <Alert severity="warning">Use HTTPS or localhost to change credentials.</Alert>}
        {(Object.keys(providers) as Provider[]).map(key => <Stack key={key} direction="row" alignItems="center" spacing={1} sx={{ py: 1 }}>
          <Box flex={1}><Typography>{providers[key][0]}</Typography>
            <Typography variant="body2" color="text.secondary">{status.enabled.includes(key) ? "Configured" : "Off"}</Typography></Box>
          {status.enabled.includes(key) && <Button disabled={busy || !secure} onClick={() => edit(key, true)}>Disable</Button>}
          <Button disabled={busy || !secure} onClick={() => edit(key, false)}>{status.enabled.includes(key) ? "Replace" : "Configure"}</Button>
        </Stack>)}
      </AdminPanel>
    </>}
    <Dialog open={!!action} onClose={() => setAction(undefined)} fullWidth maxWidth="sm">
      {action && <form onSubmit={submit} autoComplete="off">
        <DialogTitle>{action === "configure" ? providers[provider][0] : labels[action]}</DialogTitle>
        <DialogContent>
          {action === "schedule" && <TextField required name="hour" type="time" label="Daily backup (server time)" defaultValue={status?.schedule || "03:00"} sx={{ mt: 1 }} />}
          {action === "upgrade" && "Apply the configured release or source build? The server will take a backup and interrupt access during the upgrade."}
          {action === "backup" && "The API will pause while the snapshot is created."}
          {(action === "restore" || action === "rollback") && <Alert severity="warning">Replace all database records, uploads, credentials and settings with {snapshot}? Changes since this snapshot will be lost.</Alert>}
          {action === "configure" && (remove ? "Remove this integration's credentials?" : <Stack spacing={2} sx={{ pt: 1 }}>
            {providers[provider].slice(1).map(field => field === "SMTP_SECURE"
              ? <TextField key={field} name={field} select label="SMTP connection" defaultValue="false">
                <MenuItem value="false">STARTTLS (587)</MenuItem><MenuItem value="true">TLS (465)</MenuItem></TextField>
              : <TextField required key={field} name={field} label={fieldLabels[field] || "API key or token"}
                type={field === "SUPPORT_EMAIL" ? "email" : fieldLabels[field] && !/PASS|PRIVATE/.test(field) ? "text" : "password"}
                autoComplete="new-password" />)}
          </Stack>)}
        </DialogContent>
        <DialogActions><Button onClick={() => setAction(undefined)}>Cancel</Button>
          <Button variant="contained" type="submit" disabled={busy}>{labels[action]}</Button></DialogActions>
      </form>}
    </Dialog>
  </Stack>;
}
