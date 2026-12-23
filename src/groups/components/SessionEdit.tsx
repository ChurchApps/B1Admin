import React from "react";
import { useForm, Controller, useFormState } from "react-hook-form";
import { type GroupInterface, type GroupServiceTimeInterface, type SessionInterface } from "@churchapps/helpers";
import { ApiHelper, ErrorMessages, DateHelper, UniqueIdHelper, Locale, Loading } from "@churchapps/apphelper";
import { MarkdownEditor } from "../../components/ui/RichTextEditors";
import { FormControl, Grid, Select, InputLabel, MenuItem, Box, FormControlLabel, Checkbox } from "@mui/material";
import { FormCard } from "../../components/ui";
import { useConfirmDelete, useErrorSummary } from "../../hooks";
import { AppDatePicker } from "../../components";

interface SessionForm {
  sessionDate: string;
  serviceTimeId: string;
  allGroups: boolean;
}

interface Props {
  group: GroupInterface;
  session?: SessionInterface;
  updatedFunction: (session: SessionInterface | null) => void;
}

const validateDate = (val: string) => {
  if (!val) return Locale.label("groups.sessionAdd.invDate");
  const d = new Date(val);
  if (isNaN(d.getTime()) || d < new Date(2000, 1, 1)) return Locale.label("groups.sessionAdd.invDate");
  return true;
};

export const SessionEdit: React.FC<Props> = (props) => {
  "use no memo"; // compiler caches register() results, breaking RHF field re-registration after reset()
  const isAdd = !props.session?.id;
  const [groupServiceTimes, setGroupServiceTimes] = React.useState<GroupServiceTimeInterface[]>([]);
  const [loading, setLoading] = React.useState(!isAdd);
  const [otherGroups, setOtherGroups] = React.useState<GroupInterface[]>([]);
  const [notes, setNotes] = React.useState("");

  const { control, handleSubmit, reset, setValue, watch } = useForm<SessionForm>({ defaultValues: { sessionDate: DateHelper.formatHtml5Date(new Date()), serviceTimeId: "", allGroups: false } });
  const serviceTimeId = watch("serviceTimeId");

  const { errors } = useFormState({ control });
  const e = errors;
  const [saveError, setSaveError] = React.useState("");
  const summaryErrors = [...useErrorSummary(errors, ["sessionDate"]), ...(saveError ? [saveError] : [])];
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  const handleCancel = () => {
    props.updatedFunction(null);
  };

  const handleDelete = async () => {
    if (await confirm(Locale.label("groups.sessionEdit.deleteConfirm"))) {
      setSaveError("");
      try {
        await ApiHelper.delete("/sessions/" + props.session!.id, "AttendanceApi");
      } catch {
        setSaveError(Locale.label("groups.sessionEdit.deleteError", "The session could not be deleted. Please try again."));
        return;
      }
      props.updatedFunction(props.session!);
    }
  };

  const loadData = React.useCallback(() => {
    ApiHelper.get("/groupservicetimes?groupId=" + props.group.id, "AttendanceApi").then((data: (GroupServiceTimeInterface & { serviceTimeId: string })[]) => {
      setGroupServiceTimes(data);
      if (isAdd && data.length > 0) setValue("serviceTimeId", data[0].serviceTimeId);
    });
  }, [props.group, isAdd, setValue]);

  // Other groups that meet at the selected service time, offered for a one-step "add for all".
  React.useEffect(() => {
    setValue("allGroups", false);
    if (!isAdd || UniqueIdHelper.isMissing(serviceTimeId)) { setOtherGroups([]); return; }
    let cancelled = false;
    Promise.all([
      ApiHelper.get("/groupservicetimes", "AttendanceApi"),
      ApiHelper.get("/groups", "MembershipApi")
    ]).then(([gsts, groups]: [GroupServiceTimeInterface[], GroupInterface[]]) => {
      if (cancelled) return;
      const ids = (gsts || []).filter((gst) => gst.serviceTimeId === serviceTimeId).map((gst) => gst.groupId);
      setOtherGroups((groups || []).filter((g) => g.id !== props.group.id && ids.includes(g.id)));
    });
    return () => { cancelled = true; };
  }, [isAdd, serviceTimeId, props.group.id, setValue]);

  // Sessions for the other groups, skipping any group that already has one on this date and service time. Throws if that
  // check fails: guessing would add a second session to every group.
  const getOtherSessions = async (day: string, sessionDate: Date, stId: string) => {
    const existing: SessionInterface[] = await ApiHelper.get(`/sessions?serviceTimeId=${stId}&date=${day}`, "AttendanceApi");
    const hasSession = (groupId?: string) => (existing || []).some((es) => es.groupId === groupId && es.serviceTimeId === stId && DateHelper.formatHtml5Date(es.sessionDate) === day);
    return otherGroups.filter((g) => !hasSession(g.id)).map((g) => ({ groupId: g.id, serviceTimeId: stId, sessionDate } as SessionInterface));
  };

  const onValid = async (values: SessionForm) => {
    if (!props.group?.id) return;
    const sessionDate = new Date(values.sessionDate);
    const s = { ...(props.session || {}), groupId: props.group.id, sessionDate, notes } as SessionInterface & { notes?: string };
    if (!UniqueIdHelper.isMissing(values.serviceTimeId)) s.serviceTimeId = values.serviceTimeId;
    else {
      // Saved as null so the session has no service time.
      const clearable: { serviceTimeId: string | null } = s;
      clearable.serviceTimeId = null;
    }
    setSaveError("");
    try {
      const sessions = [s];
      if (isAdd && values.allGroups && s.serviceTimeId && otherGroups.length > 0) sessions.push(...await getOtherSessions(DateHelper.formatHtml5Date(values.sessionDate), sessionDate, s.serviceTimeId));
      await ApiHelper.post("/sessions", sessions, "AttendanceApi");
    } catch {
      setSaveError(Locale.label("groups.sessionEdit.saveError", "The session could not be saved. Please try again."));
      return;
    }
    props.updatedFunction(s);
    if (isAdd) setValue("sessionDate", DateHelper.formatHtml5Date(new Date()));
  };

  React.useEffect(() => {
    if (props.group.id !== undefined) loadData();
  }, [props.group, loadData]);

  React.useEffect(() => {
    if (props.session?.id) {
      setLoading(true);
      ApiHelper.get("/sessions/" + props.session.id, "AttendanceApi")
        .then((data: (SessionInterface & { notes?: string }) | null) => {
          const sessionDate = data?.sessionDate && !isNaN(new Date(data.sessionDate).getTime())
            ? DateHelper.formatHtml5Date(data.sessionDate)
            : DateHelper.formatHtml5Date(new Date());
          reset({
            sessionDate,
            serviceTimeId: data?.serviceTimeId || ""
          });
          setNotes(data?.notes || "");
          setLoading(false);
        })
        .catch((error: unknown) => {
          console.error("Failed to load session:", error);
          setLoading(false);
        });
    } else {
      setLoading(false);
    }
  }, [props.session?.id, reset]);

  const getServiceTimes = () => {
    if (groupServiceTimes.length === 0) return <></>;
    return (
      <Controller name="serviceTimeId" control={control} render={({ field }) => (
        <FormControl fullWidth>
          <InputLabel id="service-time">{Locale.label("groups.sessionAdd.srvTime")}</InputLabel>
          <Select {...field} value={field.value ?? ""} label={Locale.label("groups.sessionAdd.srvTime")} labelId="service-time">
            {groupServiceTimes.map((gst, i) => (
              <MenuItem key={i} value={gst.serviceTimeId}>{gst.serviceTime?.name}</MenuItem>
            ))}
          </Select>
        </FormControl>
      )} />
    );
  };

  const getAllGroups = () => {
    if (!isAdd || otherGroups.length === 0) return <></>;
    const serviceTimeName = groupServiceTimes.find((gst) => gst.serviceTimeId === serviceTimeId)?.serviceTime?.name || "";
    const label = Locale.label("groups.sessionAdd.allGroups").replace("{count}", otherGroups.length.toString()).replace("{serviceTime}", serviceTimeName);
    return (
      <Controller name="allGroups" control={control} render={({ field }) => (
        <FormControlLabel label={label} control={<Checkbox checked={!!field.value} onChange={(ev) => field.onChange(ev.target.checked)} inputProps={{ "data-testid": "session-all-groups" } as React.InputHTMLAttributes<HTMLInputElement>} />} />
      )} />
    );
  };

  if (loading) {
    return (
      <Box data-cy="edit-session-box">
        <FormCard icon="edit" title={Locale.label("groups.sessionEdit.sesEdit")} onCancel={handleCancel} help="docs/b1-admin/attendance/">
          <Loading />
        </FormCard>
      </Box>
    );
  }

  return (
    <Box data-cy={isAdd ? "add-session-box" : "edit-session-box"}>
      {ConfirmDialogElement}
      <FormCard
        icon={isAdd ? "calendar_month" : "edit"}
        title={isAdd ? Locale.label("groups.sessionAdd.sesAdd") : Locale.label("groups.sessionEdit.sesEdit")}
        onSave={handleSubmit(onValid)}
        onCancel={handleCancel}
        onDelete={isAdd ? undefined : handleDelete}
        help="docs/b1-admin/attendance/">
        <ErrorMessages errors={summaryErrors} />
        <Grid container spacing={2}>
          {groupServiceTimes.length > 0 && <Grid size={{ xs: 12, sm: 6 }}>{getServiceTimes()}</Grid>}
          <Grid size={{ xs: 12, sm: groupServiceTimes.length > 0 ? 6 : 12 }}>
            <Controller name="sessionDate" control={control} rules={{ validate: validateDate }} render={({ field }) => (
              <AppDatePicker fullWidth label={Locale.label("groups.sessionAdd.sesDate")} data-testid="session-date-input" aria-label={Locale.label("groups.sessionAdd.sessionDateAria")} error={!!e.sessionDate} helperText={e.sessionDate?.message} {...field} />
            )} />
          </Grid>
          {isAdd && otherGroups.length > 0 && <Grid size={{ xs: 12 }}>{getAllGroups()}</Grid>}
          <Grid size={{ xs: 12 }}>
            <MarkdownEditor value={notes} onChange={setNotes} style={{ maxHeight: 240, overflowY: "auto" }} placeholder={Locale.label("groups.sessionEdit.notes")} data-testid="session-notes-editor" />
          </Grid>
        </Grid>
      </FormCard>
    </Box>
  );
};
