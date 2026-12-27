import React from "react";
import { FormControl, InputLabel, MenuItem, Select, TextField, Grid, Typography, type SelectChangeEvent } from "@mui/material";
import { ApiHelper, ErrorMessages, UniqueIdHelper, Locale } from "@churchapps/apphelper";
import { type TextingProviderInterface } from "@churchapps/helpers";
import { MINISTRYSTUFF_ENABLED } from "../../helpers/MinistryStuffFlag";
import { WhatsAppNumberPanel } from "./WhatsAppNumberPanel";
import { WhatsAppTemplatesPanel } from "./WhatsAppTemplatesPanel";

interface Props {
  churchId: string;
  saveTrigger: Date | null;
  onError?: (errors: string[]) => void;
  onSaveComplete?: (ok: boolean) => void;
}

export const TextingSettingsEdit: React.FC<Props> = (props) => {
  const [textingProvider, setTextingProvider] = React.useState<TextingProviderInterface | null>(null);
  const [provider, setProvider] = React.useState("");
  const [apiKey, setApiKey] = React.useState("");
  const [apiSecret, setApiSecret] = React.useState("");
  const [fromNumber, setFromNumber] = React.useState("");
  const [errors, setErrors] = React.useState<string[]>([]);
  const [inboundUrl, setInboundUrl] = React.useState("");
  const [verifyToken, setVerifyToken] = React.useState("");
  const [credits, setCredits] = React.useState<{ supported?: boolean; hasCredits?: boolean; remaining?: number } | null>(null);

  React.useEffect(() => {
    if (provider === "MinistryStuff" && textingProvider?.provider === "MinistryStuff") {
      ApiHelper.get("/texting/credits", "MessagingApi").then(setCredits).catch(() => setCredits(null));
    } else setCredits(null);
  }, [provider, textingProvider]);

  const isSavedProvider = (name: string) => name.toLowerCase() === (textingProvider?.provider || "").toLowerCase();

  // Another provider's keys must never be sent to this one, so its fields start empty.
  const changeProvider = (name: string) => {
    const saved = isSavedProvider(name) ? textingProvider : null;
    setProvider(name);
    setApiKey(saved?.apiKey || "");
    setApiSecret(saved?.apiSecret || "");
    setFromNumber(saved?.fromNumber || "");
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> | SelectChangeEvent) => {
    e.preventDefault();
    switch (e.target.name) {
      case "provider": changeProvider(e.target.value); break;
      case "apiKey": setApiKey(e.target.value); break;
      case "apiSecret": setApiSecret(e.target.value); break;
      case "fromNumber": setFromNumber(e.target.value); break;
    }
  };

  const getKeys = () => {
    if (provider === "" || provider === "MinistryStuff") return null;
    if (provider === "TextInChurch" || provider === "Clearstream") {
      return (
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField fullWidth name="apiKey" label={Locale.label("settings.textingSettingsEdit.apiKey")} value={apiKey} onChange={handleChange} type="password" />
        </Grid>
      );
    }
    if (provider === "Nalo") {
      return (
        <>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth name="apiKey" label={Locale.label("settings.textingSettingsEdit.apiKey")} value={apiKey} onChange={handleChange} type="password" />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth name="fromNumber" label={Locale.label("settings.textingSettingsEdit.senderId")} value={fromNumber} onChange={handleChange} slotProps={{ htmlInput: { maxLength: 11 } }} />
          </Grid>
        </>
      );
    }
    if (provider === "Twilio") {
      return (
        <>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="apiKey" label={Locale.label("settings.textingSettingsEdit.accountSid")} value={apiKey} onChange={handleChange} type="password" />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="apiSecret" label={Locale.label("settings.textingSettingsEdit.authToken")} value={apiSecret} onChange={handleChange} type="password" />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="fromNumber" label={Locale.label("settings.textingSettingsEdit.fromNumber")} value={fromNumber} onChange={handleChange} placeholder="+15551234567" />
          </Grid>
        </>
      );
    }
    if (provider === "WhatsApp") {
      return (
        <>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="apiKey" label={Locale.label("settings.textingSettingsEdit.accessToken")} value={apiKey} onChange={handleChange} type="password" />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="apiSecret" label={Locale.label("settings.textingSettingsEdit.businessAccountId")} value={apiSecret} onChange={handleChange} />
          </Grid>
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth name="fromNumber" label={Locale.label("settings.textingSettingsEdit.phoneNumberId")} value={fromNumber} onChange={handleChange} helperText={Locale.label("settings.textingSettingsEdit.phoneNumberIdHelper")} />
          </Grid>
        </>
      );
    }
    // Default: show both key and secret
    return (
      <>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField fullWidth name="apiKey" label={Locale.label("settings.textingSettingsEdit.apiKey")} value={apiKey} onChange={handleChange} type="password" />
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <TextField fullWidth name="apiSecret" label={Locale.label("settings.textingSettingsEdit.apiSecret")} value={apiSecret} onChange={handleChange} type="password" />
        </Grid>
      </>
    );
  };

  const save = async () => {
    try {
      if (provider === "") {
        if (!UniqueIdHelper.isMissing(textingProvider?.id)) await ApiHelper.delete("/texting/providers/" + textingProvider?.id, "MessagingApi");
      } else {
        const tp: TextingProviderInterface = textingProvider === null ? { churchId: props.churchId } : { ...textingProvider };
        if (!isSavedProvider(provider)) {
          tp.apiKey = "";
          tp.apiSecret = "";
          tp.fromNumber = "";
        }
        tp.provider = provider;
        if (apiKey !== "" && apiKey !== "********") tp.apiKey = apiKey;
        if (apiSecret !== "" && apiSecret !== "********") tp.apiSecret = apiSecret;
        tp.fromNumber = (provider === "Nalo" || provider === "Twilio" || provider === "WhatsApp") ? fromNumber.trim() : tp.fromNumber;
        tp.enabled = true;
        await ApiHelper.post("/texting/providers", [tp], "MessagingApi");
      }
      setErrors([]);
      props.onSaveComplete?.(true);
    } catch (error) {
      let message = Locale.label("settings.textingSettingsEdit.saveError");
      if (error instanceof Error && error.message) {
        try {
          const parsed = JSON.parse(error.message);
          message = parsed.message || error.message;
        } catch {
          message = error.message;
        }
      }
      setErrors([message]);
      if (props.onError) props.onError([message]);
      props.onSaveComplete?.(false);
    }
  };

  const checkSave = () => {
    if (props.saveTrigger !== null) save();
  };

  const loadData = async () => {
    const providers = await ApiHelper.get("/texting/providers", "MessagingApi");
    if (providers.length === 0) {
      setTextingProvider(null);
      setProvider("");
      setApiKey("");
      setApiSecret("");
      setFromNumber("");
    } else {
      setTextingProvider(providers[0]);
      ApiHelper.get("/texting/inboundUrl", "MessagingApi").then((d: { url?: string; verifyToken?: string }) => { setInboundUrl(d?.url || ""); setVerifyToken(d?.verifyToken || ""); }).catch(() => setInboundUrl(""));
      setProvider(providers[0].provider || "");
      setApiKey(providers[0].apiKey || "");
      setApiSecret(providers[0].apiSecret || "");
      setFromNumber(providers[0].fromNumber || "");
    }
  };

  React.useEffect(() => {
    if (!UniqueIdHelper.isMissing(props.churchId)) loadData();
  }, [props.churchId]);
  React.useEffect(checkSave, [props.saveTrigger]);

  return (
    <>
      <ErrorMessages errors={errors} />
      <Grid container spacing={3} marginBottom={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <FormControl fullWidth>
            <InputLabel>{Locale.label("settings.textingSettingsEdit.provider")}</InputLabel>
            <Select inputProps={{ "aria-label": Locale.label("settings.textingSettingsEdit.provider") }} name="provider" label={Locale.label("settings.textingSettingsEdit.provider")} value={provider || ""} onChange={handleChange}>
              <MenuItem value="">{Locale.label("settings.textingSettingsEdit.none")}</MenuItem>
              {MINISTRYSTUFF_ENABLED && <MenuItem value="MinistryStuff">{Locale.label("settings.textingSettingsEdit.ministryStuff")}</MenuItem>}
              <MenuItem value="Clearstream">{Locale.label("settings.textingSettingsEdit.clearstream")}</MenuItem>
              <MenuItem value="TextInChurch">{Locale.label("settings.textingSettingsEdit.textInChurch")}</MenuItem>
              <MenuItem value="Nalo">{Locale.label("settings.textingSettingsEdit.nalo")}</MenuItem>
              <MenuItem value="Twilio">{Locale.label("settings.textingSettingsEdit.twilio")}</MenuItem>
              <MenuItem value="WhatsApp">{Locale.label("settings.textingSettingsEdit.whatsApp")}</MenuItem>
            </Select>
          </FormControl>
        </Grid>
        {provider === "Clearstream" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {Locale.label("settings.textingSettingsEdit.clearstreamHelper")} <a href="https://app.clearstream.io/settings/api/keys" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.clearstreamHelperLink")}</a> {Locale.label("settings.textingSettingsEdit.clearstreamHelperSuffix")}
            </Typography>
          </Grid>
        )}
        {provider === "MinistryStuff" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {credits?.supported && credits?.hasCredits
                ? Locale.label("settings.textingSettingsEdit.ministryStuffActive").replace("{}", String(credits.remaining ?? 0))
                : Locale.label("settings.textingSettingsEdit.ministryStuffHelper")}{" "}
              <a href="https://ministrystuff.org" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.ministryStuffHelperLink")}</a>
            </Typography>
          </Grid>
        )}
        {provider === "TextInChurch" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {Locale.label("settings.textingSettingsEdit.textInChurchHelper")} <a href="https://textinchurch.com/support" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.textInChurchHelperLink")}</a> {Locale.label("settings.textingSettingsEdit.textInChurchHelperSuffix")}
            </Typography>
          </Grid>
        )}
        {provider === "Nalo" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {Locale.label("settings.textingSettingsEdit.naloHelper")} <a href="https://www.nalosolutions.com" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.naloHelperLink")}</a>
            </Typography>
          </Grid>
        )}
        {provider === "Twilio" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {Locale.label("settings.textingSettingsEdit.twilioHelper")} <a href="https://console.twilio.com" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.twilioHelperLink")}</a> {Locale.label("settings.textingSettingsEdit.twilioHelperSuffix")}
            </Typography>
          </Grid>
        )}
        {provider === "WhatsApp" && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {Locale.label("settings.textingSettingsEdit.whatsAppHelper")} <a href="https://business.facebook.com/wa/manage/home/" target="_blank" rel="noopener noreferrer">{Locale.label("settings.textingSettingsEdit.whatsAppHelperLink")}</a> {Locale.label("settings.textingSettingsEdit.whatsAppHelperSuffix")}
            </Typography>
          </Grid>
        )}
        {getKeys()}
        {inboundUrl && textingProvider?.id && provider === textingProvider.provider && (
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth size="small" label={Locale.label("settings.textingSettingsEdit.inboundUrl")} value={inboundUrl} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} helperText={Locale.label(provider === "WhatsApp" ? "settings.textingSettingsEdit.whatsAppInboundHelper" : "settings.textingSettingsEdit.inboundUrlHelper")} data-testid="texting-inbound-url" />
          </Grid>
        )}
        {provider === "WhatsApp" && textingProvider?.id && isSavedProvider(provider) && (
          <>
            <Grid size={{ xs: 12 }}>
              <TextField fullWidth size="small" label={Locale.label("settings.textingSettingsEdit.verifyToken")} value={verifyToken} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} data-testid="texting-verify-token" />
            </Grid>
            <Grid size={{ xs: 12 }}><WhatsAppNumberPanel /></Grid>
            <Grid size={{ xs: 12 }}><WhatsAppTemplatesPanel /></Grid>
          </>
        )}
      </Grid>
    </>
  );
};
