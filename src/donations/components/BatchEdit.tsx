import { memo, useCallback, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { ApiHelper, DateHelper, UniqueIdHelper, Locale } from "@churchapps/apphelper";
import { type DonationBatchInterface } from "@churchapps/helpers";
import { Button, Grid, TextField } from "@mui/material";
import { FormCard } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { AppDatePicker } from "../../components";
import { nextBatch } from "./nextBatch";

interface Props {
  batch: DonationBatchInterface;
  updatedFunction: () => void;
  // Called instead of updatedFunction after a delete, so a page showing this batch can leave it.
  deletedFunction?: () => void;
  // Given for a new batch: "Save and add another" saves, calls this, and keeps the form open on next week's batch.
  addedAnotherFunction?: () => void;
  canDelete?: boolean;
}

interface BatchFormValues {
  name: string;
  date: string;
}

export const BatchEdit = memo((props: Props) => {
  "use no memo";
  const batchId = props.batch?.id || "";
  const { register, handleSubmit, control, reset } = useForm<BatchFormValues>({
    defaultValues: {
      name: props.batch?.name || "",
      date: props.batch?.batchDate ? DateHelper.formatHtml5Date(props.batch.batchDate) : DateHelper.formatHtml5Date(new Date())
    }
  });

  const [saving, setSaving] = useState(false);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const handleCancel = useCallback(() => { props.updatedFunction(); }, [props.updatedFunction]);

  const handleDelete = useCallback(async () => {
    if (await confirm(Locale.label("donations.batchEdit.confirmMsg"))) {
      ApiHelper.delete("/donationbatches/" + batchId, "GivingApi").then(() => (props.deletedFunction || props.updatedFunction)());
    }
  }, [batchId, props.updatedFunction, props.deletedFunction, confirm]);

  const getDeleteFunction = useCallback(() => (!UniqueIdHelper.isMissing(batchId) && props.canDelete !== false ? handleDelete : undefined), [batchId, handleDelete, props.canDelete]);

  const save = useCallback((values: BatchFormValues) => {
    const batchToSave: DonationBatchInterface = { name: values.name, batchDate: values.date ? DateHelper.formatHtml5Date(values.date) : undefined };
    if (!UniqueIdHelper.isMissing(batchId)) batchToSave.id = batchId;
    setSaving(true);
    return ApiHelper.post("/donationbatches", [batchToSave], "GivingApi").finally(() => setSaving(false));
  }, [batchId]);

  const onValid = useCallback((values: BatchFormValues) => save(values).then(() => props.updatedFunction()), [save, props.updatedFunction]);

  const onValidAddAnother = useCallback((values: BatchFormValues) => save(values).then(() => {
    reset(nextBatch(values.name, values.date, DateHelper.locale));
    props.addedAnotherFunction?.();
  }), [save, reset, props.addedAnotherFunction]);

  const canAddAnother = UniqueIdHelper.isMissing(batchId) && !!props.addedAnotherFunction;

  return (
    <>
      {ConfirmDialogElement}
      <FormCard
        id="batchBox"
        icon="volunteer_activism"
        title={Locale.label("common.edit")}
        onCancel={handleCancel}
        onDelete={getDeleteFunction()}
        onSave={handleSubmit(onValid)}
        isSubmitting={saving}
        saveActions={canAddAnother ? <Button variant="outlined" disabled={saving} onClick={handleSubmit(onValidAddAnother)} data-testid="batch-save-add-another">{Locale.label("donations.batchEdit.saveAddAnother")}</Button> : undefined}
        help="docs/b1-admin/donations/recording-donations">
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth data-cy="batch-name" label={Locale.label("donations.batchEdit.opName")} placeholder={Locale.label("placeholders.batch.name")} {...register("name")} name="name" />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Controller name="date" control={control} render={({ field }) => (
              <AppDatePicker fullWidth data-cy="batch-date" label={Locale.label("donations.batchEdit.date")} {...field} />
            )} />
          </Grid>
        </Grid>
      </FormCard>
    </>
  );
}, (prev, next) => prev.batch?.id === next.batch?.id && prev.batch?.name === next.batch?.name && String(prev.batch?.batchDate || "") === String(next.batch?.batchDate || "") && prev.updatedFunction === next.updatedFunction && prev.deletedFunction === next.deletedFunction && prev.addedAnotherFunction === next.addedAnotherFunction && prev.canDelete === next.canDelete);
