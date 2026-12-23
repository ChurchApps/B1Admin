import React from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField, Typography } from "@mui/material";
import { useConfirmDelete } from "../../hooks";
import { SettingsPanel } from "../../settings/components/SettingsPanel";
import { CommonsApi, type CommonsWriter } from "../commonsApi";

interface UserRow { id: string; email: string; firstName?: string; lastName?: string }

const label = (key: string) => Locale.label("serverAdmin.commonsTab." + key);
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e || "Error"));

const LinkDialog = (props: { writer: string; onClose: () => void; onLinked: () => void }) => {
  const [term, setTerm] = React.useState("");
  const [users, setUsers] = React.useState<UserRow[]>([]);
  const [error, setError] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  const search = () => {
    const t = term.trim();
    if (t) ApiHelper.get("/users/search?term=" + encodeURIComponent(t), "MembershipApi").then((data: UserRow[]) => setUsers(data || [])).catch((e: unknown) => setError(errorText(e)));
  };
  const link = async (userId: string) => {
    setBusy(true);
    setError("");
    try {
      await CommonsApi.post("/admin/authors/link", { name: props.writer, userId });
      props.onLinked();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" data-testid="commons-writer-dialog">
      <DialogTitle>{label("writerLinkTitle").replace("{name}", props.writer)}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{label("writerLinkHint")}</Typography>
        {error && <Alert severity="error" sx={{ mb: 2 }} data-testid="commons-writer-error">{error}</Alert>}
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <TextField
            size="small"
            fullWidth
            label={label("publisherSearch")}
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") search(); }}
            slotProps={{ htmlInput: { "data-testid": "commons-writer-user-search" } }}
          />
          <Button onClick={search} data-testid="commons-writer-user-search-go">{Locale.label("common.search")}</Button>
        </Stack>
        {users.map((u) => (
          <Stack key={u.id} direction="row" spacing={1} alignItems="center" sx={{ mt: 1 }}>
            <Typography variant="body2" sx={{ flex: 1 }}>{`${u.firstName || ""} ${u.lastName || ""}`.trim()} ({u.email})</Typography>
            <Button size="small" disabled={busy} onClick={() => link(u.id)} data-testid={`commons-writer-link-${u.id}`}>{label("writerLink")}</Button>
          </Stack>
        ))}
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>{Locale.label("common.cancel")}</Button>
      </DialogActions>
    </Dialog>
  );
};

/** Which account may edit a writer's page. A solo songwriter is linked on publish; a co-writer is linked here. */
export const CommonsWriters = () => {
  const [q, setQ] = React.useState("");
  const [writers, setWriters] = React.useState<CommonsWriter[] | null>(null);
  const [linking, setLinking] = React.useState("");
  const [error, setError] = React.useState("");
  const [version, setVersion] = React.useState(0);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const term = q.trim();

  React.useEffect(() => {
    if (term.length < 2) { setWriters(null); return undefined; }
    let cancelled = false;
    const timer = setTimeout(() => {
      CommonsApi.get<CommonsWriter[]>(`/admin/authors?q=${encodeURIComponent(term)}`)
        .then((data) => { if (!cancelled) { setWriters(data || []); setError(""); } })
        .catch((e) => { if (!cancelled) setError(errorText(e)); });
    }, 250);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [term, version]);

  const unlink = async (w: CommonsWriter) => {
    const ok = await confirm(label("writerUnlinkConfirm").replace("{user}", w.userName || "").replace("{name}", w.name), { title: label("writerUnlink"), confirmLabel: label("writerUnlink"), destructive: true, "data-testid": "commons-writer-unlink-dialog" });
    if (!ok) return;
    try {
      await CommonsApi.post("/admin/authors/link", { name: w.name, userId: null });
      setVersion((v) => v + 1);
    } catch (e) {
      setError(errorText(e));
    }
  };

  // a writer credited only on shared songs may have no row yet: link by the exact name on the credit
  const canAdd = writers !== null && term.includes(" ") && !writers.some((w) => w.name.toLowerCase() === term.toLowerCase());

  return (
    <SettingsPanel flat headerText="">
      {ConfirmDialogElement}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{label("writersHint")}</Typography>
      <TextField size="small" label={label("writerSearch")} value={q} onChange={(e) => setQ(e.target.value)} slotProps={{ htmlInput: { "data-testid": "commons-writer-search" } }} />
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      {writers?.length === 0 && <Typography variant="body2" sx={{ mt: 2 }}>{label("writersNone")}</Typography>}
      <Stack spacing={1} sx={{ mt: 2 }}>
        {(writers || []).map((w) => (
          <Stack key={w.id} direction="row" spacing={2} alignItems="center" data-testid={`commons-writer-${w.id}`}>
            <Typography variant="body2" sx={{ flex: 1 }}>{w.name}</Typography>
            <Typography variant="body2" color="text.secondary">{w.userName || label("writerNotLinked")}</Typography>
            {w.userId
              ? <Button size="small" color="error" onClick={() => unlink(w)} data-testid={`commons-writer-unlink-${w.id}`}>{label("writerUnlink")}</Button>
              : <Button size="small" onClick={() => setLinking(w.name)} data-testid={`commons-writer-open-${w.id}`}>{label("writerLink")}</Button>}
          </Stack>
        ))}
        {canAdd && <Button size="small" sx={{ alignSelf: "flex-start" }} onClick={() => setLinking(term)} data-testid="commons-writer-add">{label("writerAdd").replace("{name}", term)}</Button>}
      </Stack>
      {linking && <LinkDialog writer={linking} onClose={() => setLinking("")} onLinked={() => { setLinking(""); setVersion((v) => v + 1); }} />}
    </SettingsPanel>
  );
};
