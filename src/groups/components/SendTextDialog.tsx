import React from "react";
import { flushSync } from "react-dom";
import { TextField, Typography, Alert, Chip, Stack, Box, FormControl, InputLabel, MenuItem, Select, LinearProgress } from "@mui/material";
import type { SelectChangeEvent } from "@mui/material";
import { ApiHelper, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { useSendDialog, type SendJob } from "./useSendDialog";
import { SendDialogShell } from "./SendDialogShell";
import { withBase } from "../../helpers/basePath";
import { useQuery } from "@tanstack/react-query";
import { useTextsAreWhatsApp } from "../../hooks/useTextingEnabled";
import { fillTemplate, templateBlanks, type WhatsAppTemplate, type WhatsAppTemplates } from "../../helpers/WhatsAppTemplates";
import { WhatsAppTemplatePicker } from "./WhatsAppTemplatePicker";

export const MERGE_FIELD_KEYS = [
  { key: "{{firstName}}", label: "groups.sendEmailDialog.mergeFieldFirstName" },
  { key: "{{lastName}}", label: "groups.sendEmailDialog.mergeFieldLastName" },
  { key: "{{displayName}}", label: "groups.sendEmailDialog.mergeFieldDisplayName" },
  { key: "{{churchName}}", label: "groups.sendEmailDialog.mergeFieldChurchName" }
];

// Same for every recipient, so the dialog fills it in before sending.
const GROUP_NAME_FIELD = { key: "{{groupName}}", label: "groups.sendEmailDialog.mergeFieldGroupName" };

const MAX_SMS_LENGTH = 1600;
// Meta allows 1,024 characters including the general announcement's own words.
const MAX_WHATSAPP_LENGTH = 900;

export const keepFocus = (ev: React.MouseEvent) => ev.preventDefault();

// Serving overview: every volunteer assigned in a date range.
export interface TextRange {
  startDate: string;
  endDate: string;
  ministryId: string;
  planTypeId?: string;
}

interface Props {
  groupId?: string;
  groupName?: string;
  range?: TextRange;
  personId?: string;
  personName?: string;
  phoneNumber?: string;
  personIds?: string[];
  onClose: () => void;
}

interface TextTemplateOption {
  id: string;
  name: string;
  category?: string;
}

interface PreviewData {
  totalMembers: number;
  eligibleCount: number;
  optedOutCount: number;
  noPhoneCount: number;
}

interface SendResult extends SendJob {
  totalMembers: number;
  recipientCount: number;
  successCount: number;
  failCount: number;
  optedOutCount: number;
  noPhoneCount: number;
}

export const SendTextDialog: React.FC<Props> = (props) => {
  const [message, setMessage] = React.useState("");
  const inputRef = React.useRef<HTMLTextAreaElement | null>(null);
  const [templates, setTemplates] = React.useState<TextTemplateOption[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = React.useState("");
  const range = props.range;
  const isGroupSend = !!props.groupId && !range;
  const mergeFields = isGroupSend ? [...MERGE_FIELD_KEYS, GROUP_NAME_FIELD] : MERGE_FIELD_KEYS;
  const resolveGroup = (text: string) => (isGroupSend ? text.replaceAll(GROUP_NAME_FIELD.key, props.groupName || "") : text);

  const isWhatsApp = useTextsAreWhatsApp();
  const MAX_LENGTH = isWhatsApp ? MAX_WHATSAPP_LENGTH : MAX_SMS_LENGTH;
  const whatsApp = useQuery<WhatsAppTemplates>({ queryKey: ["/texting/whatsapp/templates", "MessagingApi"], enabled: isWhatsApp });
  const [whatsAppTemplate, setWhatsAppTemplate] = React.useState<WhatsAppTemplate | null>(null);
  const [blankValues, setBlankValues] = React.useState<Record<string, string>>({});
  const focusedBlank = React.useRef("");
  const approved = (whatsApp.data?.templates || []).filter((t) => t.status === "APPROVED");
  const starters = whatsApp.data?.starters || [];
  const canWriteOwn = approved.some((t) => t.name === starters.find((s) => s.key === "announcement")?.name);
  const text = whatsAppTemplate ? fillTemplate(whatsAppTemplate.body, blankValues) : message;
  const isFilled = whatsAppTemplate ? templateBlanks(whatsAppTemplate.body).every((b) => blankValues[b]?.trim()) : message.trim().length > 0 && (!isWhatsApp || canWriteOwn);
  const showMessage = !whatsAppTemplate && (!isWhatsApp || canWriteOwn);

  const insertMergeField = (field: string) => {
    if (whatsAppTemplate) {
      const blank = focusedBlank.current || templateBlanks(whatsAppTemplate.body)[0];
      if (blank) setBlankValues((v) => ({ ...v, [blank]: (v[blank] || "") + field }));
      return;
    }
    const input = inputRef.current;
    const start = input?.selectionStart ?? message.length;
    const end = input?.selectionEnd ?? message.length;
    const next = message.slice(0, start) + field + message.slice(end);
    if (resolveGroup(next).length > MAX_LENGTH) return;
    const caret = start + field.length;
    // Commit now and place the caret in the same tick; a deferred caret lands after the next keystroke.
    flushSync(() => setMessage(next));
    inputRef.current?.focus();
    inputRef.current?.setSelectionRange(caret, caret);
  };

  // Text templates are rows in the email templates list with the "Text" category.
  React.useEffect(() => {
    ApiHelper.get("/emailTemplates", "MessagingApi")
      .then((data: TextTemplateOption[]) => setTemplates((data || []).filter(t => t.category === "Text")))
      .catch(() => setTemplates([]));
  }, []);

  const handleTemplateSelect = async (templateId: string) => {
    setSelectedTemplateId(templateId);
    if (!templateId) return;
    try {
      const full = await ApiHelper.get("/emailTemplates/" + templateId, "MessagingApi");
      setMessage((full?.htmlContent || "").slice(0, MAX_LENGTH));
    } catch {
      setSelectedTemplateId("");
    }
  };

  const isPeopleMode = !props.groupId && !range && !!props.personIds;
  const isGroupMode = !!props.groupId || !!range || isPeopleMode;
  const rangeQuery = range ? new URLSearchParams({ startDate: range.startDate, endDate: range.endDate, ministryId: range.ministryId, planTypeId: range.planTypeId || "" }).toString() : "";
  const previewUrl = range ? "/plans/textRange?" + rangeQuery : props.groupId ? "/texting/preview/" + props.groupId : isPeopleMode ? "/texting/preview" : null;
  const charCount = resolveGroup(text).length;
  const segmentCount = charCount <= 160 ? 1 : Math.ceil(charCount / 153);

  const { sending, result, error, preview, loadingPreview, handleSend } = useSendDialog<PreviewData, SendResult>({
    previewUrl,
    previewBody: isPeopleMode ? { personIds: props.personIds } : undefined,
    sendUrl: range ? "/plans/textRange" : isGroupMode ? "/texting/send" : "/texting/sendPerson",
    apiName: range ? "DoingApi" : "MessagingApi",
    buildPayload: () => {
      if (!isFilled) return null;
      if (range) return { ...range, message: text };
      if (isPeopleMode) return { personIds: props.personIds, message: text };
      return isGroupMode
        ? { groupId: props.groupId, message: resolveGroup(text) }
        : { personId: props.personId, phoneNumber: props.phoneNumber, personName: props.personName, message: text };
    },
    fallbackError: Locale.label("groups.sendTextDialog.fallbackError")
  });

  const getTitle = () => {
    if (range) return Locale.label("groups.sendTextDialog.textVolunteersTitle");
    if (isPeopleMode) return Locale.label("groups.sendTextDialog.textPeopleTitle").replace("{count}", (props.personIds?.length || 0).toString());
    if (isGroupMode) return Locale.label("groups.sendTextDialog.textGroupTitle").replace("{groupName}", props.groupName || "");
    return Locale.label("groups.sendTextDialog.textPersonTitle").replace("{personName}", props.personName || "");
  };

  const renderPreview = () => {
    if (!isGroupMode) return <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>{Locale.label("groups.sendTextDialog.sendingTo").replace("{phoneNumber}", props.phoneNumber || Locale.label("groups.sendTextDialog.phoneOnFile"))}</Typography>;
    if (loadingPreview) return <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>{Locale.label("groups.sendTextDialog.loadingRecipients")}</Typography>;
    if (!preview) return <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>{Locale.label("groups.sendTextDialog.sendDefault")}</Typography>;

    const eligibleSummary = range
      ? Locale.label(preview.totalMembers !== 1 ? "groups.sendTextDialog.volunteersSummary" : "groups.sendTextDialog.volunteersSummarySingular")
      : isPeopleMode
        ? Locale.label(preview.totalMembers !== 1 ? "groups.sendTextDialog.peopleSummary" : "groups.sendTextDialog.peopleSummarySingular")
        : Locale.label(preview.totalMembers !== 1 ? "groups.sendTextDialog.eligibleSummary" : "groups.sendTextDialog.eligibleSummarySingular");
    const noPhoneNotice = preview.noPhoneCount !== 1
      ? Locale.label("groups.sendTextDialog.noPhoneNotice")
      : Locale.label("groups.sendTextDialog.noPhoneNoticeSingular");
    return (
      <Alert severity={preview.eligibleCount > 0 ? "info" : "warning"} sx={{ mb: 2 }}>
        {eligibleSummary.replace("{eligibleCount}", preview.eligibleCount.toString()).replace("{totalMembers}", preview.totalMembers.toString())}
        {preview.optedOutCount > 0 && <><br />{Locale.label("groups.sendTextDialog.optedOutNotice").replace("{count}", preview.optedOutCount.toString())}</>}
        {preview.noPhoneCount > 0 && <><br />{noPhoneNotice.replace("{count}", preview.noPhoneCount.toString())}</>}
      </Alert>
    );
  };

  const renderResult = () => {
    if (!result) return null;
    const isGroup = result.totalMembers !== undefined && result.totalMembers > 1;
    const sentSummary = result.recipientCount !== 1
      ? Locale.label("groups.sendTextDialog.sentSummary")
      : Locale.label("groups.sendTextDialog.sentSummarySingular");
    return (
      <>
        {result.finished === false && (
          <Box sx={{ mt: 1, mb: 2 }} data-testid="send-progress">
            <LinearProgress variant="determinate" value={result.recipientCount ? ((result.recipientCount - (result.pendingCount || 0)) / result.recipientCount) * 100 : 0} aria-label={Locale.label("groups.sendTextDialog.sending")} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{Locale.label("groups.sendTextDialog.sendingInBackground").replace("{count}", (result.pendingCount || 0).toString())}</Typography>
          </Box>
        )}
        <Alert severity={result.finished === false ? "info" : result.failCount === 0 ? "success" : "warning"} sx={{ mt: 1 }}>
          {sentSummary.replace("{successCount}", result.successCount.toString()).replace("{recipientCount}", result.recipientCount.toString())}
          {result.failCount > 0 && <><br />{Locale.label("groups.sendTextDialog.sendFailedDetail").replace("{count}", result.failCount.toString())}</>}
        </Alert>
        {isGroup && (result.optedOutCount > 0 || result.noPhoneCount > 0) && (
          <Alert severity="info" sx={{ mt: 1 }}>
            {result.optedOutCount > 0 && <>{Locale.label("groups.sendTextDialog.optedOutSkipped").replace("{count}", result.optedOutCount.toString())}<br /></>}
            {result.noPhoneCount > 0 && <>{Locale.label("groups.sendTextDialog.noPhoneSkipped").replace("{count}", result.noPhoneCount.toString())}</>}
          </Alert>
        )}
      </>
    );
  };

  const canSend = !sending && isFilled && charCount <= MAX_LENGTH && (!isGroupMode || !preview || preview.eligibleCount > 0);

  return (
    <SendDialogShell
      onClose={props.onClose}
      maxWidth="sm"
      title={getTitle()}
      isComplete={!!result}
      resultContent={renderResult()}
      sending={sending}
      canSend={canSend}
      onSend={handleSend}
      closeLabel={Locale.label("common.close")}
      cancelLabel={Locale.label("common.cancel")}
      sendLabel={Locale.label("groups.sendTextDialog.send")}
      sendingLabel={Locale.label("groups.sendTextDialog.sending")}
    >
      {renderPreview()}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error === "no_provider" ? Locale.label("groups.sendTextDialog.noProvider") : error.includes("insufficient_credits")
            ? <>{Locale.label("groups.sendTextDialog.insufficientCredits")} <a href="https://ministrystuff.org" target="_blank" rel="noopener noreferrer">{Locale.label("groups.sendTextDialog.insufficientCreditsLink")}</a></>
            : error}
        </Alert>
      )}
      {isWhatsApp && !whatsApp.isLoading && (
        <WhatsAppTemplatePicker
          templates={approved.filter((t) => !starters.some((s) => s.name === t.name))}
          canWriteOwn={canWriteOwn}
          loadFailed={whatsApp.isError || !!whatsApp.data?.error}
          selected={whatsAppTemplate}
          values={blankValues}
          disabled={sending}
          onSelect={(t) => { setWhatsAppTemplate(t); setBlankValues({}); focusedBlank.current = ""; }}
          onChange={setBlankValues}
          onFocusBlank={(blank) => { focusedBlank.current = blank; }}
        />
      )}
      {showMessage && (templates.length > 0 || UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) && (
        <Box sx={{ mb: 2, display: "flex", alignItems: "center", gap: 1 }}>
          {templates.length > 0 && (
            <FormControl sx={{ flex: 1 }}>
              <InputLabel id="text-template-label">{Locale.label("groups.sendTextDialog.loadTemplate")}</InputLabel>
              <Select
                labelId="text-template-label"
                label={Locale.label("groups.sendTextDialog.loadTemplate")}
                value={selectedTemplateId}
                onChange={(e: SelectChangeEvent) => handleTemplateSelect(e.target.value)}
                disabled={sending}
              >
                <MenuItem value=""><em>{Locale.label("groups.sendEmailDialog.none")}</em></MenuItem>
                {templates.map((t) => <MenuItem key={t.id} value={t.id}>{t.name}</MenuItem>)}
              </Select>
            </FormControl>
          )}
          {UserHelper.checkAccess(Permissions.membershipApi.settings.edit) && <a href={withBase("/settings/email-templates")} style={{ whiteSpace: "nowrap" }}>{Locale.label("groups.sendTextDialog.manageTemplates")}</a>}
        </Box>
      )}
      {showMessage && <TextField
        fullWidth
        multiline
        minRows={3}
        maxRows={6}
        label={Locale.label("groups.sendTextDialog.messageLabel")}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        disabled={sending}
        inputRef={inputRef}
        inputProps={{ maxLength: MAX_LENGTH }}
      />}
      <Typography variant="caption" color="text.secondary" sx={{ mt: 1, mb: 0.5, display: "block" }}>
        {Locale.label("groups.sendTextDialog.mergeFieldHint")}
      </Typography>
      <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap data-testid="text-merge-fields">
        {mergeFields.map(f => (
          <Chip key={f.key} label={Locale.label(f.label)} size="small" variant="outlined" disabled={sending} onMouseDown={keepFocus} onClick={() => insertMergeField(f.key)} sx={{ cursor: "pointer" }} />
        ))}
      </Stack>
      <Typography variant="caption" color="textSecondary" sx={{ mt: 1, display: "block" }}>
        {isWhatsApp ? Locale.label("groups.whatsAppTemplatePicker.characters").replace("{count}", charCount.toString()).replace("{max}", MAX_LENGTH.toString()) : (charCount !== 1
          ? Locale.label("groups.sendTextDialog.characterCount")
          : Locale.label("groups.sendTextDialog.characterCountSingular")
        ).replace("{count}", charCount.toString()).replace("{segments}", segmentCount.toString())}
      </Typography>
    </SendDialogShell>
  );
};
