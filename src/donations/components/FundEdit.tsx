import React from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { Checkbox, FormControlLabel, Grid, TextField, Typography } from "@mui/material";
import { ApiHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import { type FundInterface } from "@churchapps/helpers";
import { FormCard } from "../../components/ui";
import { useErrorSummary, useConfirmDelete } from "../../hooks";
import { CustomSlot, useEditScreenFields, useFormCustomization, type ResolvedFieldOverride, useCustomValuesSaver } from "../../customizations";

// Matches the Api's funds.description column.
const DESCRIPTION_MAX = 500;

// A required override only applies to a field that shows.
const requiredRule = (o: ResolvedFieldOverride, nativeRequired: boolean, message: string) => {
  if (o.hidden) return {};
  if (o.required === undefined) return nativeRequired ? { required: message } : {};
  return o.required ? { required: message } : {};
};

interface Props {
  fund: FundInterface;
  updatedFunction: () => void;
}

interface FundFormValues {
  fundName: string;
  description: string;
  taxDeductible: boolean;
  visible: boolean;
}

export const FundEdit: React.FC<Props> = (props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const { control, register, handleSubmit, reset, watch, formState } = useForm<FundFormValues>({ defaultValues: { fundName: "", description: "", taxDeductible: true, visible: true } });
  const e = formState.errors;
  const summaryErrors = useErrorSummary(formState.errors, ["fundName", "description"]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();
  const [customErrors, setCustomErrors] = React.useState<string[]>([]);
  const fundId = props.fund?.id || null;
  const extra = useEditScreenFields({ screenId: "fund.edit", entityId: fundId, record: props.fund });
  const saveCustomValues = useCustomValuesSaver(extra);
  // showIf sees the signed-in user, the fund as typed and the custom values being edited.
  const fv = useWatch({ control });
  const fc = useFormCustomization("fund.edit", { ...extra.scope, fund: { ...((extra.scope.fund as object) || {}), name: fv.fundName, description: fv.description, taxDeductible: fv.taxDeductible, visible: fv.visible } });
  const nameO = fc.field("fund.name");
  const descriptionO = fc.field("fund.description");
  const taxO = fc.field("fund.taxDeductible");
  const visibleO = fc.field("fund.visible");

  const taxDeductible = watch("taxDeductible");
  const description = watch("description") ?? "";

  React.useEffect(() => {
    reset({ fundName: props.fund?.name ?? "", description: props.fund?.description ?? "", taxDeductible: props.fund?.taxDeductible ?? true, visible: props.fund?.visible ?? true });
  }, [props.fund, reset]);

  const onValid = async (values: FundFormValues) => {
    const errs = extra.validate();
    setCustomErrors(errs);
    if (errs.length) return;
    const fund: FundInterface = extra.applyNative({ ...props.fund, name: values.fundName.trim(), description: values.description.trim() || null, taxDeductible: values.taxDeductible, visible: values.visible });
    const saved: FundInterface[] = await ApiHelper.post("/funds", [fund], "GivingApi");
    const id = saved?.[0]?.id || props.fund?.id;
    await saveCustomValues(id);
    props.updatedFunction();
  };

  const handleDelete = async () => {
    if (await confirm(Locale.label("donations.fundEdit.confirmMsg"))) {
      ApiHelper.delete("/funds/" + props.fund.id, "GivingApi").then(() => props.updatedFunction());
    }
  };

  return (
    <>
      {ConfirmDialogElement}
      <FormCard
        id="fundsBox"
        icon="volunteer_activism"
        title={Locale.label("common.edit")}
        onCancel={props.updatedFunction}
        onSave={handleSubmit(onValid)}
        onDelete={props.fund?.id === "" ? undefined : handleDelete}
        help="docs/b1-admin/donations/">
        <ErrorMessages errors={customErrors.length ? [...summaryErrors, ...customErrors] : summaryErrors} />
        {!nameO.hidden && <TextField fullWidth label={nameO.label ?? Locale.label("common.name")} placeholder={nameO.placeholder ?? Locale.label("placeholders.fund.name")} data-testid="fund-name-input" aria-label={Locale.label("donations.fundEdit.ariaFundName")} error={!!e.fundName} helperText={e.fundName?.message ?? nameO.helperText} inputProps={nameO.readOnly ? { readOnly: true } : undefined} {...register("fundName", requiredRule(nameO, true, Locale.label("donations.fundEdit.errBlank")))} />}
        {!descriptionO.hidden && (
          <TextField
            fullWidth
            multiline
            minRows={2}
            label={descriptionO.label ?? Locale.label("donations.fundEdit.description")}
            placeholder={descriptionO.placeholder}
            data-testid="fund-description-input"
            aria-label={Locale.label("donations.fundEdit.description")}
            inputProps={descriptionO.readOnly ? { maxLength: DESCRIPTION_MAX, readOnly: true } : { maxLength: DESCRIPTION_MAX }}
            error={!!e.description}
            helperText={e.description?.message || `${descriptionO.helperText ?? Locale.label("donations.fundEdit.descriptionHelp")} (${description.length}/${DESCRIPTION_MAX})`}
            {...register("description", { ...requiredRule(descriptionO, false, Locale.label("common.fieldRequired").replace("{label}", descriptionO.label ?? Locale.label("donations.fundEdit.description"))), maxLength: { value: DESCRIPTION_MAX, message: Locale.label("donations.fundEdit.errDescriptionLength") } })} />
        )}
        {!taxO.hidden && (
          <>
            <FormControlLabel
              control={
                <Controller name="taxDeductible" control={control} render={({ field }) => (
                  <Checkbox {...field} checked={!!field.value} disabled={taxO.readOnly ?? field.disabled} sx={{ marginLeft: "5px" }} data-testid="tax-deductible-checkbox" slotProps={{ input: { "aria-label": Locale.label("donations.fundEdit.ariaTaxDeductible") } }} name="taxDeductible" />
                )} />
              }
              label={taxO.label ?? Locale.label("donations.fundEdit.taxDeductible")}
            />
            <Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 0.5 }}>
              {taxO.helperText ?? (taxDeductible ? Locale.label("donations.fundEdit.trackDonations") : Locale.label("donations.fundEdit.trackNonDonations"))}
            </Typography>
          </>
        )}
        {!visibleO.hidden && (
          <FormControlLabel
            control={
              <Controller name="visible" control={control} render={({ field }) => (
                <Checkbox {...field} checked={!!field.value} disabled={visibleO.readOnly ?? field.disabled} sx={{ marginLeft: "5px" }} data-testid="fund-visible-checkbox" slotProps={{ input: { "aria-label": Locale.label("donations.fundEdit.ariaVisible") } }} name="visible" />
              )} />
            }
            label={visibleO.label ?? Locale.label("donations.fundEdit.visible")}
          />
        )}
        <CustomSlot screenId="fund.edit" slot="fields.extra" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={2}>{c}</Grid>} />
      </FormCard>
    </>
  );
};
