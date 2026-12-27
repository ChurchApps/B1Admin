import React from "react";
import { Alert, Box, FormControl, InputLabel, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { fillTemplate, templateBlanks, type WhatsAppTemplate } from "../../helpers/WhatsAppTemplates";

interface Props {
  templates: WhatsAppTemplate[];
  canWriteOwn: boolean;
  loadFailed: boolean;
  selected: WhatsAppTemplate | null;
  values: Record<string, string>;
  disabled: boolean;
  onSelect: (template: WhatsAppTemplate | null) => void;
  onChange: (values: Record<string, string>) => void;
  onFocusBlank: (blank: string) => void;
}

const label = (key: string) => Locale.label("groups.whatsAppTemplatePicker." + key);

// WhatsApp only takes wording Meta approved: staff pick a template and fill its blanks, or write into the general announcement.
export const WhatsAppTemplatePicker: React.FC<Props> = (props) => {
  const { templates, canWriteOwn, selected, values } = props;
  if (props.loadFailed) return <Alert severity="error" sx={{ mb: 2 }}>{label("loadError")}</Alert>;
  if (templates.length === 0 && !canWriteOwn) return <Alert severity="warning" sx={{ mb: 2 }} data-testid="whatsapp-no-templates">{label("none")}</Alert>;

  return (
    <Box sx={{ mb: 2 }} data-testid="whatsapp-template-picker">
      {templates.length > 0 && (
        <FormControl fullWidth>
          <InputLabel id="whatsapp-template-label" shrink>{label("template")}</InputLabel>
          <Select
            labelId="whatsapp-template-label"
            label={label("template")}
            notched
            displayEmpty
            value={selected?.id || ""}
            onChange={(e) => props.onSelect(templates.find((t) => t.id === e.target.value) || null)}
            disabled={props.disabled}
          >
            <MenuItem value="">{canWriteOwn ? label("writeOwn") : label("choose")}</MenuItem>
            {templates.map((t) => <MenuItem key={t.id} value={t.id}>{t.name} ({t.language})</MenuItem>)}
          </Select>
        </FormControl>
      )}
      {!selected && canWriteOwn && <Alert severity="info" sx={{ mt: 2 }} data-testid="whatsapp-announcement-notice">{label("announcementNotice")}</Alert>}
      {selected && (
        <Stack spacing={2} sx={{ mt: 2 }}>
          {templateBlanks(selected.body).map((blank) => (
            <TextField
              key={blank}
              fullWidth
              size="small"
              label={label("blank").replace("{name}", blank)}
              value={values[blank] || ""}
              onFocus={() => props.onFocusBlank(blank)}
              onChange={(e) => props.onChange({ ...values, [blank]: e.target.value })}
              disabled={props.disabled}
            />
          ))}
          <Typography variant="body2" sx={{ whiteSpace: "pre-line", p: 1.5, border: 1, borderColor: "divider", borderRadius: 1 }} data-testid="whatsapp-template-preview">
            {fillTemplate(selected.body, values)}
          </Typography>
        </Stack>
      )}
    </Box>
  );
};
