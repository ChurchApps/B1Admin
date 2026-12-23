import React, { useState, memo, useCallback } from "react";
import { useForm, Controller, useFormState, useWatch } from "react-hook-form";
import { MuiTelInput } from "mui-tel-input";
import { B1AdminPersonHelper, DuplicateDialog, UpdateHouseHold } from ".";
import { type PersonInterface } from "@churchapps/helpers";
import { useQuery } from "@tanstack/react-query";
import { PersonHelper, DateHelper, ApiHelper, Loading, ErrorMessages, Locale, PersonAvatar, UserHelper } from "@churchapps/apphelper";
import { GdprActions } from "./GdprActions";
import { FormCard } from "../../components/ui";
import { useConfirmDelete } from "../../hooks";
import { Navigate } from "react-router-dom";
import UserContext from "../../UserContext";
import { Autocomplete, Button, FormControl, Grid, InputLabel, MenuItem, Select, TextField, Box, FormControlLabel, Checkbox } from "@mui/material";
import { useMembershipStatusOptions } from "../helpers/MembershipStatusOptions";
import { CampusSelect } from "../../components/CampusSelect";
import { GRADE_OPTIONS, gradeLabel } from "../../helpers/GradeOptions";
import { AppDatePicker } from "../../components";
import { parseTitleOptions } from "../../helpers/PersonConstants";
import { normalizePhone } from "../helpers/PhoneFormatHelper";
import { OBJECT_TYPES, getNestedValue } from "@churchapps/customizations";
import { CustomSlot, useEditScreenFields, useFormCustomization } from "../../customizations";

export { formattedPhoneNumber, normalizePhone } from "../helpers/PhoneFormatHelper";

// PersonInterface has typed subfields; RHF nested paths require looser typing

// Autocomplete's own padding would make this field taller than the form's other inputs.
const titleInputSx = {
  "& .MuiOutlinedInput-root": { paddingTop: 0, paddingBottom: 0, paddingLeft: 0 },
  "& .MuiOutlinedInput-root .MuiAutocomplete-input": { padding: "10.5px 12px" }
};

interface Props {
  id?: string;
  updatedFunction: () => void;
  togglePhotoEditor: (show: boolean, inProgressEditPerson: PersonInterface) => void;
  person: PersonInterface;
  showMergeSearch: () => void;
  onDuplicateSelected?: (person: PersonInterface) => void;
}

const phoneSlotProps = { htmlInput: { "aria-describedby": "errorMsg", "aria-labelledby": "tel-label errorMsg" } };
const phoneMenuProps = { "aria-label": "phone-number" };

// disablePrivateMessages is stored on the person (ChurchAppsSupport#1680) ahead of the published PersonInterface.
type EditablePerson = PersonInterface & { disablePrivateMessages?: boolean };

const buildFormDefaults = (p: EditablePerson, localPhones: boolean) => ({
  ...p,
  birthDate: DateHelper.formatHtml5Date(p?.birthDate) || null,
  anniversary: DateHelper.formatHtml5Date(p?.anniversary) || null,
  contactInfo: {
    ...p?.contactInfo,
    homePhone: normalizePhone(p?.contactInfo?.homePhone, localPhones),
    workPhone: normalizePhone(p?.contactInfo?.workPhone, localPhones),
    mobilePhone: normalizePhone(p?.contactInfo?.mobilePhone, localPhones)
  }
});

type PersonFormValues = ReturnType<typeof buildFormDefaults>;

export const PersonEdit = memo((props: Props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const context = React.useContext(UserContext);
  const [redirect, setRedirect] = useState("");
  const [showUpdateAddressModal, setShowUpdateAddressModal] = useState(false);
  const [modalText, setModalText] = useState("");
  const [modalTitle, setModalTitle] = useState("");
  const [members, setMembers] = useState<PersonInterface[] | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [duplicates, setDuplicates] = useState<PersonInterface[] | null>(null);
  const [pendingPerson, setPendingPerson] = useState<PersonInterface | null>(null);

  // Public endpoint: people editors may lack settings.edit, which /settings requires.
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const publicSettings = useQuery<Record<string, string>>({ queryKey: ["/settings/public/" + churchId, "MembershipApi"], enabled: !!churchId });
  const localPhones = publicSettings.data?.phoneFormat === "local";
  const phoneSettingsLoading = !!churchId && publicSettings.isLoading;
  const titleOptions = React.useMemo(() => parseTitleOptions(publicSettings.data?.titleOptions), [publicSettings.data]);
  // Keeps the person's current status offered even when the church hides it, so saving never changes it.
  const membershipStatusOptions = useMembershipStatusOptions({ current: props.person?.membershipStatus });

  const { control, register, handleSubmit, reset, resetField, getValues } = useForm<PersonFormValues>({ defaultValues: buildFormDefaults(props.person, localPhones) });
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const { errors } = useFormState({ control });

  // Church customizations for this form (person.edit). With none, every helper below is a no-op. showIf sees the
  // live form: the typed native values over the record, plus the custom values being edited.
  const extra = useEditScreenFields({ screenId: "person.edit", entityId: props.person?.id, record: props.person });
  const watched = useWatch({ control }) as Partial<PersonFormValues>;
  const liveScope = React.useMemo(() => {
    const record = (extra.scope.person || {}) as Record<string, unknown>;
    const live = (watched || {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...record, ...live };
    for (const k of ["name", "contactInfo"]) merged[k] = { ...(record[k] as object || {}), ...(live[k] as object || {}) };
    return { ...extra.scope, person: merged };
  }, [extra.scope, watched]);
  const fc = useFormCustomization("person.edit", liveScope);
  const ov = fc.field;
  const hid = (path: string) => ov(path).hidden;
  const lbl = (path: string, fallback: string) => ov(path).label ?? fallback;
  const nativeLabel = (path: string) => ov(path).label ?? OBJECT_TYPES.person.nativeFields.find((f) => f.path === path)?.label ?? path;
  const req = (path: string) => (ov(path).required ? { required: `${nativeLabel(path)} ${Locale.label("common.isRequired", "is required")}` } : undefined);
  const fp = (path: string) => {
    const o = ov(path);
    const hasError = !!getNestedValue(errors, path.split(".").slice(1));
    return {
      ...(o.placeholder !== undefined ? { placeholder: o.placeholder } : {}),
      ...(o.helperText !== undefined && !hasError ? { helperText: o.helperText } : {}),
      ...(o.readOnly ? { disabled: true } : {}),
      ...(o.required ? { required: true } : {})
    };
  };

  // Full reset only when the person changes; localPhones resolves after the form is
  // editable, so a full reset on that flip would wipe whatever was typed meanwhile.
  const localPhonesRef = React.useRef(localPhones);
  localPhonesRef.current = localPhones;
  React.useEffect(() => {
    if (props.person) reset(buildFormDefaults(props.person, localPhonesRef.current));
  }, [props.person, reset]);

  // When the phone format resolves, re-normalize just the phone fields the user hasn't touched.
  const prevLocalPhones = React.useRef(localPhones);
  React.useEffect(() => {
    if (prevLocalPhones.current === localPhones) return;
    const wasLocal = prevLocalPhones.current;
    prevLocalPhones.current = localPhones;
    if (!props.person) return;
    (["homePhone", "workPhone", "mobilePhone"] as const).forEach((field) => {
      const raw = props.person.contactInfo?.[field];
      const name = `contactInfo.${field}` as const;
      if ((getValues(name) ?? "") !== normalizePhone(raw, wasLocal)) return;
      resetField(name, { defaultValue: normalizePhone(raw, localPhones) });
    });
  }, [localPhones, props.person, getValues, resetField]);

  // Every custom field on this form comes from a customization pack placing it in a person.edit slot
  // (before.name, after.demographics, after.contact, custom.sections); extra.save stores those values.
  const saveCustomFields = useCallback(async (personId?: string) => {
    const id = personId || props.person?.id;
    if (!id) return;
    await extra.save(id);
  }, [props.person?.id, extra.save]);

  const e = errors;
  const summaryErrors: string[] = React.useMemo(() => {
    const errs: string[] = [];
    if (e.name?.first?.message) errs.push(e.name.first.message);
    if (e.name?.last?.message) errs.push(e.name.last.message);
    if (e.contactInfo?.email?.message) errs.push(e.contactInfo.email.message);
    // Fields a church made required.
    Object.keys(fc.overrides).forEach((path) => {
      if (!path.startsWith("person.") || ["person.name.first", "person.name.last", "person.contactInfo.email"].includes(path)) return;
      const message = (getNestedValue(e, path.split(".").slice(1)) as { message?: string } | undefined)?.message;
      if (message) errs.push(message);
    });
    return errs;
  }, [errors, fc.overrides]);

  const fetchMembers = useCallback(() => {
    if (props.person.householdId != null) {
      ApiHelper.get("/people/household/" + props.person.householdId, "MembershipApi").then((data: PersonInterface[]) => setMembers(data));
    }
  }, [props.person.householdId]);

  React.useEffect(fetchMembers, [fetchMembers]);

  const buildPerson = useCallback((values: PersonFormValues): PersonInterface => {
    const p: PersonInterface = JSON.parse(JSON.stringify(props.person));
    Object.assign(p, values);
    // "" = the Unassigned option; store as null so it matches campusId IS NULL.
    if (!p.campusId) p.campusId = null as unknown as string;
    Object.assign(p, extra.applyNative(p));
    if (p.contactInfo) {
      // A phone the user never touched still holds the normalized form default; keep the stored string.
      (["homePhone", "workPhone", "mobilePhone"] as const).forEach((field) => {
        const stored = props.person.contactInfo?.[field];
        if (stored && p.contactInfo[field] === normalizePhone(stored, localPhones)) p.contactInfo[field] = stored;
      });
      p.contactInfo.homePhone = ((p.contactInfo.homePhone?.length ?? 0) <= 4 ? null : p.contactInfo.homePhone) as unknown as string;
      p.contactInfo.workPhone = ((p.contactInfo.workPhone?.length ?? 0) <= 4 ? null : p.contactInfo.workPhone) as unknown as string;
      p.contactInfo.mobilePhone = ((p.contactInfo.mobilePhone?.length ?? 0) <= 4 ? null : p.contactInfo.mobilePhone) as unknown as string;
    }
    return p;
  }, [props.person, localPhones, extra.applyNative]);

  const updatePerson = useCallback(async (p: PersonInterface) => {
    try {
      const saved: PersonInterface[] = await ApiHelper.post("/people/", [p], "MembershipApi");
      if (B1AdminPersonHelper.getExpandedPersonObject(p).id === context?.person?.id) context?.setPerson(p);
      await saveCustomFields(saved?.[0]?.id || p.id);
      setSaveErrors([]);
      props.updatedFunction();
    } catch (error) {
      console.error("Error updating person:", error);
      setSaveErrors([Locale.label("common.saveError")]);
    }
    setIsSubmitting(false);
  }, [props.updatedFunction, saveCustomFields, context]);

  // Only new people get checked - editing an existing record can't create a duplicate of itself.
  const checkDuplicates = useCallback(async (p: PersonInterface): Promise<PersonInterface[]> => {
    if (p.id) return [];
    const phone = p.contactInfo?.mobilePhone || p.contactInfo?.homePhone || p.contactInfo?.workPhone || undefined;
    try {
      return (await ApiHelper.post("/people/duplicates", {
        email: p.contactInfo?.email || undefined,
        phone,
        firstName: p.name?.first || undefined,
        lastName: p.name?.last || undefined,
        birthDate: p.birthDate || undefined
      }, "MembershipApi")) || [];
    } catch {
      return [];
    }
  }, []);

  const getHouseholdChanges = useCallback((p: PersonInterface) => ({
    address: PersonHelper.compareAddress(props.person.contactInfo, p.contactInfo),
    homePhone: !!p.contactInfo?.homePhone && p.contactInfo.homePhone !== props.person.contactInfo?.homePhone
  }), [props.person]);

  const onValid = useCallback(async (values: PersonFormValues) => {
    const extraErrors = extra.validate();
    if (extraErrors.length) { setSaveErrors(extraErrors); return; }
    setIsSubmitting(true);
    setSaveErrors([]);
    const p = buildPerson(values);

    const matches = await checkDuplicates(p);
    if (matches.length > 0) {
      setPendingPerson(p);
      setDuplicates(matches);
      setIsSubmitting(false);
      return;
    }

    const changes = getHouseholdChanges(p);
    if (members && members.length > 1 && (changes.address || changes.homePhone)) {
      const updates: string[] = [];
      if (changes.address) updates.push(`${Locale.label("people.personEdit.upAddress")} ${PersonHelper.addressToString(p.contactInfo)}`);
      if (changes.homePhone) updates.push(`${Locale.label(changes.address ? "people.personEdit.andHomePhone" : "people.personEdit.upHomePhone")} ${p.contactInfo.homePhone}`);
      setModalTitle(!changes.homePhone ? "" : Locale.label(changes.address ? "people.updateHouseHold.updateAddressAndPhone" : "people.updateHouseHold.updateHomePhone"));
      setModalText(
        `${updates.join(" ")} ${Locale.label("people.personEdit.for")} ${p.name.display}.  ${Locale.label("people.personEdit.applyQuestion")} ${p.name.last} ${Locale.label("people.personEdit.family")}?`
      );
      setShowUpdateAddressModal(true);
      setIsSubmitting(false);
      return;
    }
    await updatePerson(p);
  }, [members, updatePerson, buildPerson, checkDuplicates, getHouseholdChanges, extra.validate]);

  const handleUseExisting = useCallback((existing: PersonInterface) => {
    setDuplicates(null);
    setPendingPerson(null);
    if (props.onDuplicateSelected) props.onDuplicateSelected(existing);
    else setRedirect("/people/" + existing.id);
  }, [props.onDuplicateSelected]);

  const handleCreateAnyway = useCallback(async () => {
    setDuplicates(null);
    const p = pendingPerson;
    setPendingPerson(null);
    if (p) {
      setIsSubmitting(true);
      await updatePerson(p);
    }
  }, [pendingPerson, updatePerson]);

  const handleDelete = useCallback(async () => {
    if (!props.person?.id) return;
    if (B1AdminPersonHelper.getExpandedPersonObject(props.person).id === context?.person?.id) {
      setSaveErrors([Locale.label("people.personEdit.cannotDeleteSelf")]);
      return;
    }
    if (await confirm(Locale.label("people.personEdit.confirmMsg"))) {
      ApiHelper.delete("/people/" + props.person.id.toString(), "MembershipApi").then(() => setRedirect("/people"));
    }
  }, [props.person?.id, context?.person?.id, confirm]);

  const handleYes = useCallback(async () => {
    setShowUpdateAddressModal(false);
    setIsSubmitting(true);
    const p = buildPerson(getValues());
    const changes = getHouseholdChanges(p);
    await Promise.all((members || []).filter((member) => member.id !== p.id).map(async (member) => {
      let contactInfo = changes.address ? PersonHelper.changeOnlyAddress(member.contactInfo, p.contactInfo) : { ...member.contactInfo };
      if (changes.homePhone) contactInfo = { ...contactInfo, homePhone: p.contactInfo.homePhone };
      try { await ApiHelper.post("/people", [{ ...member, contactInfo }], "MembershipApi"); } catch (error) { console.log(`error in updating ${member.name?.display}'s contact info`, error); }
    }));
    await updatePerson(p);
  }, [members, getValues, buildPerson, updatePerson, getHouseholdChanges]);

  const handleNo = useCallback(() => {
    setShowUpdateAddressModal(false);
    updatePerson(buildPerson(getValues()));
  }, [getValues, buildPerson, updatePerson]);

  if (!props.person) return <Loading />;

  return (
    <>
      {ConfirmDialogElement}
      {duplicates && duplicates.length > 0 && (
        <DuplicateDialog
          matches={duplicates}
          onUseExisting={handleUseExisting}
          onCreateAnyway={handleCreateAnyway}
          onClose={() => { setDuplicates(null); setPendingPerson(null); }}
        />
      )}
      <UpdateHouseHold show={showUpdateAddressModal} title={modalTitle} text={modalText} onHide={() => setShowUpdateAddressModal(false)} handleNo={handleNo} handleYes={handleYes} />
      <FormCard id={props.id} icon="person" title={Locale.label("people.personEdit.persDet")} onCancel={props.updatedFunction} onDelete={handleDelete} onSave={handleSubmit(onValid)} isSubmitting={isSubmitting}
        footerActions={<CustomSlot screenId="person.edit" slot="actions" layout="row" context={extra.slotContext} />}
        headerActions={
          <Button id="mergeButton" size="small" onClick={props.showMergeSearch} data-testid="merge-person-button" aria-label={Locale.label("people.personEdit.mergePersonAria")}>
            {Locale.label("people.personEdit.merge")}
          </Button>
        }>
        <ErrorMessages errors={summaryErrors} />
        <ErrorMessages errors={saveErrors} />
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, sm: 3 }} className="my-auto">
            <Box sx={{ textAlign: "center" }}>
              <div style={{ display: "inline-block" }}>
                <PersonAvatar person={props.person} size="xxlarge" onClick={() => props.togglePhotoEditor(true, buildPerson(getValues()))} />
              </div>
            </Box>
          </Grid>
          <Grid size={{ sm: 1 }} sx={{ display: { xs: "none", sm: "block" } }} />
          <Grid size={{ xs: 12, sm: 8 }}>
            <CustomSlot screenId="person.edit" slot="before.name" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3} sx={{ mb: 3 }}>{c}</Grid>} />
            <Grid container spacing={3}>
              {!hid("person.name.prefix") && (
                <Grid size={{ xs: 12, md: 3 }}>
                  <Controller name="name.prefix" control={control} rules={req("person.name.prefix")} render={({ field }) => (
                    <Autocomplete id="prefix" freeSolo sx={titleInputSx} options={titleOptions} value={field.value || ""} disabled={!!ov("person.name.prefix").readOnly} onInputChange={(_, val) => field.onChange(val)} renderInput={(params) => <TextField {...params} fullWidth label={lbl("person.name.prefix", Locale.label("person.prefix"))} {...fp("person.name.prefix")} error={!!e.name?.prefix} helperText={e.name?.prefix?.message || ov("person.name.prefix").helperText} inputProps={{ ...params.inputProps, maxLength: 10 }} />} />
                  )} />
                </Grid>
              )}
              {!hid("person.name.first") && (
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField fullWidth label={lbl("person.name.first", Locale.label("person.firstName"))} id="first" placeholder={Locale.label("placeholders.person.firstName")} data-testid="first-name-input" aria-label={Locale.label("people.personEdit.ariaFirstName")} error={!!e.name?.first} helperText={e.name?.first?.message} {...fp("person.name.first")} {...register("name.first", { required: Locale.label("people.personEdit.firstReq") })} />
                </Grid>
              )}
              {!hid("person.name.middle") && (
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField fullWidth label={lbl("person.name.middle", Locale.label("person.middleName"))} id="middle" placeholder={Locale.label("placeholders.person.middleName")} {...fp("person.name.middle")} {...register("name.middle", req("person.name.middle"))} />
                </Grid>
              )}
              {!hid("person.name.last") && (
                <Grid size={{ xs: 12, md: 3 }}>
                  <TextField fullWidth label={lbl("person.name.last", Locale.label("person.lastName"))} id="last" placeholder={Locale.label("placeholders.person.lastName")} data-testid="last-name-input" aria-label={Locale.label("people.personEdit.ariaLastName")} error={!!e.name?.last} helperText={e.name?.last?.message} {...fp("person.name.last")} {...register("name.last", { required: Locale.label("people.personEdit.lastReq") })} />
                </Grid>
              )}
            </Grid>
            <Grid container spacing={3}>
              {!hid("person.contactInfo.email") && (
                <Grid size={{ xs: 12, md: 4 }}>
                  <TextField fullWidth label={lbl("person.contactInfo.email", Locale.label("person.email"))} type="email" id="email" placeholder={Locale.label("placeholders.person.email")} data-testid="email-input" aria-label={Locale.label("people.personEdit.ariaEmail")} error={!!e.contactInfo?.email} helperText={e.contactInfo?.email?.message} {...fp("person.contactInfo.email")} {...register("contactInfo.email", { validate: (v: string | undefined) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || Locale.label("people.personEdit.valEmail") })} />
                </Grid>
              )}
              {!hid("person.nametagNotes") && (
                <Grid size={{ xs: 12, md: 4 }}>
                  <TextField inputProps={{ maxLength: 20 }} fullWidth label={lbl("person.nametagNotes", Locale.label("people.personEdit.nameNote"))} id="nametagnotes" placeholder={Locale.label("placeholders.person.nameTag")} {...fp("person.nametagNotes")} {...register("nametagNotes", req("person.nametagNotes"))} />
                </Grid>
              )}
              {!hid("person.donorNumber") && (
                <Grid size={{ xs: 12, md: 4 }}>
                  <TextField fullWidth label={lbl("person.donorNumber", Locale.label("people.personEdit.donorNumber"))} id="donorNumber" placeholder={Locale.label("placeholders.person.donorNumber")} data-testid="donor-number-input" aria-label={Locale.label("people.personEdit.ariaDonorNumber")} {...fp("person.donorNumber")} {...register("donorNumber", req("person.donorNumber"))} />
                </Grid>
              )}
            </Grid>
          </Grid>
        </Grid>

        <Grid container spacing={3}>
          {!hid("person.name.nick") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth id="nick" label={lbl("person.name.nick", Locale.label("person.nickName"))} placeholder={Locale.label("placeholders.person.nickname")} data-testid="nickname-input" aria-label={Locale.label("people.personEdit.ariaNickname")} {...fp("person.name.nick")} {...register("name.nick", req("person.name.nick"))} />
            </Grid>
          )}
          {!hid("person.membershipStatus") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="membershipStatus-label">{lbl("person.membershipStatus", Locale.label("person.membershipStatus"))}</InputLabel>
                <Controller name="membershipStatus" control={control} rules={req("person.membershipStatus")} render={({ field }) => (
                  <Select {...field} value={field.value ?? ""} id="membershipStatus" labelId="membershipStatus-label" label={lbl("person.membershipStatus", Locale.label("person.membershipStatus"))} data-testid="membership-status-select" aria-label={Locale.label("people.personEdit.ariaMembershipStatus")}>
                    {membershipStatusOptions.map((option) => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}
                  </Select>
                )} />
              </FormControl>
            </Grid>
          )}
          {!hid("person.birthDate") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <Controller name="birthDate" control={control} rules={req("person.birthDate")} render={({ field }) => (
                <AppDatePicker fullWidth id="birthDate" InputLabelProps={{ shrink: true }} label={lbl("person.birthDate", Locale.label("person.birthDate"))} data-testid="birth-date-input" aria-label={Locale.label("people.personEdit.ariaBirthDate")} {...field} />
              )} />
            </Grid>
          )}
        </Grid>

        <Grid container spacing={3}>
          {!hid("person.gender") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="gender-label">{lbl("person.gender", Locale.label("person.gender"))}</InputLabel>
                <Controller name="gender" control={control} rules={req("person.gender")} render={({ field }) => (
                  <Select {...field} value={field.value ?? ""} id="gender" labelId="gender-label" label={lbl("person.gender", Locale.label("person.gender"))} data-testid="gender-select" aria-label={Locale.label("person.gender")}>
                    <MenuItem value="Unspecified">{Locale.label("person.unspecified")}</MenuItem>
                    <MenuItem value="Male">{Locale.label("person.male")}</MenuItem>
                    <MenuItem value="Female">{Locale.label("person.female")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
            </Grid>
          )}
          {!hid("person.maritalStatus") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="maritalStatus-label">{lbl("person.maritalStatus", Locale.label("person.maritalStatus"))}</InputLabel>
                <Controller name="maritalStatus" control={control} rules={req("person.maritalStatus")} render={({ field }) => (
                  <Select {...field} value={field.value ?? ""} id="maritalStatus" labelId="maritalStatus-label" label={lbl("person.maritalStatus", Locale.label("people.personEdit.maritalStatus"))} data-testid="marital-status-select" aria-label={Locale.label("people.personEdit.ariaMaritalStatus")}>
                    <MenuItem value="Unknown">{Locale.label("person.unknown")}</MenuItem>
                    <MenuItem value="Single">{Locale.label("person.single")}</MenuItem>
                    <MenuItem value="Married">{Locale.label("person.married")}</MenuItem>
                    <MenuItem value="Divorced">{Locale.label("person.divorced")}</MenuItem>
                    <MenuItem value="Widowed">{Locale.label("person.widowed")}</MenuItem>
                  </Select>
                )} />
              </FormControl>
            </Grid>
          )}
          {!hid("person.anniversary") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <Controller name="anniversary" control={control} rules={req("person.anniversary")} render={({ field }) => (
                <AppDatePicker fullWidth id="anniversary" InputLabelProps={{ shrink: true }} label={lbl("person.anniversary", Locale.label("person.anniversary"))} data-testid="anniversary-input" aria-label={Locale.label("person.anniversary")} {...field} />
              )} />
            </Grid>
          )}
        </Grid>

        <Grid container spacing={3}>
          {!hid("person.campusId") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <CampusSelect control={control} label={ov("person.campusId").label} />
            </Grid>
          )}
          {!hid("person.grade") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <FormControl fullWidth>
                <InputLabel id="grade-label">{lbl("person.grade", Locale.label("person.grade"))}</InputLabel>
                <Controller name="grade" control={control} rules={req("person.grade")} render={({ field }) => (
                  <Select {...field} displayEmpty value={field.value ?? ""} id="grade" labelId="grade-label" label={lbl("person.grade", Locale.label("person.grade"))} data-testid="grade-select" aria-label={Locale.label("person.grade")}>
                    <MenuItem value="">{Locale.label("person.unspecified")}</MenuItem>
                    {GRADE_OPTIONS.map((g) => <MenuItem key={g} value={g}>{gradeLabel(g)}</MenuItem>)}
                  </Select>
                )} />
              </FormControl>
            </Grid>
          )}
          {!hid("person.school") && (
            <Grid size={{ xs: 12, md: 4 }}>
              <TextField fullWidth id="school" label={lbl("person.school", Locale.label("person.school"))} data-testid="school-input" aria-label={Locale.label("person.school")} {...fp("person.school")} {...register("school", req("person.school"))} />
            </Grid>
          )}
        </Grid>
        <CustomSlot screenId="person.edit" slot="after.demographics" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3}>{c}</Grid>} />

        <Grid container spacing={3}>
          <Grid size={{ xs: 12, lg: 8 }}>
            <div className="section">{Locale.label("person.address")}</div>
            {!hid("person.contactInfo.address1") && <TextField fullWidth id="address1" label={lbl("person.contactInfo.address1", Locale.label("person.line1"))} placeholder={Locale.label("placeholders.person.address1")} data-testid="address1-input" aria-label={Locale.label("people.personEdit.ariaAddress1")} {...fp("person.contactInfo.address1")} {...register("contactInfo.address1", req("person.contactInfo.address1"))} />}
            {!hid("person.contactInfo.address2") && <TextField fullWidth id="address2" label={lbl("person.contactInfo.address2", Locale.label("person.line2"))} placeholder={Locale.label("placeholders.person.address2")} data-testid="address2-input" aria-label={Locale.label("people.personEdit.ariaAddress2")} {...fp("person.contactInfo.address2")} {...register("contactInfo.address2", req("person.contactInfo.address2"))} />}
            <Grid container spacing={3}>
              {!hid("person.contactInfo.city") && (
                <Grid size={{ xs: 6 }}>
                  <TextField fullWidth id="city" label={lbl("person.contactInfo.city", Locale.label("person.city"))} placeholder={Locale.label("placeholders.person.city")} data-testid="city-input" aria-label={Locale.label("person.city")} {...fp("person.contactInfo.city")} {...register("contactInfo.city", req("person.contactInfo.city"))} />
                </Grid>
              )}
              {!hid("person.contactInfo.state") && (
                <Grid size={{ xs: 3 }}>
                  <TextField fullWidth id="state" label={lbl("person.contactInfo.state", Locale.label("person.state"))} placeholder={Locale.label("placeholders.person.state")} data-testid="state-input" aria-label={Locale.label("people.personEdit.ariaState")} {...fp("person.contactInfo.state")} {...register("contactInfo.state", req("person.contactInfo.state"))} />
                </Grid>
              )}
              {!hid("person.contactInfo.zip") && (
                <Grid size={{ xs: 3 }}>
                  <TextField fullWidth id="zip" label={lbl("person.contactInfo.zip", Locale.label("person.zip"))} placeholder={Locale.label("placeholders.person.zip")} data-testid="zip-input" aria-label={Locale.label("people.personEdit.ariaZip")} {...fp("person.contactInfo.zip")} {...register("contactInfo.zip", req("person.contactInfo.zip"))} />
                </Grid>
              )}
            </Grid>
          </Grid>

          <Grid size={{ xs: 8, lg: 3 }}>
            <div className="section">{Locale.label("person.phone")}</div>
            {phoneSettingsLoading ? <Loading size="sm" /> : (["homePhone", "workPhone", "mobilePhone"] as const).map((field) => {
              const labelKey = field === "homePhone" ? "people.personView.home" : field === "workPhone" ? "people.personView.work" : "people.personView.mobile";
              return (
                <Controller key={field} name={`contactInfo.${field}`} control={control} render={({ field: f }) => (localPhones
                  ? <TextField fullWidth type="tel" id={field} label={Locale.label(labelKey)} value={f.value?.split("x")[0] ?? ""} onChange={(ev) => { const ext = f.value?.split("x")[1] ?? ""; f.onChange(ext ? ev.target.value + "x" + ext : ev.target.value); }} slotProps={{ htmlInput: { ...phoneSlotProps.htmlInput, inputMode: "tel" } }} />
                  : <MuiTelInput fullWidth id={field} label={Locale.label(labelKey)} value={f.value?.split("x")[0] ?? ""} onChange={(v) => { const ext = f.value?.split("x")[1] ?? ""; f.onChange(ext ? v + "x" + ext : v); }} defaultCountry="US" forceCallingCode focusOnSelectCountry slotProps={phoneSlotProps} MenuProps={phoneMenuProps} />
                )} />
              );
            })}
          </Grid>

          <Grid size={{ xs: 4, lg: 1 }}>
            <div className="section">{Locale.label("people.personEdit.exten")}</div>
            {(["homePhone", "workPhone", "mobilePhone"] as const).map((field) => {
              const labelKey = field === "homePhone" ? "people.personView.home" : field === "workPhone" ? "people.personView.work" : "people.personView.mobile";
              return (
                <Controller key={field} name={`contactInfo.${field}`} control={control} render={({ field: f }) => (
                  <TextField fullWidth label={Locale.label(labelKey)} value={f.value?.split("x")[1] ?? ""} onChange={(ev) => { const base = f.value?.split("x")[0] ?? ""; f.onChange(base + "x" + ev.target.value); }} InputProps={{ inputProps: { maxLength: 4 } }} placeholder={Locale.label("placeholders.person.phoneExt")} />
                )} />
              );
            })}
          </Grid>
        </Grid>

        <CustomSlot screenId="person.edit" slot="after.contact" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3}>{c}</Grid>} />

        <Grid container spacing={3} sx={{ mt: 2 }}>
          {!hid("person.optedOut") && (
            <Grid size={12}>
              <Controller name="optedOut" control={control} rules={req("person.optedOut")} render={({ field }) => (
                <FormControlLabel control={<Checkbox checked={field.value ?? false} onChange={(ev) => field.onChange(ev.target.checked)} data-testid="opt-out-checkbox" />} label={lbl("person.optedOut", Locale.label("profile.profilePage.noDirect"))} />
              )} />
            </Grid>
          )}
          <Grid size={12}>
            <Controller name="disablePrivateMessages" control={control} render={({ field }) => (
              <FormControlLabel control={<Checkbox checked={field.value ?? false} onChange={(ev) => field.onChange(ev.target.checked)} data-testid="disable-private-messages-checkbox" />} label={Locale.label("people.personEdit.disablePrivateMessages", "Disable private messages")} />
            )} />
          </Grid>
        </Grid>

        <CustomSlot screenId="person.edit" slot="custom.sections" layout="grid" context={extra.slotContext} wrap={(c) => <Grid container spacing={3} sx={{ mt: 2 }}>{c}</Grid>} />
        {props.person?.id && (
          <GdprActions personId={props.person.id} personName={props.person.name?.display || Locale.label("people.personPage.thisPerson")} onAnonymized={props.updatedFunction} />
        )}
      </FormCard>
      {redirect !== "" && <Navigate to={redirect} />}
    </>
  );
});
