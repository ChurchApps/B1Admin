import React from "react";
import { Alert, FormControl, IconButton, InputLabel, MenuItem, Select, Snackbar, TextField, Grid, Stack, Switch, Typography } from "@mui/material";
import HelpIcon from "@mui/icons-material/Help";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import { Controller, FormProvider, useForm } from "react-hook-form";
import { ApiHelper, Locale, UniqueIdHelper, UserHelper } from "@churchapps/apphelper";
import { listPaymentProviders, getPaymentProvider } from "@churchapps/apphelper/donations";
import { type ChurchInterface } from "@churchapps/helpers";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { type PaymentGatewaysInterface } from "../../helpers";
import { CurrencyDefaults } from "../../helpers/CurrencyDefaults";
import { givingSettingsToSave, givingValues, type ChurchSettings, type GivingFormValues } from "./givingSettings";
import { FeeOptionsSettingsEdit } from "./FeeOptionsSettingsEdit";
import { StatementFormatSettingsEdit } from "./StatementFormatSettingsEdit";

interface Props {
  churchId: string;
  settings: ChurchSettings;
  gateway?: PaymentGatewaysInterface;
  saveTrigger: Date | null;
  churchInfo?: ChurchInterface;
  onError?: (errors: string[]) => void;
  onSaveComplete?: (ok: boolean) => void;
}

const isProd = process.env.REACT_APP_STAGE === "prod";

// Every ISO currency the browser knows, for churches that record gifts without an online giving provider.
const allCurrencies = (): string[] => {
  const iso: string[] = Intl.supportedValuesOf?.("currency") || [];
  if (iso.length) return iso.map((c) => c.toLowerCase());
  const union = new Set<string>(["usd"]);
  listPaymentProviders().forEach((p) => { if (Array.isArray(p.descriptor.currencies)) p.descriptor.currencies.forEach((c) => union.add(c)); });
  return Array.from(union).sort();
};

export const GivingSettingsEdit: React.FC<Props> = (props) => {
  "use no memo";
  const { gateway, settings, churchId } = props;
  const [errors, setErrors] = React.useState<string[]>([]);
  const [copySnackbar, setCopySnackbar] = React.useState(false);

  const initialCurrency = (gateway ? gateway.currency || "usd" : settings.get("currency")?.value || CurrencyDefaults.currencyForCountry(props.churchInfo?.country) || "usd").toLowerCase();
  const fees = gateway?.provider ? getPaymentProvider(gateway.provider).descriptor.defaultFees?.[initialCurrency] : undefined;
  const form = useForm<GivingFormValues>({
    defaultValues: {
      ...givingValues(settings, fees),
      provider: gateway?.provider || "",
      publicKey: gateway?.publicKey || "",
      privateKey: "",
      webhookKey: "",
      payFees: gateway?.payFees || false,
      environment: gateway?.environment || "production",
      currency: initialCurrency
    }
  });
  const { register, control, watch, getValues, setValue } = form;
  const provider = watch("provider");
  const currency = watch("currency");
  const environment = watch("environment");

  // Detect unknown providers to suppress wrong fields instead of silently showing Stripe labels.
  const knownProvider = !provider || listPaymentProviders().some((p) => p.descriptor.adminValue?.toLowerCase() === String(provider).toLowerCase());
  const descriptor = (provider && knownProvider) ? getPaymentProvider(provider).descriptor : undefined;
  const providerOptions = listPaymentProviders().filter((p) => p.descriptor.selectableInAdmin && (!p.descriptor.betaOnly || !isProd || p.descriptor.adminValue === provider));

  const webhookUrl = React.useMemo(() => {
    if (!props.churchId || (!descriptor?.keyLabels.webhook && !descriptor?.webhookInstructionsKey)) return "";
    const base = ApiHelper.getConfig("GivingApi")?.url?.replace(/\/+$/, "") || "";
    return base ? base + "/donate/webhook/" + getPaymentProvider(provider).key + "?churchId=" + props.churchId : "";
  }, [props.churchId, provider, descriptor?.keyLabels.webhook, descriptor?.webhookInstructionsKey]);

  const signupHref = descriptor?.signupUrl
    ? descriptor.signupUrl(props.churchInfo, { ...UserHelper.user, contactInfo: UserHelper.person?.contactInfo })
    : undefined;

  const copyWebhookUrl = () => {
    navigator.clipboard.writeText(webhookUrl).then(() => setCopySnackbar(true)).catch(() => {});
  };

  const save = async () => {
    try {
      const values = getValues();
      if (values.provider === "") {
        if (!UniqueIdHelper.isMissing(gateway?.id)) await ApiHelper.delete("/gateways/" + gateway?.id, "GivingApi");
      } else {
        const providerChanged = !!gateway && gateway.provider !== values.provider;
        if ((!gateway || providerChanged) && values.privateKey === "") {
          const message = Locale.label("settings.givingSettingsEdit.privateKeyRequired");
          setErrors([message]);
          if (props.onError) props.onError([message]);
          props.onSaveComplete?.(false);
          return;
        }
        const gw: PaymentGatewaysInterface = gateway ? { ...gateway } : { churchId };
        gw.provider = values.provider;
        const known = getPaymentProvider(values.provider).descriptor;
        gw.publicKey = known.keyLabels.public ? values.publicKey : "";
        if (known.environments) gw.environment = values.environment;
        else if (providerChanged) gw.environment = null;
        gw.payFees = values.payFees;
        gw.currency = String(values.currency || "usd").toLowerCase();
        if (values.privateKey !== "") gw.privateKey = values.privateKey;
        if (values.webhookKey !== "") gw.webhookKey = values.webhookKey;
        // Post even when nothing changed: the Api rebuilds the provider's webhook on save, which is how an older church picks up new events.
        await ApiHelper.post("/gateways", [gw], "GivingApi");
      }
      // The church currency lives in settings too, so it survives without a provider.
      await ApiHelper.post("/settings", givingSettingsToSave(churchId, settings, values), "MembershipApi");
      setErrors([]);
      props.onSaveComplete?.(true);
    } catch (error) {
      let message = Locale.label("settings.givingSettingsEdit.saveError");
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

  React.useEffect(() => {
    if (props.saveTrigger !== null) save();
  }, [props.saveTrigger]);

  // Only Kingdom Funding keeps a signing key the church enters. An Api that doesn't report the key leaves this undefined.
  const missingWebhookKey = provider.toLowerCase() === "kingdomfunding" && gateway?.provider?.toLowerCase() === "kingdomfunding" && gateway.webhookKeyConfigured === false;

  // The list can't show a currency the new provider lacks, so move to one it has instead of saving a hidden value.
  const changeProvider = (value: string) => {
    const accepted = listPaymentProviders().find((p) => p.descriptor.adminValue === value)?.descriptor.currencies;
    if (Array.isArray(accepted) && accepted.length && !accepted.includes(String(getValues("currency")).toLowerCase())) {
      const local = CurrencyDefaults.currencyForCountry(props.churchInfo?.country);
      setValue("currency", local && accepted.includes(local) ? local : accepted[0]);
    }
  };

  const getKeys = () => {
    if (!descriptor) return null;
    const publicLabel = descriptor.keyLabels.public ? Locale.label(descriptor.keyLabels.public) : "";
    const privateLabel = Locale.label(descriptor.keyLabels.private);
    return (
      <>
        {publicLabel && (
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth label={publicLabel} placeholder={Locale.label("placeholders.giving.publicKey")} {...register("publicKey")} />
          </Grid>
        )}
        {descriptor.environments && (
          <Grid size={{ xs: 12, md: 4 }}>
            <Controller
              control={control}
              name="environment"
              render={({ field }) => (
                <TextField select fullWidth label={Locale.label("settings.givingSettingsEdit.environment")} data-testid="gateway-environment" {...field}>
                  <MenuItem value="production">{Locale.label("settings.givingSettingsEdit.environmentLive")}</MenuItem>
                  <MenuItem value="sandbox">{Locale.label("settings.givingSettingsEdit.environmentTest")}</MenuItem>
                </TextField>
              )}
            />
          </Grid>
        )}
        <Grid size={{ xs: 12, md: 4 }}>
          <TextField fullWidth label={privateLabel} placeholder={Locale.label("settings.giving.secretPlaceholder")} type="password" {...register("privateKey")} />
        </Grid>
        {descriptor.keyLabels.webhook && (
          <Grid size={{ xs: 12, md: 4 }}>
            <TextField fullWidth label={Locale.label(descriptor.keyLabels.webhook)} placeholder={Locale.label("settings.giving.secretPlaceholder")} type="password" helperText={Locale.label("settings.givingSettingsEdit.webhookKeyHelper")} {...register("webhookKey")} />
          </Grid>
        )}
        {descriptor.environments && environment === "sandbox" && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="info" data-testid="gateway-test-mode">{Locale.label("settings.givingSettingsEdit.environmentTestHelp")}</Alert>
          </Grid>
        )}
        {missingWebhookKey && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="warning" data-testid="webhook-key-missing">{Locale.label("settings.givingSettingsEdit.webhookKeyMissing")}</Alert>
          </Grid>
        )}
        <Grid size={{ xs: 12 }}>
          <Stack direction="row" alignItems="center">
            <Typography>{Locale.label("settings.givingSettingsEdit.transFee")}</Typography>
            <AppIconButton label={Locale.label("settings.givingSettingsEdit.forceMsg")} icon={<HelpIcon />} data-testid="force-ssl-help-button" />
            <Controller
              control={control}
              name="payFees"
              render={({ field }) => <Switch checked={!!field.value} onChange={(ev) => field.onChange(ev.target.checked)} />}
            />
          </Stack>
        </Grid>
      </>
    );
  };

  const getCurrency = () => {
    if (provider && !knownProvider) return null;
    const currencyOptions = Array.isArray(descriptor?.currencies) && descriptor!.currencies.length ? descriptor!.currencies : allCurrencies();
    return (
      <Grid size={{ xs: 12, md: 4 }}>
        <Typography variant="body2" color="textSecondary" component="div" sx={{ mb: 1 }}>
          {descriptor?.currencyHelpUrl
            ? <>{Locale.label("settings.givingSettingsEdit.currencyHelper").replace("{provider}", descriptor.label)} <a href={descriptor.currencyHelpUrl} target="_blank" rel="noopener noreferrer">{Locale.label("settings.givingSettingsEdit.providerDashboard", "{provider} Dashboard").replace("{provider}", descriptor.label)}</a></>
            : Locale.label("settings.givingSettingsEdit.currencyHelperNoProvider")}
        </Typography>
        <Controller
          control={control}
          name="currency"
          render={({ field }) => (
            <FormControl fullWidth>
              <InputLabel>{Locale.label("settings.givingSettingsEdit.currency")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("settings.givingSettingsEdit.currency") }}
                data-testid="church-currency-select"
                {...field}
                value={currencyOptions.includes(String(field.value || "").toLowerCase()) ? String(field.value).toLowerCase() : (currencyOptions[0] || "")}
                onChange={(e) => field.onChange(e.target.value)}
                label={Locale.label("settings.givingSettingsEdit.currency")}
              >
                {currencyOptions.map((c) => <MenuItem key={c} value={c}>{c.toUpperCase()}</MenuItem>)}
              </Select>
            </FormControl>
          )}
        />
      </Grid>
    );
  };

  return (
    <>
      {errors.length > 0 && <Alert severity="error" sx={{ mb: 2 }}>{errors.map((msg) => <div key={msg}>{msg}</div>)}</Alert>}
      <Typography variant="h3" component="h3">{Locale.label("settings.givingSettingsEdit.paymentGatewaySection")}</Typography>
      <Grid container spacing={3} marginBottom={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <Controller
            control={control}
            name="provider"
            render={({ field }) => (
              <FormControl fullWidth>
                <InputLabel>{Locale.label("settings.givingSettingsEdit.prov")}</InputLabel>
                <Select inputProps={{ "aria-label": Locale.label("settings.givingSettingsEdit.prov") }} {...field} onChange={(e) => { changeProvider(e.target.value); field.onChange(e); }} label={Locale.label("settings.givingSettingsEdit.prov")}>
                  <MenuItem value="">{Locale.label("settings.givingSettingsEdit.none")}</MenuItem>
                  {providerOptions.map((p) => (
                    <MenuItem key={p.key} value={p.descriptor.adminValue}>{p.descriptor.label}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            )}
          />
        </Grid>
        {provider && !knownProvider && (
          <Grid size={{ xs: 12 }}>
            <Alert severity="warning">{Locale.label("settings.givingSettingsEdit.unknownProvider").replace("{provider}", provider)}</Alert>
          </Grid>
        )}
        {descriptor && (descriptor.setupInstructionsKey || signupHref) && (
          <Grid size={{ xs: 12 }}>
            <Typography variant="body2" color="textSecondary" component="div">
              {descriptor.setupInstructionsKey ? Locale.label(descriptor.setupInstructionsKey) : ""}
              {signupHref && <> <a href={signupHref} target="_blank" rel="noopener noreferrer">{descriptor.label}</a></>}
            </Typography>
            {webhookUrl && (
              <Typography variant="body2" color="textSecondary" component="div" sx={{ mt: 1 }}>
                {Locale.label(descriptor.webhookInstructionsKey || "settings.givingSettingsEdit.kfWebhookInstructions")} <code style={{ wordBreak: "break-all" }}>{webhookUrl}</code>
                <IconButton size="small" onClick={copyWebhookUrl} aria-label={Locale.label("settings.givingSettingsEdit.copyWebhookUrl")} sx={{ ml: 0.5, verticalAlign: "middle" }}>
                  <ContentCopyIcon fontSize="small" />
                </IconButton>
              </Typography>
            )}
          </Grid>
        )}
        {getKeys()}
        {getCurrency()}
      </Grid>
      <Typography variant="h3" component="h3" sx={{ mt: 2 }}>{Locale.label("settings.givingSettingsEdit.feesAndStatementsSection")}</Typography>
      <FormProvider {...form}>
        <FeeOptionsSettingsEdit settings={settings} provider={provider} currency={currency} />
        <StatementFormatSettingsEdit />
      </FormProvider>
      <Snackbar open={copySnackbar} autoHideDuration={2500} onClose={() => setCopySnackbar(false)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        <Alert severity="success" variant="filled" onClose={() => setCopySnackbar(false)}>{Locale.label("settings.givingSettingsEdit.webhookUrlCopied")}</Alert>
      </Snackbar>
    </>
  );
};
