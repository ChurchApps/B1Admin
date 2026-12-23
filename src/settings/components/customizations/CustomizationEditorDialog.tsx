import React from "react";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Grid,
  MenuItem,
  Stack,
  TextField,
  Typography
} from "@mui/material";
import {
  CheckCircle as CheckCircleIcon,
  FormatAlignLeft as FormatAlignLeftIcon,
  MenuBook as MenuBookIcon,
  UploadFile as UploadFileIcon
} from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
// Starter packs come from their own entry point so their ~60 KB of JSON loads only with this dialog.
import { STARTER_PACKS } from "@churchapps/customizations/starters";
import {
  summarizeManifestImpact,
  validateCustomizationManifest,
  type ManifestImpactSummary,
  type ValidationIssue
} from "@churchapps/customizations";
import { LoadingButton } from "../../../components/ui";
import type { CustomizationPackRow } from "../../../customizations";
import {
  CUSTOMIZATIONS_DOCS_URL,
  parseManifestText,
  parseStoredManifest,
  postMembership,
  prettyJson,
  type PublishResponse
} from "./customizationHelpers";

const NEW_PACK_TEMPLATE = JSON.stringify({ engine: 1, id: "my-church-customizations", name: "My Church Customizations", description: "" }, null, 2);
const VALIDATE_DELAY_MS = 250;

interface Props {
  /** The pack being edited; null to add a new one. */
  pack: CustomizationPackRow | null;
  /** Every stored pack, for the previous version's impact summary and id clash warnings. */
  packs: CustomizationPackRow[];
  onClose: () => void;
  onPublished: (result: PublishResponse) => void;
}

interface Analysis {
  parseError?: string;
  manifestId?: string;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  impact: ManifestImpactSummary | null;
}

const analyze = (text: string, packs: CustomizationPackRow[]): Analysis => {
  const parsed = parseManifestText(text);
  if (!parsed.manifest) return { parseError: parsed.parseError, errors: [{ path: "$", message: parsed.parseError || Locale.label("settings.customizations.invalidJson"), severity: "error" }], warnings: [], impact: null };
  const manifest = parsed.manifest;
  const result = validateCustomizationManifest(manifest);
  const manifestId = typeof manifest.id === "string" ? manifest.id : undefined;
  let impact: ManifestImpactSummary | null = null;
  if (result.errors.length === 0) {
    const previous = manifestId ? parseStoredManifest(packs.find((p) => p.packId === manifestId)?.manifestJson) : null;
    try { impact = summarizeManifestImpact(manifest, previous); } catch { impact = null; }
  }
  return { manifestId, errors: result.errors, warnings: result.warnings, impact };
};

const IssueList: React.FC<{ issues: ValidationIssue[]; itemTestId: string }> = ({ issues, itemTestId }) => (
  <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
    {issues.map((issue, i) => (
      <Box component="li" key={i} data-testid={itemTestId} sx={{ mb: 0.5, wordBreak: "break-word" }}>
        <Box component="code" sx={{ fontFamily: "monospace", fontSize: "0.8125rem", fontWeight: 600 }}>{issue.path || "$"}</Box>
        {" — "}
        {issue.message}
      </Box>
    ))}
  </Box>
);

export const CustomizationEditorDialog: React.FC<Props> = ({ pack, packs, onClose, onPublished }) => {
  const initialText = React.useMemo(() => (pack ? prettyJson(pack.manifestJson) : NEW_PACK_TEMPLATE), [pack]);
  const [text, setText] = React.useState(initialText);
  const [validatedText, setValidatedText] = React.useState(initialText);
  const [publishing, setPublishing] = React.useState(false);
  const [serverErrors, setServerErrors] = React.useState<ValidationIssue[]>([]);
  const [uploadError, setUploadError] = React.useState("");
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (text === validatedText) return;
    const timer = setTimeout(() => setValidatedText(text), VALIDATE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, validatedText]);

  const analysis = React.useMemo(() => analyze(validatedText, packs), [validatedText, packs]);
  const pending = text !== validatedText;
  const canPublish = !pending && !publishing && !analysis.parseError && analysis.errors.length === 0;

  const updateText = (value: string) => {
    setText(value);
    if (serverErrors.length) setServerErrors([]);
  };

  const handleFormat = () => {
    const parsed = parseManifestText(text);
    if (parsed.manifest) updateText(JSON.stringify(parsed.manifest, null, 2));
  };

  const handleStarter = (id: string) => {
    const starter = STARTER_PACKS.find((s) => s.id === id);
    if (starter) updateText(JSON.stringify(starter, null, 2));
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError("");
    try {
      updateText(prettyJson(await file.text()));
    } catch (err) {
      setUploadError(Locale.label("settings.customizations.uploadFailed", "Couldn't read that file.") + " " + (err instanceof Error ? err.message : ""));
    }
  };

  const handlePublish = async () => {
    if (!canPublish) return;
    setPublishing(true);
    setServerErrors([]);
    const res = await postMembership<PublishResponse>("/customizations/publish", { manifestJson: text });
    setPublishing(false);
    if (res.ok) onPublished(res.data || {});
    else setServerErrors(res.errors.length ? res.errors : [{ path: "$", message: res.message, severity: "error" }]);
  };

  const idChanged = !!pack && !!analysis.manifestId && analysis.manifestId !== pack.packId;
  const clashesWith = !pack && analysis.manifestId ? packs.find((p) => p.packId === analysis.manifestId) : undefined;
  const title = pack
    ? Locale.label("settings.customizations.editTitle", "Edit {name}").replace("{name}", pack.name || pack.packId)
    : Locale.label("settings.customizations.addTitle", "Add Customization Pack");

  return (
    <Dialog open onClose={publishing ? undefined : onClose} fullWidth maxWidth="lg" data-testid="customization-editor-dialog" aria-labelledby="customization-editor-title">
      <DialogTitle id="customization-editor-title">{title}</DialogTitle>
      <DialogContent dividers>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 7 }}>
            <Stack direction="row" spacing={1} useFlexGap sx={{ mb: 2, flexWrap: "wrap", alignItems: "center" }}>
              <TextField
                select
                size="small"
                label={Locale.label("settings.customizations.loadStarter", "Load starter pack")}
                value=""
                onChange={(e) => handleStarter(e.target.value)}
                data-testid="starter-pack-select"
                slotProps={{ select: { MenuProps: { slotProps: { paper: { sx: { maxHeight: 440, maxWidth: 460 } } } } } }}
                sx={{ minWidth: 220 }}>
                {STARTER_PACKS.map((s) => (
                  <MenuItem key={s.id} value={s.id} data-testid={`starter-pack-option-${s.id}`} sx={{ display: "block", py: 1, whiteSpace: "normal" }}>
                    <Typography variant="body2" sx={{ fontWeight: 600 }}>{s.name}</Typography>
                    {s.description && (
                      <Typography variant="caption" color="text.secondary" component="div" sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>
                        {s.description}
                      </Typography>
                    )}
                  </MenuItem>
                ))}
              </TextField>
              <Button variant="outlined" size="small" startIcon={<UploadFileIcon />} onClick={() => fileInputRef.current?.click()}>
                {Locale.label("settings.customizations.upload", "Upload .json")}
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={handleUpload}
                data-testid="customization-upload-input"
              />
              <Button variant="outlined" size="small" startIcon={<FormatAlignLeftIcon />} onClick={handleFormat} disabled={!!parseManifestText(text).parseError} data-testid="customization-format-json-btn">
                {Locale.label("settings.customizations.format", "Format JSON")}
              </Button>
              <Button
                variant="text"
                size="small"
                startIcon={<MenuBookIcon />}
                href={CUSTOMIZATIONS_DOCS_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="customization-docs-link">
                {Locale.label("settings.customizations.docs", "Documentation")}
              </Button>
            </Stack>
            {uploadError && <Alert severity="error" sx={{ mb: 2 }}>{uploadError}</Alert>}
            <TextField
              fullWidth
              multiline
              rows={22}
              label={Locale.label("settings.customizations.manifestJson", "Manifest JSON")}
              value={text}
              onChange={(e) => updateText(e.target.value)}
              slotProps={{
                htmlInput: { "data-testid": "customization-json-input", spellCheck: false, autoCapitalize: "off", autoCorrect: "off" },
                input: { sx: { fontFamily: "monospace", fontSize: "0.8125rem", lineHeight: 1.5 } }
              }}
            />
          </Grid>
          <Grid size={{ xs: 12, md: 5 }}>
            <Stack spacing={2}>
              {idChanged && (
                <Alert severity="warning" data-testid="customization-id-changed-warning">
                  {Locale.label("settings.customizations.idChanged", "This manifest's id is \"{newId}\", not \"{oldId}\". Publishing will create a separate pack instead of a new version of \"{oldId}\".")
                    .replace("{newId}", analysis.manifestId || "")
                    .replace(/\{oldId\}/g, pack?.packId || "")}
                </Alert>
              )}
              {clashesWith && (
                <Alert severity="info" data-testid="customization-id-exists-warning">
                  {Locale.label("settings.customizations.idExists", "A pack with id \"{id}\" already exists ({name}). Publishing will save a new version of it.")
                    .replace("{id}", clashesWith.packId)
                    .replace("{name}", clashesWith.name || clashesWith.packId)}
                </Alert>
              )}
              {serverErrors.length > 0 && (
                <Alert severity="error" data-testid="customization-publish-errors">
                  <AlertTitle>{Locale.label("settings.customizations.publishFailed", "Publishing failed")}</AlertTitle>
                  <IssueList issues={serverErrors} itemTestId="customization-publish-error" />
                </Alert>
              )}
              {analysis.errors.length > 0 ? (
                <Alert severity="error" data-testid="customization-validation-errors">
                  <AlertTitle>
                    {analysis.parseError
                      ? Locale.label("settings.customizations.invalidJson", "Invalid JSON")
                      : Locale.label("settings.customizations.errorsTitle", "{count} error(s) — fix these to publish").replace("{count}", String(analysis.errors.length))}
                  </AlertTitle>
                  <IssueList issues={analysis.errors} itemTestId="customization-validation-error" />
                </Alert>
              ) : (
                <Alert severity="success" icon={<CheckCircleIcon />} data-testid="customization-validation-ok">
                  {Locale.label("settings.customizations.valid", "Manifest is valid.")}
                </Alert>
              )}
              {analysis.warnings.length > 0 && (
                <Alert severity="warning" data-testid="customization-validation-warnings">
                  <AlertTitle>{Locale.label("settings.customizations.warningsTitle", "{count} warning(s)").replace("{count}", String(analysis.warnings.length))}</AlertTitle>
                  <IssueList issues={analysis.warnings} itemTestId="customization-validation-warning" />
                </Alert>
              )}
              {analysis.impact && (
                <Box data-testid="customization-impact-summary" sx={{ border: 1, borderColor: "divider", borderRadius: 1, p: 2 }}>
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>{Locale.label("settings.customizations.impactTitle", "What publishing will change")}</Typography>
                  {analysis.impact.summaryLines.length > 0 ? (
                    <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
                      {analysis.impact.summaryLines.map((line, i) => (
                        <Typography component="li" variant="body2" key={i} sx={{ mb: 0.5 }}>{line}</Typography>
                      ))}
                    </Box>
                  ) : (
                    <Typography variant="body2" color="text.secondary">{Locale.label("settings.customizations.noChanges", "No changes.")}</Typography>
                  )}
                </Box>
              )}
            </Stack>
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button variant="outlined" onClick={onClose} disabled={publishing}>{Locale.label("common.cancel", "Cancel")}</Button>
        <LoadingButton variant="contained" loading={publishing} disabled={!canPublish} onClick={handlePublish} data-testid="publish-customization-btn">
          {Locale.label("settings.customizations.publish", "Publish")}
        </LoadingButton>
      </DialogActions>
    </Dialog>
  );
};
