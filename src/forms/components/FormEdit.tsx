import { Box, Button, Checkbox, FormControl, FormControlLabel, FormHelperText, Grid, InputLabel, MenuItem, Select, Stack, TextField, Typography } from "@mui/material";
import PhotoCameraIcon from "@mui/icons-material/PhotoCamera";
import React, { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { useMountedState, ApiHelper, DateHelper, Locale, ErrorMessages } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { useConfirmDelete, useErrorSummary } from "../../hooks";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { AppDatePicker } from "../../components";
import { GalleryModal } from "../../components/gallery";

interface Props {
  formId: string;
  updatedFunction: () => void;
}

export interface FormInterface {
  id?: string;
  name?: string;
  description?: string;
  contentType?: string;
  restricted?: boolean;
  accessStartTime?: Date;
  accessEndTime?: Date;
  archived: boolean;
  action?: string;
  thankYouMessage?: string;
  displayMode?: string;
  autoCreatePerson?: boolean;
  groupId?: string;
  followUpSubject?: string;
  followUpBody?: string;
  photoUrl?: string;
}

// Dates are edited as yyyy-mm-dd strings and turned back into Dates on save; empty values save as null.
type FormValues = Omit<FormInterface, "archived" | "accessStartTime" | "accessEndTime" | "groupId" | "photoUrl"> & {
  archived?: boolean;
  accessStartTime: string | Date | null;
  accessEndTime: string | Date | null;
  groupId?: string | null;
  photoUrl?: string | null;
};

export function FormEdit(props: Props) {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const [standAloneForm, setStandAloneForm] = useState<boolean>(false);
  const [showDates, setShowDates] = useState<boolean>(false);
  const [showGallery, setShowGallery] = useState<boolean>(false);
  const isMounted = useMountedState();
  const queryClient = useQueryClient();

  const { control, register, handleSubmit, reset, watch, setValue, formState } = useForm<FormValues>({ defaultValues: { name: "", description: "", contentType: "person", thankYouMessage: "", restricted: false, accessStartTime: null, accessEndTime: null, displayMode: "standard", autoCreatePerson: false, groupId: "", followUpSubject: "", followUpBody: "", photoUrl: "" } });

  const e = formState.errors;
  const summaryErrors = useErrorSummary(formState.errors, ["name", "accessStartTime", "accessEndTime"]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const watchedId = watch("id");
  const autoCreatePerson = watch("autoCreatePerson");
  const photoUrl = watch("photoUrl");
  // Only stand-alone forms have a public link, so only they can create people. Older People forms that already have it on keep the checkbox so it can be turned off.
  const showAutoCreate = standAloneForm || !!autoCreatePerson;

  // Stand-alone forms can be linked to a group: its members see the form on the group page and its leaders can view the answers.
  const showGroup = standAloneForm || !!autoCreatePerson;

  const groupsQuery = useQuery<{ id: string; name: string }[]>({
    queryKey: ["/groups", "MembershipApi"],
    enabled: showGroup
  });

  const formQuery = useQuery<FormInterface>({
    queryKey: ["/forms/" + props.formId, "MembershipApi"],
    enabled: !!props.formId
  });

  React.useEffect(() => {
    if (formQuery.data && isMounted()) {
      const data = formQuery.data;
      if (data.restricted !== undefined && data.contentType === "form") setStandAloneForm(true);
      else setStandAloneForm(false);
      setShowDates(!!data.accessEndTime);
      reset({
        ...data,
        accessStartTime: data.accessStartTime ? DateHelper.formatHtml5Date(data.accessStartTime) : null,
        accessEndTime: data.accessEndTime ? DateHelper.formatHtml5Date(data.accessEndTime) : null,
        restricted: data.restricted ?? false,
        description: data.description ?? "",
        displayMode: data.displayMode ?? "standard",
        autoCreatePerson: data.autoCreatePerson ?? false,
        groupId: data.groupId ?? "",
        followUpSubject: data.followUpSubject ?? "",
        followUpBody: data.followUpBody ?? "",
        photoUrl: data.photoUrl ?? ""
      });
    }
  }, [formQuery.data, isMounted]);

  const saveFormMutation = useMutation({
    mutationFn: (formData: FormValues) => ApiHelper.post("/forms", [formData], "MembershipApi"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/forms", "MembershipApi"] });
      queryClient.invalidateQueries({ queryKey: ["/forms/archived", "MembershipApi"] });
      if (props.formId) queryClient.invalidateQueries({ queryKey: ["/forms/" + props.formId, "MembershipApi"] });
      props.updatedFunction();
    }
  });

  const deleteFormMutation = useMutation({
    mutationFn: (formId: string) => ApiHelper.delete("/forms/" + formId, "MembershipApi"),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/forms", "MembershipApi"] });
      queryClient.invalidateQueries({ queryKey: ["/forms/archived", "MembershipApi"] });
      props.updatedFunction();
    }
  });

  const onValid = (values: FormValues) => {
    const f = { ...values };
    f.groupId = showGroup ? (f.groupId || null) : null;
    f.photoUrl = f.photoUrl || null;
    if (!showDates) { f.accessEndTime = null; f.accessStartTime = null; } else {
      f.accessStartTime = f.accessStartTime ? DateHelper.toDate(f.accessStartTime) : null;
      f.accessEndTime = f.accessEndTime ? DateHelper.toDate(f.accessEndTime) : null;
    }
    saveFormMutation.mutate(f);
  };

  async function handleDelete() {
    if (await confirm(Locale.label("forms.formEdit.confirmMsg"))) {
      deleteFormMutation.mutate(watchedId!);
    }
  }

  return (
    <FormCard id="formBox" icon="format_align_left" title={props.formId ? Locale.label("forms.formEdit.editForm") : Locale.label("forms.formEdit.addForm")} onSave={handleSubmit(onValid)} isSubmitting={saveFormMutation.isPending || deleteFormMutation.isPending} onCancel={props.updatedFunction} onDelete={props.formId ? handleDelete : undefined}>
      {ConfirmDialogElement}
      <ErrorMessages errors={summaryErrors} />
      <TextField fullWidth label={Locale.label("forms.formEdit.name")} type="text" placeholder={Locale.label("placeholders.form.name")} data-testid="form-name-input" aria-label={Locale.label("forms.formEdit.formNameAria")} error={!!e.name} helperText={e.name?.message} {...register("name", { required: Locale.label("forms.formEdit.nameReqMsg") })} />
      {!props.formId && (
        <FormControl fullWidth>
          <InputLabel id="associate">{Locale.label("forms.formEdit.associate")}</InputLabel>
          <Controller name="contentType" control={control} render={({ field }) => (
            <Select {...field} value={field.value ?? "person"} labelId="associate" label={Locale.label("forms.formEdit.associate")} data-testid="content-type-select" aria-label={Locale.label("forms.formEdit.contentTypeAria")} onChange={(e) => { field.onChange(e); setStandAloneForm(e.target.value === "form"); if (e.target.value !== "form") setValue("autoCreatePerson", false); }}>
              <MenuItem value="person">{Locale.label("forms.formEdit.ppl")}</MenuItem>
              <MenuItem value="form">{Locale.label("forms.formEdit.alone")}</MenuItem>
            </Select>
          )} />
          <FormHelperText>{Locale.label("forms.formEdit.associateHelper")}</FormHelperText>
        </FormControl>
      )}
      {standAloneForm && (
        <TextField fullWidth multiline minRows={3} label={Locale.label("forms.formEdit.description")} placeholder={Locale.label("placeholders.form.description")} helperText={Locale.label("forms.formEdit.descriptionHelper")} data-testid="form-description-input" {...register("description")} />
      )}
      {standAloneForm && (
        <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ xs: "stretch", sm: "center" }}>
          <Box
            onClick={() => setShowGallery(true)}
            data-testid="form-photo"
            sx={{ width: { xs: "100%", sm: 280 }, flexShrink: 0, aspectRatio: "16 / 9", borderRadius: "var(--b1-radius-panel)", overflow: "hidden", bgcolor: photoUrl ? "transparent" : "var(--b1-canvas)", display: "flex", alignItems: "center", justifyContent: "center", border: 1, borderColor: "divider", cursor: "pointer", "&:hover": { borderColor: "primary.main" } }}>
            {photoUrl
              ? <img src={photoUrl} alt={Locale.label("forms.formEdit.photo")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              : <Stack alignItems="center" spacing={1} sx={{ color: "text.secondary" }}>
                <PhotoCameraIcon />
                <Typography variant="body2" color="text.secondary">{Locale.label("calendars.newEvent.clickToAddPhoto")}</Typography>
              </Stack>}
          </Box>
          <Stack spacing={1} alignItems="flex-start">
            <Typography variant="body2" color="text.secondary">{Locale.label("forms.formEdit.photo")}</Typography>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" size="small" onClick={() => setShowGallery(true)} data-testid="form-photo-button">
                {photoUrl ? Locale.label("common.changePhoto") : Locale.label("forms.formEdit.addPhoto")}
              </Button>
              {photoUrl && (
                <Button variant="text" size="small" color="error" onClick={() => setValue("photoUrl", "", { shouldDirty: true })} data-testid="form-photo-remove-button">
                  {Locale.label("common.remove")}
                </Button>
              )}
            </Stack>
            <Typography variant="caption" color="text.secondary">{Locale.label("forms.formEdit.photoHint")}</Typography>
          </Stack>
        </Stack>
      )}
      {showGallery && <GalleryModal aspectRatio={16 / 9} onSelect={(url) => { setValue("photoUrl", url, { shouldDirty: true }); setShowGallery(false); }} onCancel={() => setShowGallery(false)} />}
      {standAloneForm && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth>
              <InputLabel>{Locale.label("forms.formEdit.access")}</InputLabel>
              <Controller name="restricted" control={control} render={({ field }) => (
                <Select {...field} value={field.value?.toString() ?? "false"} label={Locale.label("forms.formEdit.access")} data-testid="access-level-select" inputProps={{ "aria-label": Locale.label("forms.formEdit.accessLevelAria") }} onChange={(e) => field.onChange(e.target.value === "true")}>
                  <MenuItem value="false">{Locale.label("forms.formEdit.public")}</MenuItem>
                  <MenuItem value="true">{Locale.label("forms.formEdit.restrict")}</MenuItem>
                </Select>
              )} />
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth>
              <InputLabel>{Locale.label("forms.formEdit.available")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("forms.formEdit.available") }} label={Locale.label("forms.formEdit.available")} name="limit" value={showDates.toString()} onChange={(e) => { setShowDates(e.target.value === "true"); }}>
                <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
      )}
      {showDates && (
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Controller name="accessStartTime" control={control} rules={{ required: showDates ? Locale.label("forms.formEdit.startReqMsg") : false }} render={({ field }) => (
              <AppDatePicker fullWidth label={Locale.label("forms.formEdit.availableStart")} error={!!e.accessStartTime} helperText={e.accessStartTime?.message} {...field} />
            )} />
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <Controller name="accessEndTime" control={control} rules={{ required: showDates ? Locale.label("forms.formEdit.endReqMsg") : false }} render={({ field }) => (
              <AppDatePicker fullWidth label={Locale.label("forms.formEdit.availableEnd")} error={!!e.accessEndTime} helperText={e.accessEndTime?.message} {...field} />
            )} />
          </Grid>
        </Grid>
      )}
      <TextField fullWidth label={Locale.label("forms.formEdit.thankYouMessage")} type="text" placeholder={Locale.label("placeholders.form.thankYouMessage")} {...register("thankYouMessage")} />
      <FormControl fullWidth>
        <InputLabel id="displayMode">{Locale.label("forms.formEdit.displayMode")}</InputLabel>
        <Controller name="displayMode" control={control} render={({ field }) => (
          <Select {...field} value={field.value ?? "standard"} labelId="displayMode" label={Locale.label("forms.formEdit.displayMode")} data-testid="display-mode-select">
            <MenuItem value="standard">{Locale.label("forms.formEdit.displayStandard")}</MenuItem>
            <MenuItem value="conversational">{Locale.label("forms.formEdit.displayConversational")}</MenuItem>
          </Select>
        )} />
      </FormControl>
      {showAutoCreate && (
        <Box>
          <Controller name="autoCreatePerson" control={control} render={({ field }) => (
            <FormControlLabel control={<Checkbox checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} data-testid="auto-create-person-checkbox" />} label={Locale.label("forms.formEdit.autoCreatePerson")} />
          )} />
          {autoCreatePerson && (
            <Typography variant="caption" color="text.secondary" component="div" sx={{ pl: 4 }} data-testid="auto-create-person-helper">{Locale.label("forms.formEdit.autoCreatePersonHelper")}</Typography>
          )}
        </Box>
      )}
      {showGroup && (
        <>
          <FormControl fullWidth>
            <InputLabel id="formGroup" shrink>{Locale.label("forms.formEdit.linkGroup")}</InputLabel>
            <Controller name="groupId" control={control} render={({ field }) => (
              <Select {...field} value={(groupsQuery.data || []).some((g) => g.id === field.value) ? field.value : ""} labelId="formGroup" label={Locale.label("forms.formEdit.linkGroup")} displayEmpty notched data-testid="form-group-select">
                <MenuItem value="">{Locale.label("forms.formEdit.addToGroupNone")}</MenuItem>
                {(groupsQuery.data || []).map((g) => <MenuItem key={g.id} value={g.id}>{g.name}</MenuItem>)}
              </Select>
            )} />
          </FormControl>
          <Typography variant="caption" color="text.secondary" data-testid="form-group-helper">
            {[standAloneForm && Locale.label("forms.formEdit.linkGroupHelper"), autoCreatePerson && Locale.label("forms.formEdit.addToGroupHelper")].filter(Boolean).join(" ")}
          </Typography>
        </>
      )}
      {autoCreatePerson && (
        <>
          <TextField fullWidth label={Locale.label("forms.formEdit.followUpSubject")} type="text" {...register("followUpSubject")} data-testid="follow-up-subject-input" />
          <TextField fullWidth multiline minRows={4} label={Locale.label("forms.formEdit.followUpBody")} {...register("followUpBody")} data-testid="follow-up-body-input" />
          <Typography variant="caption" color="text.secondary">{Locale.label("forms.formEdit.followUpHelper")}</Typography>
        </>
      )}
    </FormCard>
  );
}
