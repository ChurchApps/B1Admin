import React from "react";
import { useForm, Controller, useFormState, useWatch } from "react-hook-form";
import { CategorySelect, ServiceTimesEdit } from ".";
import { ApiHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { useConfirmDelete, useErrorSummary } from "../../hooks";
import { GalleryModal } from "../../components/gallery";
import { Navigate } from "react-router-dom";
import { Button, FormControl, FormHelperText, Grid, InputLabel, MenuItem, Select, Stack, TextField, Box, Typography } from "@mui/material";
import { PhotoCamera as PhotoCameraIcon } from "@mui/icons-material";
import { type GroupInterface } from "@churchapps/helpers";
import { useMountedState } from "@churchapps/apphelper";
import { MarkdownEditor } from "../../components/ui/RichTextEditors";
import { GroupLabelsEdit } from "./GroupLabelsEdit";
import { CampusSelect } from "../../components/CampusSelect";
import { GRADE_OPTIONS, gradeLabel } from "../../helpers/GradeOptions";
import { CustomSlot, requiredOverrideErrors, useEditScreenFields, useFormCustomization, type ResolvedFieldOverride } from "../../customizations";

// Every field is a string in the form (booleans as "true"/"false", numbers as text).
type GroupDetailsForm = Record<"name" | "categoryName" | "meetingTime" | "meetingLocation" | "trackAttendance" | "attendanceReminders" | "parentPickup" | "printNametag" | "slug" | "campusId" | "joinPolicy" | "discussionsEnabled" | "announcementsEnabled" | "publicRoster" | "confidential" | "minYears" | "minMonths" | "maxYears" | "maxMonths" | "minGrade" | "maxGrade" | "capacity" | "guestCapacity" | "checkinClosed" | "volunteerRatio" | "minVolunteers", string>;

// publicRoster is not on the published GroupInterface yet.
type GroupWithRoster = GroupInterface & { publicRoster?: boolean };

// Cleared values are saved as null so they reach the update SQL.
type GroupSave = Omit<GroupWithRoster, "campusId" | "minGrade" | "maxGrade" | "capacity" | "guestCapacity" | "volunteerRatio" | "minVolunteers"> & {
  campusId?: string | null;
  minGrade?: string | null;
  maxGrade?: string | null;
  capacity?: number | null;
  guestCapacity?: number | null;
  volunteerRatio?: number | null;
  minVolunteers?: number | null;
};

interface Props {
  id?: string;
  group: GroupInterface;
  updatedFunction: () => void;
}

export const GroupDetailsEdit: React.FC<Props> = (props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const [redirect, setRedirect] = React.useState("");
  const [saveErrors, setSaveErrors] = React.useState<string[]>([]);
  const [showGalleryModal, setShowGalleryModal] = React.useState(false);
  // Non-RHF state for external widgets
  // The description editor only reads its value when it mounts, so these start from the group rather than empty.
  const [about, setAbout] = React.useState(props.group?.about || "");
  const [photoUrl, setPhotoUrl] = React.useState(props.group?.photoUrl || "");
  const [labelArray, setLabelArray] = React.useState<string[]>(props.group?.labelArray || []);
  const isMounted = useMountedState();

  // Inputs a church customization adds to this form (fields.extra / custom.sections). Group custom fields appear
  // only where a pack's JSON places them; nothing lists them automatically.
  const extra = useEditScreenFields({ screenId: "group.edit", entityId: props.group?.id, record: props.group });

  const { control, register, handleSubmit, reset } = useForm<GroupDetailsForm>({
    defaultValues: {
      name: "",
      categoryName: "",
      meetingTime: "",
      meetingLocation: "",
      trackAttendance: "false",
      attendanceReminders: "false",
      parentPickup: "false",
      printNametag: "false",
      slug: "",
      campusId: "",
      joinPolicy: "open",
      discussionsEnabled: "true",
      announcementsEnabled: "true",
      publicRoster: "false",
      confidential: "false",
      minYears: "",
      minMonths: "",
      maxYears: "",
      maxMonths: "",
      minGrade: "",
      maxGrade: "",
      capacity: "",
      guestCapacity: "",
      checkinClosed: "false",
      volunteerRatio: "",
      minVolunteers: ""
    }
  });

  const numToField = (n?: number) => (n == null ? "" : String(n));
  // null (not undefined) so clearing a numeric field survives JSON and reaches the update SQL.
  const fieldToNum = (v: string): number | null => ((v ?? "") === "" ? null : Number(v));
  const monthsToParts = (m?: number) => (m == null ? { years: "", months: "" } : { years: String(Math.floor(m / 12)), months: String(m % 12) });
  const partsToMonths = (years: string, months: string): number | null => {
    // null (not undefined) so clearing a limit survives JSON and reaches the update SQL.
    if ((years ?? "") === "" && (months ?? "") === "") return null;
    return (Number(years) || 0) * 12 + (Number(months) || 0);
  };

  const { errors } = useFormState({ control });

  // Church fieldOverrides (group.edit): label, placeholder, helper text, required, read-only and hidden on the
  // native fields. showIf sees the live form ("true"/"false" selects as booleans) and the custom values being edited.
  const watched = useWatch({ control }) as Partial<GroupDetailsForm>;
  const liveScope = React.useMemo(() => {
    const live: Record<string, unknown> = {};
    Object.entries(watched || {}).forEach(([k, v]) => { live[k] = v === "true" ? true : v === "false" ? false : v; });
    return { ...extra.scope, group: { ...((extra.scope.group as object) || {}), ...live } };
  }, [extra.scope, watched]);
  const fc = useFormCustomization("group.edit", liveScope);
  const ov = fc.field;
  const hid = (path: string) => ov(path).hidden;
  /** Props a church's override adds to a native TextField; with none, `{ label: fallback }`. */
  const fp = (path: string, fallbackLabel: string, error?: string) => {
    const o: ResolvedFieldOverride = ov(path);
    return {
      label: o.label ?? fallbackLabel,
      ...(o.placeholder !== undefined ? { placeholder: o.placeholder } : {}),
      ...(error ? { error: true, helperText: error } : o.helperText !== undefined ? { helperText: o.helperText } : {}),
      ...(o.readOnly ? { disabled: true } : {}),
      ...(o.required ? { required: true } : {})
    };
  };
  const e = errors;
  const summaryErrors = useErrorSummary(errors, ["categoryName", "name"]);
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  React.useEffect(() => {
    if (isMounted() && props.group?.id) {
      reset({
        name: props.group.name || "",
        categoryName: props.group.categoryName || "",
        meetingTime: props.group.meetingTime || "",
        meetingLocation: props.group.meetingLocation || "",
        trackAttendance: props.group.trackAttendance?.toString() || "false",
        attendanceReminders: props.group.attendanceReminders?.toString() || "false",
        parentPickup: props.group.parentPickup?.toString() || "false",
        printNametag: props.group.printNametag?.toString() || "false",
        slug: props.group.slug || "",
        campusId: props.group.campusId || "",
        joinPolicy: props.group.joinPolicy || "open",
        // Both chat feeds default on; only an explicit false turns one off.
        discussionsEnabled: props.group.discussionsEnabled === false ? "false" : "true",
        announcementsEnabled: props.group.announcementsEnabled === false ? "false" : "true",
        publicRoster: (props.group as GroupWithRoster).publicRoster?.toString() || "false",
        confidential: props.group.confidential?.toString() || "false",
        minYears: monthsToParts(props.group.minAgeMonths).years,
        minMonths: monthsToParts(props.group.minAgeMonths).months,
        maxYears: monthsToParts(props.group.maxAgeMonths).years,
        maxMonths: monthsToParts(props.group.maxAgeMonths).months,
        minGrade: props.group.minGrade || "",
        maxGrade: props.group.maxGrade || "",
        capacity: numToField(props.group.capacity),
        guestCapacity: numToField(props.group.guestCapacity),
        checkinClosed: props.group.checkinClosed ? "true" : "false",
        volunteerRatio: numToField(props.group.volunteerRatio),
        minVolunteers: numToField(props.group.minVolunteers)
      });
      setAbout(props.group.about || "");
      setPhotoUrl(props.group.photoUrl || "");
      setLabelArray(props.group.labelArray || []);
    }
  }, [props.group?.id, isMounted, reset]);

  const handleCancel = () => props.updatedFunction();

  const onValid = (values: GroupDetailsForm) => {
    const group: GroupSave = {
      ...props.group,
      name: values.name,
      categoryName: values.categoryName,
      meetingTime: values.meetingTime,
      meetingLocation: values.meetingLocation,
      trackAttendance: values.trackAttendance === "true",
      parentPickup: values.parentPickup === "true",
      printNametag: values.printNametag === "true",
      slug: values.slug,
      joinPolicy: values.joinPolicy as GroupInterface["joinPolicy"],
      about,
      photoUrl,
      labelArray,
      minAgeMonths: partsToMonths(values.minYears, values.minMonths) as number,
      maxAgeMonths: partsToMonths(values.maxYears, values.maxMonths) as number,
      minGrade: values.minGrade || null,
      maxGrade: values.maxGrade || null
    };
    // "" = Unassigned; store null so it matches campusId IS NULL.
    group.campusId = values.campusId || null;
    group.attendanceReminders = values.attendanceReminders === "true";
    group.publicRoster = values.publicRoster === "true";
    group.discussionsEnabled = values.discussionsEnabled === "true";
    group.announcementsEnabled = values.announcementsEnabled === "true";
    // Explicit boolean (never undefined) so the un-set path persists — Kysely drops undefined.
    group.confidential = values.confidential === "true";
    group.capacity = fieldToNum(values.capacity);
    group.guestCapacity = fieldToNum(values.guestCapacity);
    group.checkinClosed = values.checkinClosed === "true";
    group.volunteerRatio = fieldToNum(values.volunteerRatio);
    group.minVolunteers = fieldToNum(values.minVolunteers);
    const customErrors = [
      ...requiredOverrideErrors([
        { override: ov("group.meetingTime"), value: values.meetingTime, label: ov("group.meetingTime").label ?? Locale.label("groups.groupDetailsEdit.meetingTime") },
        { override: ov("group.meetingLocation"), value: values.meetingLocation, label: ov("group.meetingLocation").label ?? Locale.label("groups.groupDetailsEdit.meetingLocation") },
        { override: ov("group.slug"), value: values.slug, label: ov("group.slug").label ?? Locale.label("groups.groupDetailsEdit.slug") },
        { override: ov("group.capacity"), value: values.capacity, label: ov("group.capacity").label ?? Locale.label("groups.groupDetailsEdit.capacity") }
      ]),
      ...extra.validate()
    ];
    if (customErrors.length) {
      setSaveErrors(customErrors);
      return;
    }
    setSaveErrors([]);
    ApiHelper.post("/groups", [extra.applyNative(group)], "MembershipApi").then(async (saved: GroupInterface[]) => {
      const groupId = saved?.[0]?.id || props.group?.id;
      if (groupId) await extra.save(groupId);
      props.updatedFunction();
    }).catch(() => setSaveErrors([Locale.label("common.saveError")]));
  };

  const handleDelete = async () => {
    if (await confirm(Locale.label("groups.groupDetailsEdit.confirmMsg"))) {
      ApiHelper.delete("/groups/" + props.group.id!.toString(), "MembershipApi").then(() => setRedirect("/groups")).catch(() => setSaveErrors([Locale.label("common.error")]));
    }
  };

  const handleArchive = async () => {
    if (await confirm(Locale.label("groups.groupDetailsEdit.confirmArchive"), { destructive: false, confirmLabel: Locale.label("common.confirm", "Confirm") })) {
      const group: GroupInterface = { ...props.group, archived: true };
      ApiHelper.post("/groups", [group], "MembershipApi").then(() => setRedirect("/groups")).catch(() => setSaveErrors([Locale.label("common.saveError")]));
    }
  };

  const handlePhotoSelected = (newPhotoUrl: string) => {
    setPhotoUrl(newPhotoUrl);
    setShowGalleryModal(false);
  };

  const toggleGalleryModal = (show: boolean) => {
    setShowGalleryModal(show);
  };

  const teamMode = (props.group?.tags?.indexOf("team") ?? -1) !== -1;

  const getAttendance = () => {
    if (teamMode) return <></>;
    return (
      <>
        <Typography variant="h3" component="h3" sx={{ pt: 2, mt: 3, borderTop: 1, borderColor: "divider" }}>
          {Locale.label("groups.groupDetailsEdit.attendance")}
        </Typography>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack direction={{ xs: "column", md: "row" }}>
              <FormControl fullWidth>
                <InputLabel>{Locale.label("groups.groupDetailsEdit.attTrack")}</InputLabel>
                <Controller name="trackAttendance" control={control} render={({ field }) => (
                  <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.attTrack") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.attTrack")} id="trackAttendance" data-cy="select-attendance-type">
                    <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
              <FormControl fullWidth sx={{ marginLeft: { md: 2 } }}>
                <InputLabel>{Locale.label("groups.groupDetailsEdit.attendanceReminders")}</InputLabel>
                <Controller name="attendanceReminders" control={control} render={({ field }) => (
                  <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.attendanceReminders") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.attendanceReminders")} data-testid="attendance-reminders-select">
                    <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
            </Stack>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <Stack direction={{ xs: "column", md: "row" }}>
              <FormControl fullWidth>
                <InputLabel>{Locale.label("groups.groupDetailsEdit.parPick")}</InputLabel>
                <Controller name="parentPickup" control={control} render={({ field }) => (
                  <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.parPick") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.parPick")}>
                    <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
              <FormControl fullWidth sx={{ marginLeft: { md: 2 } }}>
                <InputLabel>{Locale.label("groups.groupDetailsEdit.prinName")}</InputLabel>
                <Controller name="printNametag" control={control} render={({ field }) => (
                  <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.prinName") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.prinName")}>
                    <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
            </Stack>
          </Grid>
        </Grid>
        <ServiceTimesEdit group={props.group} />
      </>
    );
  };

  const galleryModal = showGalleryModal && (
    <GalleryModal
      onSelect={handlePhotoSelected}
      onCancel={() => setShowGalleryModal(false)}
      aspectRatio={16 / 9}
    />
  );

  // Teams have no detail block, so their extra inputs follow the location field.
  const fieldsExtra = <CustomSlot screenId="group.edit" slot="fields.extra" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3}>{c}</Grid>} />;

  if (redirect !== "") return <Navigate to={redirect} />;

  return (
    <>
      {ConfirmDialogElement}
      {galleryModal}
      <FormCard id="groupDetailsBox" title={Locale.label("groups.groupDetailsEdit.groupDet")} icon="group" onSave={handleSubmit(onValid)} onCancel={handleCancel} onDelete={handleDelete} help="docs/b1-admin/groups/"
        headerActions={
          <Button size="small" onClick={handleArchive} data-testid="archive-group-button" aria-label={Locale.label("groups.groupDetailsEdit.archiveAria")}>
            {Locale.label("groups.groupDetailsEdit.archive")}
          </Button>
        }>
        <ErrorMessages errors={[...summaryErrors, ...saveErrors]} />
        <Grid container spacing={3}>
          {!teamMode && (
            <Grid size={{ xs: 12, md: 6 }}>
              <Controller name="categoryName" control={control} rules={{ required: Locale.label("groups.groupDetailsEdit.catNameMsg") }} render={({ field }) => (
                <CategorySelect
                  value={field.value}
                  onChange={field.onChange}
                  label={Locale.label("groups.groupDetailsEdit.catName")}
                  tags={props.group?.tags}
                  testId="category-name"
                />
              )} />
            </Grid>
          )}
          <Grid size={{ xs: 12, md: 6 }}>
            <Controller name="name" control={control} rules={{ required: Locale.label("groups.groupDetailsEdit.groupNameMsg") }} render={({ field }) => (
              <TextField {...field} value={field.value ?? ""} fullWidth type="text" placeholder={Locale.label("placeholders.group.name")} data-testid="group-name-input" aria-label={Locale.label("groups.groupDetailsEdit.groupNameAria")} {...fp("group.name", Locale.label("groups.groupDetailsEdit.groupName"), e.name?.message)} />
            )} />
          </Grid>
        </Grid>
        <Grid container spacing={3}>
          {!teamMode && !hid("group.meetingTime") && (
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField fullWidth type="text" placeholder={Locale.label("groups.groupDetails.meetingTimePlaceholder")} data-testid="meeting-time-input" aria-label={Locale.label("groups.groupDetailsEdit.meetingTimeAria")} {...fp("group.meetingTime", Locale.label("groups.groupDetailsEdit.meetingTime"))} {...register("meetingTime")} />
            </Grid>
          )}
          {!hid("group.meetingLocation") && (
            <Grid size={{ xs: 12, md: 6 }}>
              <TextField fullWidth type="text" placeholder={Locale.label("groups.groupDetails.locationPlaceholder")} data-testid="meeting-location-input" aria-label={Locale.label("groups.groupDetailsEdit.meetingLocationAria")} {...fp("group.meetingLocation", Locale.label("groups.groupDetailsEdit.meetingLocation"))} {...register("meetingLocation")} />
            </Grid>
          )}
        </Grid>
        {teamMode && fieldsExtra}
        {!teamMode && (
          <>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <MarkdownEditor
                  value={about}
                  onChange={(val) => setAbout(val)}
                  style={{ maxHeight: 200, overflowY: "scroll" }}
                  placeholder={Locale.label("groups.groupDetailsEdit.groupDesc")}
                  data-testid="group-description-editor"
                />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Box sx={{ textAlign: "center" }}>
                  <Box
                    sx={{
                      width: "100%",
                      maxWidth: 280,
                      height: 158,
                      borderRadius: "var(--b1-radius-panel)",
                      overflow: "hidden",
                      mx: "auto",
                      mb: 2,
                      bgcolor: photoUrl ? "transparent" : "var(--b1-canvas)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      border: 1,
                      borderColor: "divider",
                      cursor: "pointer",
                      "&:hover": { borderColor: "primary.main" }
                    }}
                    onClick={(ev) => { ev.preventDefault(); toggleGalleryModal(true); }}>
                    {photoUrl ? (
                      <img src={photoUrl} alt={Locale.label("groups.groupDetailsEdit.groupPhotoAlt")} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      <Stack alignItems="center" spacing={1} sx={{ color: "text.secondary" }}>
                        <PhotoCameraIcon />
                        <Typography variant="body2" color="text.secondary">{Locale.label("groups.groupDetailsEdit.clickToAddPhoto")}</Typography>
                      </Stack>
                    )}
                  </Box>
                  <Button variant="outlined" onClick={(ev) => { ev.preventDefault(); toggleGalleryModal(true); }} data-testid="change-photo-button" size="small">
                    {photoUrl ? Locale.label("common.changePhoto") : Locale.label("groups.groupDetailsEdit.addPhoto")}
                  </Button>
                </Box>
              </Grid>

              <Grid size={{ xs: 12, md: 6 }}>
                {!hid("group.slug") && <TextField fullWidth type="text" placeholder={Locale.label("groups.groupDetails.slugPlaceholder")} data-testid="group-slug-input" aria-label={Locale.label("groups.groupDetailsEdit.groupSlugAria")} {...fp("group.slug", Locale.label("groups.groupDetailsEdit.slug"))} {...register("slug")} />}
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <GroupLabelsEdit group={{ ...props.group, labelArray }} onUpdate={(val) => setLabelArray(val)} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <CampusSelect control={control} testId="group-campus-select" />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.enrollment")}</InputLabel>
                  <Controller name="joinPolicy" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.enrollment") }} {...field} value={field.value ?? "open"} label={Locale.label("groups.groupDetailsEdit.enrollment")} data-testid="join-policy-select">
                      <MenuItem value="open">{Locale.label("groups.groupDetailsEdit.joinOpen")}</MenuItem>
                      <MenuItem value="request">{Locale.label("groups.groupDetailsEdit.joinRequest")}</MenuItem>
                      <MenuItem value="closed">{Locale.label("groups.groupDetailsEdit.joinClosed")}</MenuItem>
                    </Select>
                  )} />
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.discussionsEnabled", "Discussions")}</InputLabel>
                  <Controller name="discussionsEnabled" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.discussionsEnabled", "Discussions") }} {...field} value={field.value ?? "true"} label={Locale.label("groups.groupDetailsEdit.discussionsEnabled", "Discussions")} data-testid="discussions-enabled-select">
                      <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                      <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    </Select>
                  )} />
                  <FormHelperText>{Locale.label("groups.groupDetailsEdit.discussionsEnabledHelp")}</FormHelperText>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.announcementsEnabled", "Announcements")}</InputLabel>
                  <Controller name="announcementsEnabled" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.announcementsEnabled", "Announcements") }} {...field} value={field.value ?? "true"} label={Locale.label("groups.groupDetailsEdit.announcementsEnabled", "Announcements")} data-testid="announcements-enabled-select">
                      <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                      <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                    </Select>
                  )} />
                  <FormHelperText>{Locale.label("groups.groupDetailsEdit.announcementsEnabledHelp")}</FormHelperText>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.publicRoster")}</InputLabel>
                  <Controller name="publicRoster" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.publicRoster") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.publicRoster")} data-testid="public-roster-select">
                      <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                      <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                    </Select>
                  )} />
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.confidential")}</InputLabel>
                  <Controller name="confidential" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.confidential") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.confidential")} data-testid="confidential-select">
                      <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                      <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                    </Select>
                  )} />
                  <FormHelperText>{Locale.label("groups.groupDetailsEdit.confidentialHelp")}</FormHelperText>
                </FormControl>
              </Grid>
            </Grid>
            {fieldsExtra}
            <Typography variant="h3" component="h3" sx={{ pt: 2, mt: 3, borderTop: 1, borderColor: "divider" }}>
              {Locale.label("groups.groupDetailsEdit.ageGrade")}
            </Typography>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="body2" sx={{ mb: 1, color: "text.secondary" }}>{Locale.label("groups.groupDetailsEdit.minAge")}</Typography>
                <Stack direction="row" spacing={2}>
                  <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.years")} slotProps={{ htmlInput: { min: 0 } }} data-testid="min-age-years-input" {...register("minYears")} />
                  <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.months")} slotProps={{ htmlInput: { min: 0, max: 11 } }} data-testid="min-age-months-input" {...register("minMonths")} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <Typography variant="body2" sx={{ mb: 1, color: "text.secondary" }}>{Locale.label("groups.groupDetailsEdit.maxAge")}</Typography>
                <Stack direction="row" spacing={2}>
                  <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.years")} slotProps={{ htmlInput: { min: 0 } }} data-testid="max-age-years-input" {...register("maxYears")} />
                  <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.months")} slotProps={{ htmlInput: { min: 0, max: 11 } }} data-testid="max-age-months-input" {...register("maxMonths")} />
                </Stack>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel id="minGrade-label">{Locale.label("groups.groupDetailsEdit.minGrade")}</InputLabel>
                  <Controller name="minGrade" control={control} render={({ field }) => (
                    <Select {...field} value={field.value ?? ""} id="minGrade" labelId="minGrade-label" label={Locale.label("groups.groupDetailsEdit.minGrade")} data-testid="min-grade-select">
                      <MenuItem value="">{Locale.label("groups.groupDetailsEdit.noLimit")}</MenuItem>
                      {GRADE_OPTIONS.map((g) => <MenuItem key={g} value={g}>{gradeLabel(g)}</MenuItem>)}
                    </Select>
                  )} />
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel id="maxGrade-label">{Locale.label("groups.groupDetailsEdit.maxGrade")}</InputLabel>
                  <Controller name="maxGrade" control={control} render={({ field }) => (
                    <Select {...field} value={field.value ?? ""} id="maxGrade" labelId="maxGrade-label" label={Locale.label("groups.groupDetailsEdit.maxGrade")} data-testid="max-grade-select">
                      <MenuItem value="">{Locale.label("groups.groupDetailsEdit.noLimit")}</MenuItem>
                      {GRADE_OPTIONS.map((g) => <MenuItem key={g} value={g}>{gradeLabel(g)}</MenuItem>)}
                    </Select>
                  )} />
                </FormControl>
              </Grid>
            </Grid>
            <Typography variant="h3" component="h3" sx={{ pt: 2, mt: 3, borderTop: 1, borderColor: "divider" }}>
              {Locale.label("groups.groupDetailsEdit.checkinCapacity")}
            </Typography>
            <Grid container spacing={3}>
              <Grid size={{ xs: 12, md: 6 }}>
                {!hid("group.capacity") && <TextField fullWidth type="number" slotProps={{ htmlInput: { min: 0 } }} data-testid="capacity-input" {...fp("group.capacity", Locale.label("groups.groupDetailsEdit.capacity"))} {...register("capacity")} />}
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.guestCapacity")} slotProps={{ htmlInput: { min: 0 } }} data-testid="guest-capacity-input" {...register("guestCapacity")} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.volunteerRatio")} slotProps={{ htmlInput: { min: 0 } }} data-testid="volunteer-ratio-input" {...register("volunteerRatio")} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <TextField fullWidth type="number" label={Locale.label("groups.groupDetailsEdit.minVolunteers")} slotProps={{ htmlInput: { min: 0 } }} data-testid="min-volunteers-input" {...register("minVolunteers")} />
              </Grid>
              <Grid size={{ xs: 12, md: 6 }}>
                <FormControl fullWidth>
                  <InputLabel>{Locale.label("groups.groupDetailsEdit.checkinClosed")}</InputLabel>
                  <Controller name="checkinClosed" control={control} render={({ field }) => (
                    <Select inputProps={{ "aria-label": Locale.label("groups.groupDetailsEdit.checkinClosed") }} {...field} value={field.value ?? "false"} label={Locale.label("groups.groupDetailsEdit.checkinClosed")} data-testid="checkin-closed-select">
                      <MenuItem value="false">{Locale.label("common.no")}</MenuItem>
                      <MenuItem value="true">{Locale.label("common.yes")}</MenuItem>
                    </Select>
                  )} />
                </FormControl>
              </Grid>
            </Grid>
          </>
        )}
        {getAttendance()}
        <CustomSlot screenId="group.edit" slot="custom.sections" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3} sx={{ mt: 2 }}>{c}</Grid>} />
      </FormCard>
    </>
  );
};
