import React from "react";
import { Alert, Box, Button, Chip, FormControl, InputLabel, MenuItem, Select, Stack, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { WhatsAppStarter, WhatsAppTemplate, WhatsAppTemplates } from "../../helpers/WhatsAppTemplates";

const LANGUAGE_NAMES: Record<string, string> = { en: "English", fr: "Français", pt_PT: "Português", sw: "Kiswahili" };
const label = (key: string) => Locale.label("settings.whatsAppTemplates." + key);

const statusColor = (status: string) => (status === "APPROVED" ? "success" : status === "PENDING" || status === "IN_APPEAL" ? "warning" : "error");
const statusLabel = (status: string) => (status === "APPROVED" ? label("approved") : status === "PENDING" ? label("pending") : status === "REJECTED" ? label("rejected") : status);

const errorText = (e: unknown) => {
  const message = e instanceof Error ? e.message : "";
  try { return JSON.parse(message).error || label("submitError"); } catch { return message || label("submitError"); }
};

// Shown once the church has saved its WhatsApp account: what Meta has approved, and the general templates it can send for review.
export const WhatsAppTemplatesPanel: React.FC = () => {
  const { data, isLoading, isError, refetch } = useQuery<WhatsAppTemplates>({ queryKey: ["/texting/whatsapp/templates", "MessagingApi"] });
  const [language, setLanguage] = React.useState("en");
  const [submitting, setSubmitting] = React.useState("");
  const [error, setError] = React.useState("");
  const [warning, setWarning] = React.useState("");

  const submit = async (starter: WhatsAppStarter) => {
    setSubmitting(starter.key);
    setError("");
    setWarning("");
    try {
      const result = await ApiHelper.post("/texting/whatsapp/templates", { starter: starter.key, language }, "MessagingApi");
      if (result?.webhookError) setWarning(label("webhookError").replace("{error}", result.webhookError));
      await refetch();
    } catch (e) {
      setError(errorText(e));
    }
    setSubmitting("");
  };

  if (isLoading) return <Typography variant="body2" color="text.secondary">{label("loading")}</Typography>;
  if (isError || !data || data.error) return <Alert severity="error" data-testid="whatsapp-templates-error">{label("loadError")}</Alert>;

  const starterNames = data.starters.map((s) => s.name);
  const own = data.templates.filter((t) => !starterNames.includes(t.name));

  const row = (template: WhatsAppTemplate) => (
    <Box key={template.id} sx={{ py: 1 }}>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{template.name}</Typography>
        <Chip size="small" color={statusColor(template.status)} label={statusLabel(template.status)} />
        <Chip size="small" variant="outlined" label={template.category === "MARKETING" ? label("marketing") : label("utility")} />
        <Typography variant="caption" color="text.secondary">{LANGUAGE_NAMES[template.language] || template.language}</Typography>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: "pre-line" }}>{template.body}</Typography>
      {template.rejectedReason && <Typography variant="caption" color="error">{template.rejectedReason}</Typography>}
    </Box>
  );

  return (
    <Box data-testid="whatsapp-templates">
      <Typography variant="subtitle1">{label("title")}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {label("description")} <a href="https://business.facebook.com/wa/manage/message-templates/" target="_blank" rel="noopener noreferrer">{label("manageLink")}</a>
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {warning && <Alert severity="warning" sx={{ mb: 2 }}>{warning}</Alert>}
      <FormControl size="small" sx={{ minWidth: 180, mb: 1 }}>
        <InputLabel id="whatsapp-language">{label("language")}</InputLabel>
        <Select labelId="whatsapp-language" label={label("language")} value={language} onChange={(e) => setLanguage(e.target.value)}>
          {data.languages.map((l) => <MenuItem key={l} value={l}>{LANGUAGE_NAMES[l] || l}</MenuItem>)}
        </Select>
      </FormControl>
      {data.starters.map((starter) => {
        const existing = data.templates.filter((t) => t.name === starter.name);
        return (
          <Box key={starter.key} sx={{ mb: 2 }} data-testid={"whatsapp-starter-" + starter.key}>
            <Typography variant="subtitle2">{label(starter.key)}</Typography>
            <Typography variant="body2" color="text.secondary">{label(starter.key + "Helper")}</Typography>
            {existing.map(row)}
            {!existing.some((t) => t.language === language) && (
              <Button size="small" variant="outlined" sx={{ mt: 1 }} disabled={!!submitting} onClick={() => submit(starter)}>
                {submitting === starter.key ? label("submitting") : label("submit")}
              </Button>
            )}
          </Box>
        );
      })}
      {own.length > 0 && <Typography variant="subtitle2">{label("own")}</Typography>}
      {own.map(row)}
    </Box>
  );
};
