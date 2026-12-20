import React from "react";
import { useForm } from "react-hook-form";
import { type ChurchInterface } from "@churchapps/helpers";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { Alert, Grid, TextField, Typography, MenuItem } from "@mui/material";
import { EditVerb, SettingsRow } from "./SettingsPage";
import { SettingsPanel } from "./SettingsPanel";
import { TIMEZONES } from "./CampusEdit";
import { type ChurchInfoInterface } from "../types";

type ChurchInfoFormValues = ChurchInfoInterface & { churchName: string };

const DAY_LABELS = [
  () => Locale.label("common.days.sunday"),
  () => Locale.label("common.days.monday"),
  () => Locale.label("common.days.tuesday"),
  () => Locale.label("common.days.wednesday"),
  () => Locale.label("common.days.thursday"),
  () => Locale.label("common.days.friday"),
  () => Locale.label("common.days.saturday")
];
const dayLabel = (day: number) => DAY_LABELS[day]();

interface Props {
  church: ChurchInfoInterface;
  onSaved: () => void;
}

export const ChurchInfoSection: React.FC<Props> = ({ church, onSaved }) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const [editing, setEditing] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const { register, handleSubmit, reset, watch, formState, setError } = useForm<ChurchInfoFormValues>({ defaultValues: { ...church, churchName: church?.name || "" } });
  const fe = formState.errors;

  React.useEffect(() => { reset({ ...church, churchName: church?.name || "" }); }, [church, reset]);

  const onValid = async (values: ChurchInfoFormValues) => {
    setSaving(true);
    const { churchName, ...rest } = values;
    const updated: ChurchInterface = { ...church, ...rest, name: churchName };
    let resp;
    try {
      resp = await ApiHelper.post("/churches", [updated], "MembershipApi");
    } catch (e) {
      // The Api refuses an invalid or taken subdomain with its reason; show it instead of leaving the save unanswered.
      const message = e instanceof Error ? e.message : String(e);
      if (/subdomain/i.test(message)) setError("subDomain", { type: "server", message });
      else setError("root.server", { type: "server", message });
      return;
    } finally {
      setSaving(false);
    }
    if (resp?.errors !== undefined) return;
    setEditing(false);
    onSaved();
  };

  if (editing) {
    return (
      <FormCard title={Locale.label("settings.churchSettingsEdit.churchInfo")} icon="business" onSave={handleSubmit(onValid)} onCancel={() => { reset(); setEditing(false); }} isSubmitting={saving}>
        {fe.root?.server && <Alert severity="error" data-testid="church-info-error">{fe.root.server.message}</Alert>}
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth label={Locale.label("settings.churchSettingsEdit.churchName")} id="churchName" data-testid="church-name-input" error={!!fe.churchName} helperText={fe.churchName?.message} {...register("churchName", { required: Locale.label("settings.churchSettingsEdit.noNameMsg") })} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth label={Locale.label("settings.churchSettingsEdit.subdom")} id="subDomain" data-testid="subdomain-input" error={!!fe.subDomain} helperText={fe.subDomain?.message} {...register("subDomain", { required: Locale.label("settings.churchSettingsEdit.noSubMsg") })} />
          </Grid>
        </Grid>

        <Typography variant="subtitle2" component="h3" sx={{ mt: 3, mb: 2, fontWeight: 600, color: "text.secondary" }}>
          {Locale.label("person.address")}
        </Typography>
        <Grid container spacing={2}>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth label={Locale.label("settings.churchSettingsEdit.address1")} id="address1" data-testid="address1-input" {...register("address1")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth label={Locale.label("settings.churchSettingsEdit.address2")} id="address2" {...register("address2")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth label={Locale.label("person.city")} id="city" {...register("city")} />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <TextField fullWidth label={Locale.label("person.state")} id="state" {...register("state")} />
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <TextField fullWidth label={Locale.label("person.zip")} id="zip" {...register("zip")} />
          </Grid>
          <Grid size={{ xs: 12 }}>
            <TextField fullWidth label={Locale.label("person.country")} id="country" {...register("country")} />
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth select label={Locale.label("settings.churchSettingsEdit.firstDayOfWeek") || "First Day of Week"} id="firstDayOfWeek" {...register("firstDayOfWeek", { valueAsNumber: true })} defaultValue={church?.firstDayOfWeek || 0}>
              {DAY_LABELS.map((_, i) => <MenuItem key={i} value={i}>{dayLabel(i)}</MenuItem>)}
            </TextField>
          </Grid>
          <Grid size={{ xs: 12, md: 6 }}>
            <TextField fullWidth select label={Locale.label("settings.churchSettingsEdit.timeZone")} id="churchTimeZone" value={watch("timeZone") || ""} {...register("timeZone")}>
              <MenuItem value="">{Locale.label("settings.campusEdit.noTimezone")}</MenuItem>
              {TIMEZONES.map((tz) => <MenuItem key={tz} value={tz}>{tz}</MenuItem>)}
            </TextField>
          </Grid>
        </Grid>
      </FormCard>
    );
  }

  const timeZone = church?.timeZone;
  const address = [church?.address1, church?.address2, [church?.city, church?.state].filter(Boolean).join(", "), church?.zip, church?.country].filter(Boolean).join(" · ");

  return (
    <SettingsPanel headerText={Locale.label("settings.churchSettingsEdit.churchInfo")} headerIcon="business" editContent={<EditVerb onClick={() => setEditing(true)} />}>
      <SettingsRow label={Locale.label("settings.churchSettingsEdit.churchName")} value={church?.name} />
      <SettingsRow label={Locale.label("settings.churchSettingsEdit.subdom")} value={church?.subDomain ? `${church.subDomain}.b1.church` : ""} />
      <SettingsRow label={Locale.label("person.address")} value={address} />
      <SettingsRow label={Locale.label("settings.churchSettingsEdit.firstDayOfWeek") || "First Day of Week"} value={dayLabel(church?.firstDayOfWeek || 0)} />
      <SettingsRow label={Locale.label("settings.churchSettingsEdit.timeZone")} value={timeZone && <span data-testid="church-time-zone">{timeZone}</span>} />
    </SettingsPanel>
  );
};
