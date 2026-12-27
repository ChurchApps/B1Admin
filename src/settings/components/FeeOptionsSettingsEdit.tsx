import { CurrencyHelper, Locale } from "@churchapps/apphelper";
import { getPaymentProvider } from "@churchapps/apphelper/donations";
import { Grid, Icon, InputAdornment, TextField, Typography } from "@mui/material";
import React from "react";
import { useFormContext } from "react-hook-form";
import type { ChurchSettings, GivingFormValues } from "./givingSettings";

interface Props {
  provider: string;
  currency: string;
  settings: ChurchSettings;
}

export const FeeOptionsSettingsEdit: React.FC<Props> = ({ provider, currency, settings }) => {
  "use no memo";
  const { register, setValue, watch } = useFormContext<GivingFormValues>();
  const descriptor = provider ? getPaymentProvider(provider).descriptor : undefined;
  const currentCurrency = (currency || "usd").toLowerCase();
  const fees = descriptor?.defaultFees?.[currentCurrency];
  const symbol = fees?.symbol || "$";
  const previousCurrency = React.useRef(currentCurrency);

  React.useEffect(() => {
    if (!fees || currentCurrency === previousCurrency.current) return;
    previousCurrency.current = currentCurrency;
    if (!settings.has("flatRateCC")) setValue("flatRateCC", String(fees.fixed));
    if (!settings.has("transFeeCC")) setValue("transFeeCC", String(fees.percent));
  }, [currentCurrency, fees, settings, setValue]);

  const feeFields = descriptor?.feeFields ?? [];
  const showStripeFields = feeFields.includes("card");
  const showPayPalFields = feeFields.includes("paypal");
  const showKFFields = feeFields.includes("kf");
  const showMobileFields = feeFields.includes("mobile");
  const showACHFields = currentCurrency === "usd";

  return (
    <Grid container spacing={2}>
      {showStripeFields && (
        <>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.creditCardFlatRate")} slotProps={{ input: { startAdornment: <InputAdornment position="start">{symbol}</InputAdornment> } }} {...register("flatRateCC")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.creditCardTransactionFee")} InputProps={{ endAdornment: <Icon fontSize="small">percent</Icon> }} {...register("transFeeCC")} />
          </Grid>
          {showACHFields && (
            <>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.achFlatRate")} InputProps={{ endAdornment: <Icon fontSize="small">percent</Icon> }} {...register("flatRateACH")} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.achHardLimit")} InputProps={{ startAdornment: <Icon fontSize="small">attach_money</Icon> }} {...register("hardLimitACH")} />
              </Grid>
            </>
          )}
        </>
      )}
      {showPayPalFields && (
        <>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.paypalFlatRate")} InputProps={{ startAdornment: <Icon fontSize="small">attach_money</Icon> }} {...register("flatRatePayPal")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.paypalTransactionFee")} InputProps={{ endAdornment: <Icon fontSize="small">percent</Icon> }} {...register("transFeePayPal")} />
          </Grid>
        </>
      )}
      {showMobileFields && (
        <>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.mobileFlatRate")} placeholder="0" slotProps={{ inputLabel: { shrink: true }, input: { startAdornment: <InputAdornment position="start">{CurrencyHelper.getCurrencySymbol(currentCurrency)}</InputAdornment> } }} {...register("flatRateMobile")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.mobileTransactionFee")} placeholder="0" slotProps={{ inputLabel: { shrink: true }, input: { endAdornment: <Icon fontSize="small">percent</Icon> } }} {...register("transFeeMobile")} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <Typography variant="caption" color="text.secondary">{Locale.label("settings.feeOptionsSettings.mobileFeeHelp")}</Typography>
          </Grid>
        </>
      )}
      {showKFFields && (
        <>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.kfFlatRate")} InputProps={{ startAdornment: <Icon fontSize="small">attach_money</Icon> }} {...register("flatRateKF")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.kfTransactionFee")} InputProps={{ endAdornment: <Icon fontSize="small">percent</Icon> }} {...register("transFeeKF")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.kfAchFlatRate")} placeholder={watch("flatRateKF")} InputLabelProps={{ shrink: true }} InputProps={{ startAdornment: <Icon fontSize="small">attach_money</Icon> }} {...register("flatRateKFACH")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth margin="dense" type="number" label={Locale.label("settings.feeOptionsSettings.kfAchTransactionFee")} placeholder={watch("transFeeKF")} InputLabelProps={{ shrink: true }} InputProps={{ endAdornment: <Icon fontSize="small">percent</Icon> }} {...register("transFeeKFACH")} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <Typography variant="caption" color="text.secondary">{Locale.label("settings.feeOptionsSettings.kfFeeHelp")}</Typography>
          </Grid>
        </>
      )}
    </Grid>
  );
};
