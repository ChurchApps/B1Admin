import React, { useState, useEffect, useCallback } from "react";
import { TextField, MenuItem, FormControlLabel, Switch, Checkbox, Box, Typography, Stack, Button, Dialog, DialogTitle, DialogContent, DialogActions, Table, TableHead, TableRow, TableCell, TableBody } from "@mui/material";
import { ApiHelper, ErrorMessages, Locale, DateHelper } from "@churchapps/apphelper";
import { FormCard, StatusBadge, numericCellSx, tableScrollSx, type StatusTone } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import type { WebhookInterface, WebhookDeliveryInterface } from "./WebhooksSection";

interface Props {
  webhook: WebhookInterface;
  onSave: () => void | Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
}

const statusTone = (status?: string): StatusTone => {
  if (status === "succeeded") return "success";
  if (status === "failed" || status === "pending") return "warning";
  if (status === "exhausted") return "danger";
  return "neutral";
};

const statusLabel = (status?: string) => {
  switch (status) {
    case "succeeded": return Locale.label("settings.webhookEdit.statusSucceeded");
    case "failed": return Locale.label("settings.webhookEdit.statusFailed");
    case "pending": return Locale.label("settings.webhookEdit.statusPending");
    case "exhausted": return Locale.label("settings.webhookEdit.statusExhausted");
    default: return status;
  }
};

const MAILCHIMP_EVENTS = ["person.created", "person.updated", "person.destroyed", "group.member.added", "group.member.removed", "list.member.added", "list.member.removed"];

const parseConfig = (raw?: string): { apiKey?: string; audienceId?: string } => {
  try { return raw ? JSON.parse(raw) : {}; } catch { return {}; }
};

const codeBox = { backgroundColor: "var(--b1-canvas)", border: "1px solid", borderColor: "divider", borderRadius: "var(--b1-radius-control)", p: 1.5, mb: 2, overflow: "auto", maxHeight: 240, typography: "caption", fontFamily: "monospace", whiteSpace: "pre-wrap", wordBreak: "break-all" } as const;

export const WebhookEdit: React.FC<Props> = ({ webhook, onSave, onCancel, onDelete }) => {
  const [name, setName] = useState(webhook.name || "");
  const [url, setUrl] = useState(webhook.url || "");
  const [connectorType, setConnectorType] = useState(webhook.connectorType || "standard");
  const initialConfig = parseConfig(webhook.connectorConfig);
  const [apiKey, setApiKey] = useState(initialConfig.apiKey || "");
  const [audienceId, setAudienceId] = useState(initialConfig.audienceId || "");
  const [active, setActive] = useState(webhook.active !== false);
  const [events, setEvents] = useState<string[]>(webhook.events || []);
  const [catalog, setCatalog] = useState<Record<string, string[]>>({});
  const [errors, setErrors] = useState<string[]>([]);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [deliveries, setDeliveries] = useState<WebhookDeliveryInterface[]>([]);
  const [detail, setDetail] = useState<WebhookDeliveryInterface | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const loadDeliveries = useCallback(() => {
    if (!webhook.id) return;
    ApiHelper.get("/webhooks/" + webhook.id + "/deliveries", "MembershipApi").then((d: WebhookDeliveryInterface[]) => setDeliveries(d || []));
  }, [webhook.id]);

  useEffect(() => {
    ApiHelper.get("/webhooks/events", "MembershipApi").then((d: { groups?: Record<string, string[]> }) => setCatalog(d?.groups || {}));
    loadDeliveries();
  }, [loadDeliveries]);

  const toggleEvent = (event: string) => {
    setEvents((prev) => (prev.includes(event) ? prev.filter((e) => e !== event) : [...prev, event]));
  };

  const isMailchimp = connectorType === "mailchimp";

  const handleConnectorChange = (value: string) => {
    setConnectorType(value);
    if (value === "mailchimp") setEvents((prev) => (prev.some((e) => MAILCHIMP_EVENTS.includes(e)) ? prev.filter((e) => MAILCHIMP_EVENTS.includes(e)) : [...MAILCHIMP_EVENTS]));
  };

  const validate = () => {
    const errs: string[] = [];
    if (!name.trim()) errs.push(Locale.label("settings.webhookEdit.nameRequired"));
    if (isMailchimp) {
      if (!apiKey.trim()) errs.push(Locale.label("settings.webhookEdit.apiKeyRequired"));
      if (!audienceId.trim()) errs.push(Locale.label("settings.webhookEdit.audienceIdRequired"));
    } else if (!url.trim()) errs.push(Locale.label("settings.webhookEdit.urlRequired"));
    if (events.length === 0) errs.push(Locale.label("settings.webhookEdit.eventsRequired"));
    setErrors(errs);
    return errs.length === 0;
  };

  const handleSave = async () => {
    if (saving || !validate()) return;
    const payload: WebhookInterface = { id: webhook.id, name, url, events, active, connectorType };
    if (isMailchimp) payload.connectorConfig = JSON.stringify({ apiKey, audienceId });
    setSaving(true);
    try {
      const saved: WebhookInterface = await ApiHelper.post("/webhooks", payload, "MembershipApi");
      // The signing secret is only returned when a webhook is first created.
      if (saved?.secret) setSecret(saved.secret);
      else await onSave();
    } catch {
      // ControlPanel ApiErrorBanner already shows the API error.
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    if (!(await confirm(Locale.label("settings.webhookEdit.regenerateConfirm"), { destructive: false, confirmLabel: Locale.label("common.confirm", "Confirm") }))) return;
    const res: { secret?: string } = await ApiHelper.post("/webhooks/" + webhook.id + "/regenerate-secret", {}, "MembershipApi");
    if (res?.secret) setSecret(res.secret);
  };

  const handleRedeliver = async (delivery: WebhookDeliveryInterface) => {
    await ApiHelper.post("/webhooks/deliveries/" + delivery.id + "/redeliver", {}, "MembershipApi");
    loadDeliveries();
  };

  const handleSendTest = async () => {
    setTesting(true);
    try {
      await ApiHelper.post("/webhooks/" + webhook.id + "/test", {}, "MembershipApi");
      loadDeliveries();
    } finally {
      setTesting(false);
    }
  };

  const copySecret = () => {
    if (secret) navigator.clipboard?.writeText(secret);
    setCopied(true);
  };

  // Save stays off until the parent has reloaded: a new webhook has no id here, so saving again would add another.
  const closeSecret = async () => {
    setSecret(null);
    setCopied(false);
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {ConfirmDialogElement}
      <FormCard icon="webhook" title={webhook.id ? Locale.label("settings.webhookEdit.editWebhook") : Locale.label("settings.webhookEdit.newWebhook")} onSave={handleSave} isSubmitting={saving} onCancel={onCancel} onDelete={onDelete}>
        <ErrorMessages errors={errors} />
        <TextField fullWidth label={Locale.label("settings.webhookEdit.name")} placeholder={Locale.label("settings.webhookEdit.namePlaceholder")} value={name} onChange={(e) => setName(e.target.value)} />
        <TextField select fullWidth label={Locale.label("settings.webhookEdit.connectorType")} value={connectorType} onChange={(e) => handleConnectorChange(e.target.value)}>
          <MenuItem value="standard">{Locale.label("settings.webhookEdit.connectorStandard")}</MenuItem>
          <MenuItem value="slack">{Locale.label("settings.webhookEdit.connectorSlack")}</MenuItem>
          <MenuItem value="discord">{Locale.label("settings.webhookEdit.connectorDiscord")}</MenuItem>
          <MenuItem value="mailchimp">{Locale.label("settings.webhookEdit.connectorMailchimp")}</MenuItem>
        </TextField>
        {isMailchimp ? (
          <>
            <TextField fullWidth type="password" label={Locale.label("settings.webhookEdit.mailchimpApiKey")} placeholder="xxxxxxxxxxxxxxxx-us21" value={apiKey} onChange={(e) => setApiKey(e.target.value)} helperText={Locale.label("settings.webhookEdit.mailchimpApiKeyHelp")} />
            <TextField fullWidth label={Locale.label("settings.webhookEdit.mailchimpAudienceId")} value={audienceId} onChange={(e) => setAudienceId(e.target.value)} helperText={Locale.label("settings.webhookEdit.mailchimpAudienceIdHelp")} />
          </>
        ) : (
          <TextField fullWidth label={Locale.label("settings.webhookEdit.url")} placeholder={Locale.label("settings.webhookEdit.urlPlaceholder")} value={url} onChange={(e) => setUrl(e.target.value)} helperText={connectorType === "slack" ? Locale.label("settings.webhookEdit.slackUrlHelp") : connectorType === "discord" ? Locale.label("settings.webhookEdit.discordUrlHelp") : ""} />
        )}
        <FormControlLabel control={<Switch checked={active} onChange={(e) => setActive(e.target.checked)} />} label={Locale.label("settings.webhookEdit.active")} />
        <Box sx={{ mt: 2 }}>
          <Typography variant="subtitle2" sx={{ mb: 1 }}>{Locale.label("settings.webhookEdit.events")}</Typography>
          {Object.keys(catalog).filter((group) => !isMailchimp || catalog[group].some((e) => MAILCHIMP_EVENTS.includes(e))).map((group) => (
            <Stack key={group} direction="row" flexWrap="wrap">
              {catalog[group].filter((event) => !isMailchimp || MAILCHIMP_EVENTS.includes(event)).map((event) => (
                <FormControlLabel key={event} control={<Checkbox size="small" checked={events.includes(event)} onChange={() => toggleEvent(event)} />} label={event} />
              ))}
            </Stack>
          ))}
        </Box>
        {webhook.id && (
          <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
            {!isMailchimp && <Button variant="outlined" size="small" onClick={handleRegenerate}>{Locale.label("settings.webhookEdit.regenerateSecret")}</Button>}
            <Button variant="outlined" size="small" onClick={handleSendTest} disabled={testing}>{testing ? Locale.label("settings.webhookEdit.sendingTest") : Locale.label("settings.webhookEdit.sendTest")}</Button>
          </Stack>
        )}
      </FormCard>

      {webhook.id && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="h3" component="h2" sx={{ mb: 1.5 }}>{Locale.label("settings.webhookEdit.deliveries")}</Typography>
          {deliveries.length === 0 ? (
            <Typography variant="body2" color="text.secondary">{Locale.label("settings.webhookEdit.noDeliveries")}</Typography>
          ) : (
            <Box sx={tableScrollSx} role="region" tabIndex={0} aria-label={Locale.label("settings.webhookEdit.deliveries")}>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>{Locale.label("settings.webhookEdit.event")}</TableCell>
                    <TableCell>{Locale.label("settings.webhooksPage.status")}</TableCell>
                    <TableCell sx={numericCellSx}>{Locale.label("settings.webhookEdit.attempts")}</TableCell>
                    <TableCell>{Locale.label("settings.webhookEdit.response")}</TableCell>
                    <TableCell>{Locale.label("settings.webhookEdit.date")}</TableCell>
                    <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {deliveries.map((d) => (
                    <TableRow key={d.id} sx={{ cursor: "pointer" }} onClick={() => setDetail(d)}>
                      <TableCell>{d.event}</TableCell>
                      <TableCell><StatusBadge tone={statusTone(d.status)}>{statusLabel(d.status)}</StatusBadge></TableCell>
                      <TableCell sx={numericCellSx}>{d.attemptCount}</TableCell>
                      <TableCell>{d.responseStatus || "—"}</TableCell>
                      <TableCell>{d.dateCreated ? new Date(d.dateCreated).toLocaleString(DateHelper.locale) : ""}</TableCell>
                      <TableCell align="right" className="rowActions">
                        <Button size="small" onClick={(e) => { e.stopPropagation(); handleRedeliver(d); }}>{Locale.label("settings.webhookEdit.redeliver")}</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
        </Box>
      )}

      <Dialog open={!!secret} onClose={closeSecret} maxWidth="sm" fullWidth>
        <DialogTitle>{Locale.label("settings.webhookEdit.secretTitle")}</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 1 }}>{Locale.label("settings.webhookEdit.secretIntro")}</Typography>
          <TextField fullWidth slotProps={{ htmlInput: { "aria-label": Locale.label("settings.webhookEdit.secretTitle") } }} value={secret || ""} InputProps={{ readOnly: true }} />
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>{Locale.label("settings.webhookEdit.secretSignNote")}</Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={copySecret}>{copied ? Locale.label("settings.webhookEdit.copied") : Locale.label("settings.webhookEdit.copy")}</Button>
          <Button variant="contained" onClick={closeSecret}>{Locale.label("settings.webhookEdit.close")}</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="md" fullWidth>
        <DialogTitle>{Locale.label("settings.webhookEdit.deliveryDetail")}</DialogTitle>
        <DialogContent>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>{Locale.label("settings.webhookEdit.payload")}</Typography>
          <Box component="pre" sx={codeBox}>{detail?.payload}</Box>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 0.5 }}>{Locale.label("settings.webhookEdit.responseBody")}</Typography>
          <Box component="pre" sx={codeBox}>{detail?.responseBody || "—"}</Box>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDetail(null)}>{Locale.label("settings.webhookEdit.close")}</Button>
        </DialogActions>
      </Dialog>
    </>
  );
};
