import React from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { Checkbox, FormControl, FormControlLabel, FormHelperText, Grid, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { ApiHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import { type FundInterface } from "@churchapps/helpers";
import { type CampaignInterface } from "../../helpers";
import { FormCard } from "../../components/ui";
import { useErrorSummary, useConfirmDelete } from "../../hooks";
import { AppDatePicker } from "../../components";
import { CustomSlot, useEditScreenFields, useFormCustomization, type ResolvedFieldOverride, useCustomValuesSaver } from "../../customizations";

// A required override only applies to a field that shows.
const requiredRule = (o: ResolvedFieldOverride, nativeRequired: boolean, message: string) => {
  if (o.hidden) return {};
  if (o.required === undefined) return nativeRequired ? { required: message } : {};
  return o.required ? { required: message } : {};
};
const requiredMessage = (label: string) => Locale.label("common.fieldRequired").replace("{label}", label);

interface Props {
  campaign: CampaignInterface;
  funds: FundInterface[];
  updatedFunction: () => void;
  // Called instead of updatedFunction after a delete, so a page showing this campaign can leave it.
  deletedFunction?: () => void;
}

interface CampaignFormValues {
  name: string;
  fundId: string;
  goalAmount: number | string; // a number from reset(), a string once the field is edited
  startDate: string;
  endDate: string;
  description: string;
  showPublic: boolean;
  allowSelfPledge: boolean;
}

// The Api clears a campaign's end date when it is sent as null.
type CampaignToSave = Omit<CampaignInterface, "endDate"> & { endDate?: string | null };

export const CampaignEdit: React.FC<Props> = (props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const { control, register, handleSubmit, reset, formState } = useForm<CampaignFormValues>({ defaultValues: { name: "", fundId: "", goalAmount: "", startDate: "", endDate: "", description: "", showPublic: false, allowSelfPledge: false } });
  const e = formState.errors;
  const summaryErrors = useErrorSummary(formState.errors, ["name", "fundId", "startDate"]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const [customErrors, setCustomErrors] = React.useState<string[]>([]);
  const campaignId = props.campaign?.id || null;
  const extra = useEditScreenFields({ screenId: "campaign.edit", entityId: campaignId, record: props.campaign });
  const saveCustomValues = useCustomValuesSaver(extra);
  // showIf sees the signed-in user, the campaign as typed and the custom values being edited.
  const cv = useWatch({ control });
  const fc = useFormCustomization("campaign.edit", { ...extra.scope, campaign: { ...((extra.scope.campaign as object) || {}), ...cv } });
  const nameO = fc.field("campaign.name");
  const fundO = fc.field("campaign.fundId");
  const goalO = fc.field("campaign.goalAmount");
  const startO = fc.field("campaign.startDate");
  const endO = fc.field("campaign.endDate");
  const descriptionO = fc.field("campaign.description");
  const publicO = fc.field("campaign.showPublic");
  const selfPledgeO = fc.field("campaign.allowSelfPledge");
  const readOnlyInput = (o: ResolvedFieldOverride) => (o.readOnly ? { readOnly: true } : undefined);

  React.useEffect(() => {
    reset({
      name: props.campaign?.name ?? "",
      fundId: props.campaign?.fundId ?? "",
      goalAmount: props.campaign?.goalAmount ?? "",
      startDate: props.campaign?.startDate?.toString().split("T")[0] ?? "",
      endDate: props.campaign?.endDate?.toString().split("T")[0] ?? "",
      description: props.campaign?.description ?? "",
      showPublic: props.campaign?.showPublic ?? false,
      allowSelfPledge: props.campaign?.allowSelfPledge ?? false
    });
  }, [props.campaign, reset]);

  const onValid = async (values: CampaignFormValues) => {
    const errs = extra.validate();
    setCustomErrors(errs);
    if (errs.length) return;
    const campaign: CampaignToSave = extra.applyNative({
      ...props.campaign,
      name: values.name.trim(),
      fundId: values.fundId,
      goalAmount: values.goalAmount === "" ? undefined : parseFloat(String(values.goalAmount)),
      startDate: values.startDate,
      endDate: values.endDate === "" ? null : values.endDate,
      description: values.description,
      showPublic: values.showPublic,
      allowSelfPledge: values.allowSelfPledge
    });
    const saved: CampaignInterface[] = await ApiHelper.post("/campaigns", [campaign], "GivingApi");
    const id = saved?.[0]?.id || props.campaign?.id;
    await saveCustomValues(id);
    props.updatedFunction();
  };

  const handleDelete = async () => {
    if (await confirm(Locale.label("donations.campaignEdit.confirmMsg"))) {
      ApiHelper.delete("/campaigns/" + props.campaign.id, "GivingApi").then(() => (props.deletedFunction || props.updatedFunction)());
    }
  };

  return (
    <>
      {ConfirmDialogElement}
      <FormCard
        id="campaignBox"
        icon="flag"
        title={props.campaign?.id ? Locale.label("common.edit") : Locale.label("donations.campaignsPage.addCampaign")}
        onCancel={props.updatedFunction}
        onSave={handleSubmit(onValid)}
        onDelete={props.campaign?.id ? handleDelete : undefined}
        help="docs/b1-admin/donations/">
        <ErrorMessages errors={customErrors.length ? [...summaryErrors, ...customErrors] : summaryErrors} />
        {!nameO.hidden && <TextField fullWidth label={nameO.label ?? Locale.label("common.name")} placeholder={nameO.placeholder} data-testid="campaign-name-input" error={!!e.name} helperText={e.name?.message ?? nameO.helperText} inputProps={readOnlyInput(nameO)} {...register("name", requiredRule(nameO, true, Locale.label("donations.campaignEdit.errBlank")))} />}
        {!fundO.hidden && (
          <FormControl fullWidth error={!!e.fundId}>
            <InputLabel id="campaign-fund-label">{fundO.label ?? Locale.label("donations.campaignEdit.fund")}</InputLabel>
            <Controller
              name="fundId"
              control={control}
              rules={requiredRule(fundO, true, Locale.label("donations.campaignEdit.errFund"))}
              render={({ field }) => (
                <Select {...field} labelId="campaign-fund-label" label={fundO.label ?? Locale.label("donations.campaignEdit.fund")} data-testid="campaign-fund-select" readOnly={fundO.readOnly}>
                  {props.funds.map((f) => <MenuItem key={f.id} value={f.id}>{f.name}</MenuItem>)}
                </Select>
              )}
            />
            {fundO.helperText && <FormHelperText>{fundO.helperText}</FormHelperText>}
          </FormControl>
        )}
        {!goalO.hidden && <TextField fullWidth type="number" inputProps={goalO.readOnly ? { step: "0.01", min: "0", readOnly: true } : { step: "0.01", min: "0" }} label={goalO.label ?? Locale.label("donations.campaignEdit.goalAmount")} placeholder={goalO.placeholder} helperText={e.goalAmount?.message ?? goalO.helperText} error={!!e.goalAmount} data-testid="campaign-goal-input" {...register("goalAmount", requiredRule(goalO, false, requiredMessage(goalO.label ?? Locale.label("donations.campaignEdit.goalAmount"))))} />}
        {!startO.hidden && (
          <Controller name="startDate" control={control} rules={requiredRule(startO, true, Locale.label("donations.campaignEdit.errStartDate"))} render={({ field }) => (
            <AppDatePicker fullWidth InputLabelProps={{ shrink: true }} label={startO.label ?? Locale.label("donations.campaignEdit.startDate")} data-testid="campaign-start-date" error={!!e.startDate} helperText={e.startDate?.message ?? startO.helperText} {...field} disabled={startO.readOnly ?? field.disabled} />
          )} />
        )}
        {!endO.hidden && (
          <Controller name="endDate" control={control} rules={requiredRule(endO, false, requiredMessage(endO.label ?? Locale.label("donations.campaignEdit.endDate")))} render={({ field }) => (
            <AppDatePicker fullWidth InputLabelProps={{ shrink: true }} label={endO.label ?? Locale.label("donations.campaignEdit.endDate")} data-testid="campaign-end-date" error={!!e.endDate} helperText={e.endDate?.message ?? endO.helperText} {...field} disabled={endO.readOnly ?? field.disabled} />
          )} />
        )}
        {!descriptionO.hidden && <TextField fullWidth multiline rows={3} label={descriptionO.label ?? Locale.label("donations.campaignEdit.description")} placeholder={descriptionO.placeholder} helperText={e.description?.message ?? descriptionO.helperText} error={!!e.description} inputProps={readOnlyInput(descriptionO)} data-testid="campaign-description-input" {...register("description", requiredRule(descriptionO, false, requiredMessage(descriptionO.label ?? Locale.label("donations.campaignEdit.description"))))} />}
        {!publicO.hidden && (
          <FormControlLabel
            control={
              <Controller name="showPublic" control={control} render={({ field }) => (
                <Checkbox {...field} checked={!!field.value} disabled={publicO.readOnly ?? field.disabled} data-testid="campaign-show-public-checkbox" name="showPublic" />
              )} />
            }
            label={publicO.label ?? Locale.label("donations.campaignEdit.showPublic")}
          />
        )}
        {!selfPledgeO.hidden && (
          <FormControlLabel
            control={
              <Controller name="allowSelfPledge" control={control} render={({ field }) => (
                <Checkbox {...field} checked={!!field.value} disabled={selfPledgeO.readOnly ?? field.disabled} data-testid="campaign-self-pledge-checkbox" name="allowSelfPledge" />
              )} />
            }
            label={selfPledgeO.label ?? Locale.label("donations.campaignEdit.allowSelfPledge")}
          />
        )}
        <CustomSlot screenId="campaign.edit" slot="fields.extra" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={2}>{c}</Grid>} />
      </FormCard>
    </>
  );
};
