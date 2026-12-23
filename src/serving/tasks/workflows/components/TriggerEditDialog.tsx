import React from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { type ConditionInterface } from "@churchapps/helpers";
import { Dialog, DialogTitle, DialogContent, DialogActions, Button, FormControl, InputLabel, Select, MenuItem, TextField, Stack, Typography, FormControlLabel, Switch, Checkbox, IconButton, Box, ToggleButtonGroup, ToggleButton, Chip } from "@mui/material";
import { Delete as DeleteIcon, Add as AddIcon } from "@mui/icons-material";
import { ConditionEdit } from "../../components/conditions/ConditionEdit";
import { serverLabel } from "../../../../helpers/serverLabels";

interface FieldDef { key: string; label: string; type: string; options?: { value: string; label: string }[]; optionsSource?: string }
interface EventDef { eventType: string; label: string; recordType: string; fields: FieldDef[] }
interface ConditionRow { field: string; operator: string; value: string }
interface ConditionNode extends ConditionRow { type: string }
interface NamedRecord { id: string; name: string }
export interface WorkflowTriggerInterface {
  id?: string; name?: string; triggerKind?: string; eventType?: string; recurs?: string; workflowId?: string; stepId?: string; conditions?: string;
  oncePerSubject?: boolean; allowRepeatAfterClose?: boolean; active?: boolean
}
interface StepInterface { id?: string; name?: string }

interface Props {
  trigger: WorkflowTriggerInterface;
  workflowId: string; // the trigger always targets this one workflow (board context)
  events: EventDef[];
  onClose: () => void;
  onSave: () => void;
}

const operatorLabel = (operator: string) => {
  switch (operator) {
    case "=": return Locale.label("tasks.eventTriggers.opIs");
    case "!=": return Locale.label("tasks.eventTriggers.opIsNot");
    case ">": return Locale.label("tasks.eventTriggers.opGreater");
    case "<": return Locale.label("tasks.eventTriggers.opLess");
    case ">=": return Locale.label("tasks.eventTriggers.opAtLeast");
    case "<=": return Locale.label("tasks.eventTriggers.opAtMost");
    case "contains": return Locale.label("tasks.eventTriggers.opContains");
    case "in": return Locale.label("tasks.eventTriggers.opIn");
    case "notIn": return Locale.label("tasks.eventTriggers.opNotIn");
    default: return operator;
  }
};
// Fixed choices come from the Api in English; funds, groups, forms and the like carry the church's own names.
const optionLabel = (field: { optionsSource?: string } | undefined, option: { label: string }) => (field?.optionsSource ? option.label : serverLabel(option.label));
const RECUR_OPTIONS = ["daily", "weekly", "monthly", "yearly"];

const isListOperator = (operator: string) => operator === "in" || operator === "notIn";
const splitList = (value: string) => String(value || "").split(",").map((v) => v.trim()).filter(Boolean);
// The picked values of an "is one of" row. A name typed into the old free-text box maps to its option, so the rule works once saved again.
const listValues = (value: string, opts: { value: string; label: string }[]) => splitList(value).map((v) => opts.find((o) => o.value === v)?.value ?? opts.find((o) => o.label.toLowerCase() === v.toLowerCase())?.value ?? v);

const operatorsFor = (type?: string): string[] => {
  switch (type) {
    case "number": return ["=", "!=", ">", "<", ">=", "<="];
    case "select": return ["=", "!=", "in", "notIn"];
    case "string": return ["=", "!=", "contains", "in", "notIn"];
    default: return ["=", "!="];
  }
};

export const TriggerEditDialog: React.FC<Props> = (props) => {
  const [kind, setKind] = React.useState<"event" | "schedule">(props.trigger.triggerKind === "schedule" ? "schedule" : "event");
  const [name, setName] = React.useState(props.trigger.name || "");
  const [eventType, setEventType] = React.useState(props.trigger.eventType || "");
  const [recurs, setRecurs] = React.useState(props.trigger.recurs || "yearly");
  const workflowId = props.workflowId;
  const [stepId, setStepId] = React.useState(props.trigger.stepId || "");
  const [oncePerSubject, setOncePerSubject] = React.useState(props.trigger.oncePerSubject ?? true);
  // Until the switch is used, a new trigger follows the default for its event.
  const [onceChosen, setOnceChosen] = React.useState(false);
  const [allowRepeatAfterClose, setAllowRepeatAfterClose] = React.useState(props.trigger.allowRepeatAfterClose ?? false);
  const [active, setActive] = React.useState(props.trigger.active ?? true);
  const [conjunction, setConjunction] = React.useState<"AND" | "OR">("AND");
  const [rows, setRows] = React.useState<ConditionRow[]>([]);
  const [steps, setSteps] = React.useState<StepInterface[]>([]);
  const [dynamicOptions, setDynamicOptions] = React.useState<Record<string, { value: string; label: string }[]>>({});
  const [schedConditions, setSchedConditions] = React.useState<ConditionInterface[]>([]);
  const [editCondition, setEditCondition] = React.useState<ConditionInterface | null>(null);

  React.useEffect(() => {
    try {
      const parsed = props.trigger.conditions ? JSON.parse(props.trigger.conditions) : null;
      if (parsed?.type === "group") {
        setConjunction(parsed.conjunction === "OR" ? "OR" : "AND");
        setRows((parsed.children || []).filter((c: ConditionNode) => c.type === "condition").map((c: ConditionNode) => ({ field: c.field, operator: c.operator, value: c.value })));
      }
    } catch { /* ignore malformed */ }
  }, [props.trigger.conditions]);

  const eventDef = props.events.find((e) => e.eventType === eventType);

  React.useEffect(() => {
    if (!workflowId) { setSteps([]); return; }
    ApiHelper.get("/workflowSteps/workflow/" + workflowId, "DoingApi").then((s: StepInterface[]) => setSteps(s || []));
  }, [workflowId]);

  const loadSchedConditions = React.useCallback(async () => {
    if (kind !== "schedule" || !props.trigger.id) { setSchedConditions([]); return; }
    setSchedConditions(await ApiHelper.get("/conditions/trigger/" + props.trigger.id, "DoingApi"));
  }, [kind, props.trigger.id]);

  React.useEffect(() => { loadSchedConditions(); }, [loadSchedConditions]);

  React.useEffect(() => {
    const sources = new Set((eventDef?.fields || []).map((f) => f.optionsSource).filter(Boolean) as string[]);
    sources.forEach((src) => {
      if (dynamicOptions[src]) return;
      if (src === "funds") ApiHelper.get("/funds", "GivingApi").then((f: NamedRecord[]) => setDynamicOptions((p) => ({ ...p, funds: (f || []).map((x) => ({ value: x.id, label: x.name })) })));
      else if (src === "groups") ApiHelper.get("/groups", "MembershipApi").then((g: NamedRecord[]) => setDynamicOptions((p) => ({ ...p, groups: (g || []).map((x) => ({ value: x.id, label: x.name })) })));
      else if (src === "forms") ApiHelper.get("/forms", "MembershipApi").then((f: NamedRecord[]) => setDynamicOptions((p) => ({ ...p, forms: (f || []).map((x) => ({ value: x.id, label: x.name })) })));
      else if (src === "lists") ApiHelper.get("/lists", "MembershipApi").then((l: NamedRecord[]) => setDynamicOptions((p) => ({ ...p, lists: (l || []).map((x) => ({ value: x.id, label: x.name })) })));
      else if (src === "events") ApiHelper.get("/events/registerable", "ContentApi").then((ev: { id: string; title?: string }[]) => setDynamicOptions((p) => ({ ...p, events: (ev || []).map((x) => ({ value: x.id, label: x.title || x.id })) })));
    });
  }, [eventType]);

  const selectEvent = (value: string) => {
    setEventType(value);
    setRows([]);
    // A donor gives again and again, so a new Donation trigger starts for every gift unless "Only once per person" is switched on.
    if (!props.trigger.id && !onceChosen) setOncePerSubject(value !== "donation.created");
  };

  const fieldDef = (key: string) => eventDef?.fields.find((f) => f.key === key);
  const optionsForField = (f?: FieldDef) => f?.options || (f?.optionsSource ? dynamicOptions[f.optionsSource] : undefined) || [];

  const addRow = () => {
    const first = eventDef?.fields[0];
    if (!first) return;
    setRows([...rows, { field: first.key, operator: operatorsFor(first.type)[0], value: "" }]);
  };

  const updateRow = (i: number, patch: Partial<ConditionRow>) => {
    setRows(rows.map((r, idx) => {
      if (idx !== i) return r;
      const next = { ...r, ...patch };
      if (patch.field) next.operator = operatorsFor(fieldDef(patch.field)?.type)[0]; // reset op when field changes
      if (patch.field) next.value = "";
      // "is one of" keeps a list; going back to a single-value operator keeps its first entry.
      if (patch.operator && !isListOperator(patch.operator) && optionsForField(fieldDef(next.field)).length > 0) next.value = splitList(next.value)[0] || "";
      return next;
    }));
  };

  const removeRow = (i: number) => setRows(rows.filter((_, idx) => idx !== i));

  const canSave = kind === "event"
    ? !!name && !!eventType && !!workflowId && rows.every((r) => r.field && r.operator && (r.value !== "" || r.operator === "!=" || r.operator === "notIn"))
    : !!name && !!recurs && !!workflowId;

  const save = async () => {
    if (kind === "event") {
      const valueOf = (r: ConditionRow) => {
        const opts = optionsForField(fieldDef(r.field));
        return isListOperator(r.operator) && opts.length > 0 ? listValues(r.value, opts).join(",") : r.value;
      };
      const conditions = rows.length > 0
        ? JSON.stringify({ type: "group", conjunction, children: rows.map((r) => ({ type: "condition", field: r.field, operator: r.operator, value: valueOf(r) })) })
        : null;
      await ApiHelper.post("/workflowTriggers", [{ id: props.trigger.id, name, triggerKind: "event", eventType, recurs: null, workflowId, stepId: stepId || null, conditions, oncePerSubject, allowRepeatAfterClose, active }], "DoingApi");
    } else {
      await ApiHelper.post("/workflowTriggers", [{ id: props.trigger.id, name, triggerKind: "schedule", eventType: null, recurs, workflowId, stepId: stepId || null, conditions: null, oncePerSubject, allowRepeatAfterClose, active }], "DoingApi");
    }
    props.onSave();
  };

  // Schedule conditions live under the trigger's server-created root conjunction.
  const addSchedCondition = async () => {
    if (!props.trigger.id) return;
    const conj: { id?: string }[] = await ApiHelper.get("/conjunctions/trigger/" + props.trigger.id, "DoingApi");
    if (conj[0]?.id) setEditCondition({ conjunctionId: conj[0].id, field: "" });
  };

  const deleteSchedCondition = async (c: ConditionInterface) => {
    await ApiHelper.delete("/conditions/" + c.id, "DoingApi");
    loadSchedConditions();
  };

  const renderValueInput = (row: ConditionRow, i: number) => {
    const f = fieldDef(row.field);
    const opts = optionsForField(f);
    // "is one of" / "is not one of" on a pick-list field: the server compares ids, so the choices are picked, never typed.
    if (opts.length > 0 && isListOperator(row.operator)) {
      const selected = listValues(row.value, opts);
      const labelFor = (v: string) => { const opt = opts.find((o) => o.value === v); return opt ? optionLabel(f, opt) : v; };
      return (
        <FormControl size="small" sx={{ minWidth: 140, maxWidth: 320 }}>
          <InputLabel>{Locale.label("tasks.eventTriggers.value")}</InputLabel>
          <Select multiple inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.value") }} label={Locale.label("tasks.eventTriggers.value")} value={selected} renderValue={(vals) => (vals as string[]).map(labelFor).join(", ")} data-testid={"condition-value-" + i} onChange={(e) => updateRow(i, { value: (e.target.value as string[]).join(",") })}>
            {opts.map((o) => <MenuItem key={o.value} value={o.value}>{optionLabel(f, o)}</MenuItem>)}
            {selected.filter((v) => !opts.some((o) => o.value === v)).map((v) => <MenuItem key={v} value={v}>{v}</MenuItem>)}
          </Select>
        </FormControl>
      );
    }
    const useSelect = opts.length > 0 && (row.operator === "=" || row.operator === "!=");
    if (useSelect) {
      return (
        <FormControl size="small" sx={{ minWidth: 140 }}>
          <InputLabel>{Locale.label("tasks.eventTriggers.value")}</InputLabel>
          <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.value") }} label={Locale.label("tasks.eventTriggers.value")} value={row.value} data-testid={"condition-value-" + i} onChange={(e) => updateRow(i, { value: e.target.value })}>
            {opts.map((o) => <MenuItem key={o.value} value={o.value}>{optionLabel(f, o)}</MenuItem>)}
          </Select>
        </FormControl>
      );
    }
    return (
      <TextField size="small" label={Locale.label("tasks.eventTriggers.value")} type={f?.type === "number" ? "number" : "text"} value={row.value} data-testid={"condition-value-" + i} onChange={(e) => updateRow(i, { value: e.target.value })} sx={{ minWidth: 140 }} />
    );
  };

  if (editCondition) {
    return (
      <Dialog open={true} onClose={() => setEditCondition(null)} maxWidth="md" fullWidth>
        <DialogContent>
          <ConditionEdit condition={editCondition} onCancel={() => setEditCondition(null)} onSave={() => { setEditCondition(null); loadSchedConditions(); }} />
        </DialogContent>
      </Dialog>
    );
  }

  const stepSelect = (
    <FormControl fullWidth size="small">
      <InputLabel shrink>{Locale.label("tasks.eventTriggers.step")}</InputLabel>
      <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.step") }} displayEmpty label={Locale.label("tasks.eventTriggers.step")} value={stepId} data-testid="trigger-step-select" onChange={(e) => setStepId(e.target.value)}>
        <MenuItem value="">{Locale.label("tasks.eventTriggers.firstStep")}</MenuItem>
        {steps.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
      </Select>
    </FormControl>
  );

  return (
    <Dialog open={true} onClose={props.onClose} maxWidth="md" fullWidth>
      <DialogTitle>{props.trigger.id ? Locale.label("tasks.eventTriggers.editTrigger") : Locale.label("tasks.eventTriggers.addTrigger")}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <ToggleButtonGroup size="small" exclusive value={kind} onChange={(_e, v) => v && setKind(v)} data-testid="trigger-kind" disabled={!!props.trigger.id}>
            <ToggleButton value="event" data-testid="trigger-kind-event">{Locale.label("tasks.eventTriggers.kindEvent")}</ToggleButton>
            <ToggleButton value="schedule" data-testid="trigger-kind-schedule">{Locale.label("tasks.eventTriggers.kindSchedule")}</ToggleButton>
          </ToggleButtonGroup>

          <TextField fullWidth size="small" label={Locale.label("tasks.eventTriggers.name")} value={name} data-testid="trigger-name" onChange={(e) => setName(e.target.value)} />

          {kind === "event" ? (
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("tasks.eventTriggers.event")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.event") }} label={Locale.label("tasks.eventTriggers.event")} value={eventType} data-testid="trigger-event-select" onChange={(e) => selectEvent(e.target.value)}>
                {props.events.map((ev) => <MenuItem key={ev.eventType} value={ev.eventType}>{serverLabel(ev.label)}</MenuItem>)}
              </Select>
            </FormControl>
          ) : (
            <FormControl fullWidth size="small">
              <InputLabel>{Locale.label("tasks.eventTriggers.recurs")}</InputLabel>
              <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.recurs") }} label={Locale.label("tasks.eventTriggers.recurs")} value={recurs} data-testid="trigger-recurs-select" onChange={(e) => setRecurs(e.target.value)}>
                {RECUR_OPTIONS.map((r) => <MenuItem key={r} value={r}>{Locale.label("tasks.eventTriggers.recur_" + r)}</MenuItem>)}
              </Select>
            </FormControl>
          )}

          {stepSelect}

          {kind === "event" ? (
            <Box>
              <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 1 }}>
                <Typography variant="subtitle2">{Locale.label("tasks.eventTriggers.conditions")}</Typography>
                <ToggleButtonGroup size="small" exclusive value={conjunction} onChange={(_e, v) => v && setConjunction(v)} data-testid="condition-conjunction">
                  <ToggleButton value="AND">{Locale.label("tasks.eventTriggers.matchAll")}</ToggleButton>
                  <ToggleButton value="OR">{Locale.label("tasks.eventTriggers.matchAny")}</ToggleButton>
                </ToggleButtonGroup>
              </Stack>

              {rows.length === 0 && <Typography variant="body2" color="text.secondary">{Locale.label("tasks.eventTriggers.noConditions")}</Typography>}

              <Stack spacing={1}>
                {rows.map((row, i) => (
                  <Stack key={i} direction="row" spacing={1} alignItems="center">
                    <FormControl size="small" sx={{ minWidth: 180 }}>
                      <InputLabel>{Locale.label("tasks.eventTriggers.field")}</InputLabel>
                      <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.field") }} label={Locale.label("tasks.eventTriggers.field")} value={row.field} data-testid={"condition-field-" + i} onChange={(e) => updateRow(i, { field: e.target.value })}>
                        {(eventDef?.fields || []).map((f) => <MenuItem key={f.key} value={f.key}>{serverLabel(f.label)}</MenuItem>)}
                      </Select>
                    </FormControl>
                    <FormControl size="small" sx={{ minWidth: 130 }}>
                      <InputLabel>{Locale.label("tasks.eventTriggers.operator")}</InputLabel>
                      <Select inputProps={{ "aria-label": Locale.label("tasks.eventTriggers.operator") }} label={Locale.label("tasks.eventTriggers.operator")} value={row.operator} data-testid={"condition-operator-" + i} onChange={(e) => updateRow(i, { operator: e.target.value })}>
                        {operatorsFor(fieldDef(row.field)?.type).map((op) => <MenuItem key={op} value={op}>{operatorLabel(op)}</MenuItem>)}
                      </Select>
                    </FormControl>
                    {renderValueInput(row, i)}
                    <IconButton aria-label={Locale.label("common.delete")} size="small" onClick={() => removeRow(i)} data-testid={"remove-condition-" + i}><DeleteIcon fontSize="small" /></IconButton>
                  </Stack>
                ))}
              </Stack>

              <Button size="small" startIcon={<AddIcon />} disabled={!eventDef} onClick={addRow} data-testid="add-condition-button" sx={{ mt: 1 }}>{Locale.label("tasks.eventTriggers.addCondition")}</Button>
            </Box>
          ) : (
            <Box>
              <Typography variant="subtitle2" sx={{ mb: 1 }}>{Locale.label("tasks.eventTriggers.conditions")}</Typography>
              {!props.trigger.id ? (
                <Typography variant="body2" color="text.secondary" sx={{ fontStyle: "italic" }}>{Locale.label("tasks.eventTriggers.saveRuleFirst")}</Typography>
              ) : (
                <>
                  <Stack direction="row" spacing={0.5} flexWrap="wrap">
                    {schedConditions.map((c) => <Chip key={c.id} size="small" label={c.label || c.field} data-testid={"sched-condition-" + c.id} onDelete={() => deleteSchedCondition(c)} />)}
                    {schedConditions.length === 0 && <Typography variant="body2" color="text.secondary">{Locale.label("tasks.eventTriggers.noConditions")}</Typography>}
                  </Stack>
                  <Button size="small" startIcon={<AddIcon />} onClick={addSchedCondition} data-testid="add-sched-condition-button" sx={{ mt: 1 }}>{Locale.label("tasks.eventTriggers.addCondition")}</Button>
                </>
              )}
            </Box>
          )}

          <Stack direction="row" spacing={3}>
            <Box>
              <FormControlLabel control={<Switch checked={oncePerSubject} data-testid="trigger-once" onChange={(e) => { setOnceChosen(true); setOncePerSubject(e.target.checked); }} />} label={Locale.label("tasks.eventTriggers.oncePerSubject")} />
              {oncePerSubject && (
                <Box sx={{ pl: 4 }}>
                  <FormControlLabel control={<Checkbox size="small" checked={allowRepeatAfterClose} data-testid="trigger-repeat-after-close" onChange={(e) => setAllowRepeatAfterClose(e.target.checked)} />} label={Locale.label("tasks.eventTriggers.allowRepeatAfterClose")} />
                </Box>
              )}
            </Box>
            <FormControlLabel control={<Switch checked={active} data-testid="trigger-active" onChange={(e) => setActive(e.target.checked)} />} label={Locale.label("tasks.eventTriggers.active")} sx={{ alignSelf: "flex-start" }} />
          </Stack>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={props.onClose}>{Locale.label("common.cancel")}</Button>
        <Button variant="contained" disabled={!canSave} data-testid="save-trigger-button" onClick={save}>{Locale.label("common.save")}</Button>
      </DialogActions>
    </Dialog>
  );
};
