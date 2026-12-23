import React from "react";
import { Checkbox, FormControlLabel, FormControl, InputLabel, MenuItem, Select, Typography, Alert, TextField, Box, Chip, Stack, Tabs, Tab, Dialog, DialogContent, DialogActions, Button, CircularProgress, LinearProgress } from "@mui/material";
import { MarkEmailRead as MarkEmailReadIcon, VerifiedUser as VerifiedUserIcon } from "@mui/icons-material";
import type { SelectChangeEvent } from "@mui/material";
import { ApiHelper, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { HtmlEditor } from "../../components/ui/RichTextEditors";
import { useSendDialog, type SendDialogError, type SendJob } from "./useSendDialog";
import { SendDialogShell } from "./SendDialogShell";
import { withBase } from "../../helpers/basePath";
import { emailCategoryLabel } from "../../helpers/enumLabels";
import { appendMergeFieldToHtml, insertIntoFocusedEditor, keepFocus } from "../../helpers/emailMergeFields";

const getMergeFields = () => [
  { key: "{{firstName}}", label: Locale.label("groups.sendEmailDialog.mergeFieldFirstName") },
  { key: "{{lastName}}", label: Locale.label("groups.sendEmailDialog.mergeFieldLastName") },
  { key: "{{displayName}}", label: Locale.label("groups.sendEmailDialog.mergeFieldDisplayName") },
  { key: "{{email}}", label: Locale.label("groups.sendEmailDialog.mergeFieldEmail") },
  { key: "{{churchName}}", label: Locale.label("groups.sendEmailDialog.mergeFieldChurchName") }
];

interface EmailTemplateOption {
  id: string;
  name: string;
  subject: string;
  category: string;
}

interface PreviewData {
  totalMembers: number;
  eligibleCount: number;
  optedOutCount?: number;
  noEmailCount: number;
}

interface SendResult extends SendJob {
  totalMembers: number;
  recipientCount: number;
  successCount: number;
  failCount: number;
  noEmailCount: number;
  optedOutCount?: number;
  copySent?: boolean;
}

interface SendStatus {
  approved: boolean;
  paused: boolean;
  remaining: number;
  requested?: boolean;
}

interface Props {
  groupId?: string;
  groupName?: string;
  personId?: string;
  personName?: string;
  email?: string;
  personIds?: string[];
  onClose: () => void;
}

export const SendEmailDialog: React.FC<Props> = (props) => {
  const [templates, setTemplates] = React.useState<EmailTemplateOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [htmlContent, setHtmlContent] = React.useState("");
  const [loadingTemplates, setLoadingTemplates] = React.useState(true);
  const [bodyEditorKey, setBodyEditorKey] = React.useState(0);
  const [showPreview, setShowPreview] = React.useState(false);
  const [sendStatus, setSendStatus] = React.useState<SendStatus | null>(null);
  const [statusLoaded, setStatusLoaded] = React.useState(false);
  const [requesting, setRequesting] = React.useState(false);
  const [sendCopy, setSendCopy] = React.useState(false);

  const isGroupMode = !!props.groupId;
  const isPeopleMode = !isGroupMode && !!props.personIds;
  const mergeFields = isGroupMode ? [...getMergeFields(), { key: "{{groupName}}", label: Locale.label("groups.sendEmailDialog.mergeFieldGroupName") }] : getMergeFields();
  const resolveGroup = (text: string) => (isGroupMode ? text.replaceAll("{{groupName}}", props.groupName || "") : text);

  const { sending, result, error, preview, loadingPreview, handleSend } = useSendDialog<PreviewData, SendResult>({
    previewUrl: props.groupId ? "/emailTemplates/preview/" + props.groupId : isPeopleMode ? "/emailTemplates/preview" : null,
    previewBody: isPeopleMode ? { personIds: props.personIds } : undefined,
    sendUrl: "/emailTemplates/send",
    buildPayload: () => {
      if (!subject.trim() || !htmlContent.trim()) return null;
      if (isGroupMode) return { groupId: props.groupId, subject: resolveGroup(subject), htmlContent: resolveGroup(htmlContent), sendCopy };
      return { personIds: isPeopleMode ? props.personIds : [props.personId], subject, htmlContent, sendCopy };
    },
    fallbackError: Locale.label("groups.sendEmailDialog.fallbackError"),
    buildError: (err: SendDialogError) => {
      const status = err?.status || err?.response?.status;
      if (status === 401 || err?.message === "Unauthorized") return Locale.label("groups.sendEmailDialog.permissionError");
      return err?.message || Locale.label("groups.sendEmailDialog.fallbackError");
    }
  });

  const getPreviewHtml = () => {
    const churchName = UserHelper.currentUserChurch?.church?.name || Locale.label("settings.emailTemplateEdit.yourChurch");
    let previewHtml = resolveGroup(htmlContent);
    previewHtml = previewHtml.replace(/\{\{firstName\}\}/g, "John");
    previewHtml = previewHtml.replace(/\{\{lastName\}\}/g, "Smith");
    previewHtml = previewHtml.replace(/\{\{displayName\}\}/g, "John Smith");
    previewHtml = previewHtml.replace(/\{\{email\}\}/g, "john@example.com");
    previewHtml = previewHtml.replace(/\{\{churchName\}\}/g, churchName);

    const isDarkTheme = document.body.classList.contains("dark-theme");
    const styleInjection = isDarkTheme ? "<style>body { color: white; font-family: sans-serif; }</style>" : "<style>body { font-family: sans-serif; }</style>";

    return previewHtml + styleInjection;
  };

  const getPreviewSubject = () => {
    const churchName = UserHelper.currentUserChurch?.church?.name || Locale.label("settings.emailTemplateEdit.yourChurch");
    let previewSubject = resolveGroup(subject);
    previewSubject = previewSubject.replace(/\{\{firstName\}\}/g, "John");
    previewSubject = previewSubject.replace(/\{\{lastName\}\}/g, "Smith");
    previewSubject = previewSubject.replace(/\{\{displayName\}\}/g, "John Smith");
    previewSubject = previewSubject.replace(/\{\{email\}\}/g, "john@example.com");
    previewSubject = previewSubject.replace(/\{\{churchName\}\}/g, churchName);
    return previewSubject;
  };

  React.useEffect(() => {
    ApiHelper.get("/emailTemplates/sendStatus", "MessagingApi")
      .then((data: SendStatus) => setSendStatus(data))
      .catch(() => { /* send still enforces the limit server-side */ })
      .finally(() => setStatusLoaded(true));
  }, []);

  const handleRequestReview = async () => {
    setRequesting(true);
    try {
      await ApiHelper.post("/emailTemplates/requestApproval", {}, "MessagingApi");
      setSendStatus((prev) => (prev ? { ...prev, requested: true } : prev));
    } catch { /* surfaced by ErrorHelper */ }
    setRequesting(false);
  };

  React.useEffect(() => {
    setLoadingTemplates(true);
    ApiHelper.get("/emailTemplates", "MessagingApi")
      .then((data: EmailTemplateOption[]) => setTemplates((data || []).filter(t => t.category !== "Text")))
      .catch(() => { /* templates load failure is handled by empty list */ })
      .finally(() => setLoadingTemplates(false));
  }, []);

  const handleTemplateSelect = async (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    try {
      const fullTemplate = await ApiHelper.get("/emailTemplates/" + templateId, "MessagingApi");
      setSubject(fullTemplate.subject || "");
      setHtmlContent(fullTemplate.htmlContent || "");
      setBodyEditorKey(k => k + 1);
    } catch {
      const t = templates.find(t => t.id === templateId);
      if (t) setSubject(t.subject || "");
    }
  };

  const renderOpenMailApp = () => (
    <Button size="small" onClick={() => (window.location.href = "mailto:" + props.email)} data-testid="open-mail-app">
      {Locale.label("groups.sendEmailDialog.openMailApp")}
    </Button>
  );

  const renderPreview = () => {
    if (!isGroupMode && !isPeopleMode) {
      return (
        <Box sx={{ mb: 2, display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
          <Typography variant="body2" color="textSecondary">{Locale.label("groups.sendEmailDialog.sendingTo").replace("{email}", props.email || "")}</Typography>
          {renderOpenMailApp()}
        </Box>
      );
    }
    if (loadingPreview) return <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>{Locale.label("groups.sendEmailDialog.loadingRecipients")}</Typography>;
    if (!preview) return <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>{Locale.label("groups.sendEmailDialog.sendDefault")}</Typography>;

    const summaryKey = isPeopleMode ? "groups.sendEmailDialog.peopleSummary" : "groups.sendEmailDialog.eligibleSummary";
    const eligibleSummary = Locale.label(preview.totalMembers !== 1 ? summaryKey : summaryKey + "Singular");
    const noEmailNotice = preview.noEmailCount !== 1
      ? Locale.label("groups.sendEmailDialog.noEmailNotice")
      : Locale.label("groups.sendEmailDialog.noEmailNoticeSingular");
    return (
      <Alert severity={preview.eligibleCount > 0 ? "info" : "warning"} sx={{ mb: 2 }}>
        {eligibleSummary.replace("{eligibleCount}", preview.eligibleCount.toString()).replace("{totalMembers}", preview.totalMembers.toString())}
        {!!preview.optedOutCount && <><br />{Locale.label("groups.sendEmailDialog.optedOutNotice").replace("{count}", preview.optedOutCount.toString())}</>}
        {preview.noEmailCount > 0 && <><br />{noEmailNotice.replace("{count}", preview.noEmailCount.toString())}</>}
      </Alert>
    );
  };

  const renderResult = () => {
    if (!result) return null;
    const sentSummary = result.recipientCount !== 1
      ? Locale.label("groups.sendEmailDialog.sentSummary")
      : Locale.label("groups.sendEmailDialog.sentSummarySingular");
    return (
      <>
        {result.finished === false && (
          <Box sx={{ mt: 1, mb: 2 }} data-testid="send-progress">
            <LinearProgress variant="determinate" value={result.recipientCount ? ((result.recipientCount - (result.pendingCount || 0)) / result.recipientCount) * 100 : 0} aria-label={Locale.label("groups.sendEmailDialog.sending")} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{Locale.label("groups.sendEmailDialog.sendingInBackground").replace("{count}", (result.pendingCount || 0).toString())}</Typography>
          </Box>
        )}
        <Alert severity={result.finished === false ? "info" : result.failCount === 0 ? "success" : "warning"} sx={{ mt: 1 }}>
          {sentSummary.replace("{successCount}", result.successCount.toString()).replace("{recipientCount}", result.recipientCount.toString())}
          {result.failCount > 0 && <><br />{Locale.label("groups.sendEmailDialog.sendFailedDetail").replace("{count}", result.failCount.toString())}</>}
        </Alert>
        {!!result.optedOutCount && (
          <Alert severity="info" sx={{ mt: 1 }} data-testid="email-opted-out">
            {Locale.label("groups.sendEmailDialog.optedOutSkipped").replace("{count}", result.optedOutCount.toString())}
          </Alert>
        )}
        {result.noEmailCount > 0 && (
          <Alert severity="info" sx={{ mt: 1 }}>
            {Locale.label("groups.sendEmailDialog.noEmailSkipped").replace("{count}", result.noEmailCount.toString())}
          </Alert>
        )}
        {sendCopy && result.finished !== false && result.successCount > 0 && (
          <Alert severity={result.copySent ? "success" : "warning"} sx={{ mt: 1 }}>
            {Locale.label(result.copySent ? "groups.sendEmailDialog.copySent" : "groups.sendEmailDialog.copyNotSent")}
          </Alert>
        )}
      </>
    );
  };

  if (!statusLoaded) {
    return (
      <Dialog open onClose={props.onClose} maxWidth="sm" fullWidth>
        <DialogContent>
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}><CircularProgress /></Box>
        </DialogContent>
      </Dialog>
    );
  }

  if (sendStatus && !sendStatus.approved) {
    return (
      <Dialog open onClose={props.onClose} maxWidth="sm" fullWidth>
        <DialogContent>
          <Box sx={{ textAlign: "center", py: 3, px: { xs: 1, sm: 3 } }}>
            <Box sx={{ mb: 2, color: "primary.main" }}>
              {sendStatus.requested ? <MarkEmailReadIcon fontSize="large" /> : <VerifiedUserIcon fontSize="large" />}
            </Box>
            <Typography variant="h3" component="h2" sx={{ mb: 1 }}>
              {sendStatus.requested ? Locale.label("groups.sendEmailDialog.reviewRequestedTitle") : Locale.label("groups.sendEmailDialog.reviewTitle")}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
              {sendStatus.requested ? Locale.label("groups.sendEmailDialog.reviewRequestedBody") : Locale.label("groups.sendEmailDialog.reviewBody")}
            </Typography>
            <Typography variant="body2" color="text.secondary">{Locale.label("groups.sendEmailDialog.reviewWhy")}</Typography>
          </Box>
        </DialogContent>
        <DialogActions>
          {!isGroupMode && !isPeopleMode && renderOpenMailApp()}
          <Button onClick={props.onClose}>{Locale.label("common.close")}</Button>
          {!sendStatus.requested && (
            <Button variant="contained" onClick={handleRequestReview} disabled={requesting} data-testid="request-email-review">
              {Locale.label("groups.sendEmailDialog.requestReview")}
            </Button>
          )}
        </DialogActions>
      </Dialog>
    );
  }

  const canSend = !sending && subject.trim().length > 0 && htmlContent.trim().length > 0 && (!preview || preview.eligibleCount > 0);

  return (
    <SendDialogShell
      onClose={props.onClose}
      maxWidth="md"
      title={isGroupMode
        ? Locale.label("groups.sendEmailDialog.emailGroupTitle").replace("{groupName}", props.groupName || "")
        : isPeopleMode
          ? Locale.label("groups.sendEmailDialog.emailPeopleTitle").replace("{count}", (props.personIds?.length || 0).toString())
          : Locale.label("groups.sendEmailDialog.emailPersonTitle").replace("{personName}", props.personName || "")}
      isComplete={!!result}
      resultContent={renderResult()}
      sending={sending}
      canSend={canSend}
      onSend={handleSend}
      closeLabel={Locale.label("common.close")}
      cancelLabel={Locale.label("common.cancel")}
      sendLabel={Locale.label("groups.sendEmailDialog.send")}
      sendingLabel={Locale.label("groups.sendEmailDialog.sending")}
    >
      {sendStatus?.paused && <Alert severity="warning" sx={{ mb: 2 }}>{Locale.label("groups.sendEmailDialog.pausedNotice")}</Alert>}
      {renderPreview()}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Tabs value={showPreview ? 1 : 0} onChange={(_, val) => setShowPreview(val === 1)} sx={{ borderBottom: 1, borderColor: "divider", mb: 2 }}>
        <Tab label={Locale.label("common.edit")} />
        <Tab label={Locale.label("settings.emailTemplateEdit.preview")} disabled={!subject.trim() && !htmlContent.trim()} />
      </Tabs>

      {!showPreview ? (
        <>
          {!loadingTemplates && (
            <Box sx={{ mb: 2, display: "flex", alignItems: "center", gap: 1 }}>
              {templates.length > 0 && (
                <FormControl sx={{ flex: 1 }}>
                  <InputLabel>{Locale.label("groups.sendEmailDialog.loadTemplate")}</InputLabel>
                  <Select inputProps={{ "aria-label": Locale.label("groups.sendEmailDialog.loadTemplate") }}
                    label={Locale.label("groups.sendEmailDialog.loadTemplate")}
                    value={selectedTemplateId}
                    onChange={(e: SelectChangeEvent) => handleTemplateSelect(e.target.value)}
                    disabled={sending}
                  >
                    <MenuItem value=""><em>{Locale.label("groups.sendEmailDialog.none")}</em></MenuItem>
                    {templates.map((t) => (
                      <MenuItem key={t.id} value={t.id}>
                        {t.name} {t.category ? `(${emailCategoryLabel(t.category)})` : ""}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              )}
              {UserHelper.checkAccess(Permissions.membershipApi.settings.edit) && <a href={withBase("/settings/email-templates")} style={{ whiteSpace: "nowrap" }}>{Locale.label("groups.sendEmailDialog.manageTemplates")}</a>}
            </Box>
          )}

          <Box sx={{ mb: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
              {Locale.label("groups.sendEmailDialog.subjectMergeFieldHint")}
            </Typography>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ mb: 1 }}>
              {mergeFields.map(f => (
                <Chip key={f.key} label={f.label} size="small" variant="outlined" onClick={() => setSubject(prev => prev + f.key)} sx={{ cursor: "pointer" }} />
              ))}
            </Stack>
          </Box>
          <TextField
            fullWidth
            label={Locale.label("groups.sendEmailDialog.subject")}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={sending}
            placeholder={Locale.label("groups.sendEmailDialog.subjectPlaceholder")}
            sx={{ mb: 2 }}
          />

          <Box sx={{ mb: 1 }}>
            <Typography variant="caption" color="text.secondary" sx={{ mb: 0.5, display: "block" }}>
              {Locale.label("groups.sendEmailDialog.bodyMergeFieldHint")}
            </Typography>
            <Stack direction="row" spacing={0.5} flexWrap="wrap" sx={{ mb: 1 }}>
              {mergeFields.map(f => (
                <Chip key={f.key} label={f.label} size="small" variant="outlined" onMouseDown={keepFocus} onClick={() => {
                  if (insertIntoFocusedEditor(f.key)) return;
                  setHtmlContent(prev => appendMergeFieldToHtml(prev, f.key));
                  setBodyEditorKey(k => k + 1);
                }} sx={{ cursor: "pointer" }} />
              ))}
            </Stack>
          </Box>
          <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "var(--b1-radius-control)", p: 1 }}>
            <HtmlEditor
              key={bodyEditorKey}
              preserveHtml
              value={htmlContent}
              onChange={(val) => setHtmlContent(val)}
              style={{ minHeight: 200 }}
              placeholder={Locale.label("groups.sendEmailDialog.composePlaceholder")}
            />
          </Box>
          {UserHelper.user?.email && (
            <FormControlLabel
              sx={{ mt: 1 }}
              control={<Checkbox checked={sendCopy} onChange={(e) => setSendCopy(e.target.checked)} disabled={sending} data-testid="email-send-copy" />}
              label={Locale.label("groups.sendEmailDialog.sendCopy").replace("{email}", UserHelper.user.email)}
            />
          )}
        </>
      ) : (
        <>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>{Locale.label("settings.emailTemplateEdit.previewSubject")}</Typography>
          <Typography variant="body1" sx={{ mb: 2, fontWeight: 600 }}>{getPreviewSubject()}</Typography>
          <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>{Locale.label("settings.emailTemplateEdit.previewBody")}</Typography>
          <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: "var(--b1-radius-control)", p: 2, bgcolor: "var(--b1-canvas)" }}>
            <iframe
              sandbox=""
              srcDoc={getPreviewHtml()}
              title={Locale.label("settings.emailTemplateEdit.previewFrame")}
              style={{ width: "100%", minHeight: 300, border: "none" }}
            />
          </Box>
          <Typography variant="caption" color="text.secondary" sx={{ mt: 1, display: "block" }}>
            {Locale.label("settings.emailTemplateEdit.previewSampleData")}
          </Typography>
        </>
      )}
    </SendDialogShell>
  );
};
