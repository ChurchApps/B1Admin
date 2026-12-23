import { useEffect } from "react";
import { Alert, FormControl, Grid, InputLabel, MenuItem, Select, TextField } from "@mui/material";
import { useForm, Controller } from "react-hook-form";
import { UserHelper, Permissions, ApiHelper, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { useConfirmDelete, useErrorSummary } from "../../hooks";
import type { BlockInterface } from "../../helpers";

type Props = {
  block: BlockInterface;
  // receives the POST /blocks response (an array) after save, null after delete
  updatedCallback: (block: BlockInterface | BlockInterface[] | null) => void;
};

type BlockFormValues = { name: string; blockType: string };

export function BlockEdit(props: Props) {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const { control, register, handleSubmit, reset, setError, formState } = useForm<BlockFormValues>({ defaultValues: { name: "", blockType: "elementBlock" } });
  const e = formState.errors;
  const summaryErrors = useErrorSummary(formState.errors, ["name", "root"]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const handleCancel = () => props.updatedCallback(props.block);

  const onValid = (values: BlockFormValues) => {
    if (!UserHelper.checkAccess(Permissions.contentApi.content.edit)) {
      setError("root", { message: Locale.label("site.blockEdit.unauthorizedCreate") });
      return;
    }
    const block = { ...props.block, ...values };
    ApiHelper.post("/blocks", [block], "ContentApi").then((data: BlockInterface[]) => {
      props.updatedCallback(data);
    });
  };

  const handleDelete = async () => {
    if (!UserHelper.checkAccess(Permissions.contentApi.content.edit)) {
      setError("root", { message: Locale.label("site.blockEdit.unauthorizedDelete") });
      return;
    }
    if (await confirm(Locale.label("site.blocks.confirmDelete"))) {
      ApiHelper.delete("/blocks/" + props.block.id!.toString(), "ContentApi").then(() => props.updatedCallback(null));
    }
  };

  useEffect(() => { reset({ name: props.block?.name || "", blockType: props.block?.blockType || "elementBlock" }); }, [props.block, reset]);

  if (!props.block) return <></>;
  return (
    <>
      {ConfirmDialogElement}
      <FormCard id="blockDetailsBox" title={props.block.id ? Locale.label("site.blocks.editBlock") : Locale.label("site.blocksPage.addBlock")} icon="school" onSave={handleSubmit(onValid)} onCancel={handleCancel} onDelete={props.block.id ? handleDelete : undefined} data-testid="edit-block-inputbox">
        {summaryErrors.length > 0 && <Alert severity="error" sx={{ mb: 2 }}>{summaryErrors.map((msg) => <div key={msg}>{msg}</div>)}</Alert>}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField fullWidth label={Locale.label("site.blockEdit.name")} placeholder={Locale.label("placeholders.block.name")} data-testid="block-name-input" aria-label={Locale.label("site.blockEdit.nameAria")} error={!!e.name} helperText={e.name?.message} {...register("name", { required: Locale.label("site.blockEdit.errName") })} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth>
              <InputLabel>{Locale.label("site.blockEdit.blockType")}</InputLabel>
              <Controller name="blockType" control={control} render={({ field }) => (
                <Select {...field} fullWidth label={Locale.label("site.blockEdit.blockType")} data-testid="block-type-select" inputProps={{ "aria-label": Locale.label("site.blockEdit.typeAria") }}>
                  <MenuItem value="elementBlock" data-testid="block-type-element" aria-label={Locale.label("site.blockEdit.elementTypeAria")}>{Locale.label("site.blockEdit.elementBlock")}</MenuItem>
                  <MenuItem value="sectionBlock" data-testid="block-type-section" aria-label={Locale.label("site.blockEdit.sectionTypeAria")}>{Locale.label("site.blockEdit.sectionBlock")}</MenuItem>
                </Select>
              )} />
            </FormControl>
          </Grid>
        </Grid>
      </FormCard>
    </>
  );
}
