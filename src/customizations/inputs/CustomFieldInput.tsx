import React from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { PersonInterface } from "@churchapps/helpers";
import {
  Autocomplete,
  Box,
  Checkbox,
  Chip,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  InputAdornment,
  MenuItem,
  Radio,
  RadioGroup,
  Rating,
  Slider,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography
} from "@mui/material";
import type { CustomFieldChoice, CustomFieldValidation, InputType } from "@churchapps/customizations";
import { AppDatePicker } from "../../components/AppDatePicker";
import { useCampuses } from "../../hooks/useCampuses";
import { choiceLabel, choiceValue, toBoolean, toList, valueToText as asText } from "../format";
import { SAFE_ENTITY_ID } from "../display/EntityNameCache";

// The phone input carries libphonenumber-js (~240 KB); it loads only when a phone input renders.
const MuiTelInput = React.lazy(() => import("mui-tel-input").then((m) => ({ default: m.MuiTelInput })));

export interface CustomFieldInputProps {
  input: InputType;
  /** Stored text (multiSelect: a JSON array; booleans: "true"/"false"). */
  value: unknown;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  helperText?: string;
  required?: boolean;
  readOnly?: boolean;
  error?: string;
  choices?: CustomFieldChoice[];
  min?: number;
  max?: number;
  step?: number;
  /** heading / infoText, already templated. */
  text?: string;
  /** Used for ids and data-testid. */
  name?: string;
  autoFocus?: boolean;
  size?: "small" | "medium";
}

/** A message when a value breaks required/validation rules, else null. */
export const validateInputValue = (value: unknown, opts: { required?: boolean; validation?: CustomFieldValidation; input?: InputType; label?: string }): string | null => {
  const text = asText(value).trim();
  const label = opts.label || Locale.label("customizations.thisField");
  const isBool = opts.input === "checkbox" || opts.input === "switch" || opts.input === "consentCheckbox" || opts.input === "yesNo";
  const empty = text === "" || (opts.input === "multiSelect" && toList(text).length === 0) || ((opts.input === "consentCheckbox" || opts.input === "checkbox") && opts.required && toBoolean(text) !== true);
  if (opts.required && empty) return Locale.label("common.fieldRequired").replace("{label}", label);
  if (text === "" || isBool) return null;
  const v = opts.validation;
  if (!v) return null;
  const fail = (fallback: string) => v.message || fallback;
  const numeric = ["number", "decimal", "currency", "rating", "slider"].includes(opts.input || "");
  if (numeric) {
    const n = Number(text);
    if (!Number.isFinite(n)) return fail(Locale.label("customizations.mustBeNumber").replace("{label}", label));
    if (v.min !== undefined && n < v.min) return fail(Locale.label("customizations.atLeast").replace("{label}", label).replace("{min}", v.min.toString()));
    if (v.max !== undefined && n > v.max) return fail(Locale.label("customizations.atMost").replace("{label}", label).replace("{max}", v.max.toString()));
  }
  if (v.minLength !== undefined && text.length < v.minLength) return fail(Locale.label("customizations.minLength").replace("{label}", label).replace("{min}", v.minLength.toString()));
  if (v.maxLength !== undefined && text.length > v.maxLength) return fail(Locale.label("customizations.maxLength").replace("{label}", label).replace("{max}", v.maxLength.toString()));
  if (v.pattern) {
    try {
      if (!new RegExp(v.pattern).test(text)) return fail(Locale.label("customizations.badFormat").replace("{label}", label));
    } catch { /* the validator rejects bad patterns; ignore here */ }
  }
  return null;
};

interface LookupOption { id: string; label: string }

const PersonLookup: React.FC<CustomFieldInputProps> = (props) => {
  const id = asText(props.value).trim();
  const validId = SAFE_ENTITY_ID.test(id);
  const [term, setTerm] = React.useState("");
  const [options, setOptions] = React.useState<LookupOption[]>([]);
  const current = useQuery<PersonInterface>({ queryKey: ["/people/" + encodeURIComponent(id), "MembershipApi"], enabled: validId, retry: false, staleTime: 5 * 60 * 1000 });
  const selected = id ? { id, label: current.data?.name?.display || id } : null;

  React.useEffect(() => {
    const t = term.trim();
    if (t.length < 2) { setOptions([]); return; }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      ApiHelper.post("/people/search", { term: t }, "MembershipApi")
        .then((data: PersonInterface[]) => { if (!cancelled) setOptions((data || []).slice(0, 25).map((p) => ({ id: p.id || "", label: p.name?.display || "" }))); })
        .catch(() => { if (!cancelled) setOptions([]); });
    }, 250);
    return () => { cancelled = true; window.clearTimeout(handle); };
  }, [term]);

  return (
    <Autocomplete
      size={props.size}
      options={options}
      value={selected}
      filterOptions={(x) => x}
      getOptionLabel={(o) => o.label}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onInputChange={(_, v, reason) => { if (reason === "input") setTerm(v); }}
      onChange={(_, v) => props.onChange(v?.id || "")}
      disabled={props.readOnly}
      noOptionsText={term.trim().length < 2 ? Locale.label("customizations.typeToSearch") : Locale.label("common.noResults", "No results")}
      renderInput={(params) => <TextField {...params} fullWidth label={props.label} placeholder={props.placeholder} required={props.required} error={!!props.error} helperText={props.error || props.helperText} inputProps={{ ...params.inputProps, "data-testid": props.name ? `custom-input-${props.name}` : undefined }} />}
    />
  );
};

const ListLookup: React.FC<CustomFieldInputProps & { path: string; api: "MembershipApi" | "GivingApi" }> = ({ path, api, ...props }) => {
  const list = useQuery<{ id?: string; name?: string }[]>({ queryKey: [path, api], retry: false, staleTime: 5 * 60 * 1000 });
  const options: LookupOption[] = (list.data || []).filter((x) => x.id).map((x) => ({ id: x.id || "", label: x.name || "" }));
  const id = asText(props.value);
  const selected = id ? options.find((o) => o.id === id) || { id, label: list.isLoading ? "" : id } : null;
  return (
    <Autocomplete
      size={props.size}
      options={options}
      value={selected}
      loading={list.isLoading}
      getOptionLabel={(o) => o.label}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      onChange={(_, v) => props.onChange(v?.id || "")}
      disabled={props.readOnly}
      renderInput={(params) => <TextField {...params} fullWidth label={props.label} placeholder={props.placeholder} required={props.required} error={!!props.error} helperText={props.error || props.helperText} inputProps={{ ...params.inputProps, "data-testid": props.name ? `custom-input-${props.name}` : undefined }} />}
    />
  );
};

const CampusInput: React.FC<CustomFieldInputProps> = (props) => {
  const campuses = useCampuses();
  return (
    <TextField select fullWidth size={props.size} label={props.label} value={asText(props.value)} onChange={(e) => props.onChange(e.target.value)} required={props.required} disabled={props.readOnly} error={!!props.error} helperText={props.error || props.helperText} inputProps={{ "data-testid": props.name ? `custom-input-${props.name}` : undefined }}>
      <MenuItem value="">{Locale.label("people.personEdit.noCampus", "No campus")}</MenuItem>
      {campuses.map((c) => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
    </TextField>
  );
};

/** Every manifest input type, in B1Admin's MUI style. Values in and out are the stored text form. */
export const CustomFieldInput: React.FC<CustomFieldInputProps> = (props) => {
  const { input, onChange, label, placeholder, required, readOnly, error, choices = [], min, max, step, name, size } = props;
  const text = asText(props.value);
  const helper = error || props.helperText;
  const testId = name ? `custom-input-${name}` : undefined;
  const common = { fullWidth: true, size, label, placeholder, required, disabled: readOnly, error: !!error, helperText: helper, autoFocus: props.autoFocus };
  const htmlInput = (extra: Record<string, unknown> = {}) => ({ htmlInput: { "data-testid": testId, ...extra } });

  switch (input) {
    case "heading":
      return <Typography variant="h4" component="h3" sx={{ mt: 1 }}>{props.text || label}</Typography>;
    case "divider":
      return <Divider sx={{ my: 1 }}>{label}</Divider>;
    case "infoText":
      return <Typography variant="body2" color="text.secondary">{props.text || label}</Typography>;
    case "textarea":
    case "markdown":
      return <TextField {...common} multiline minRows={input === "markdown" ? 4 : 3} value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
    case "number":
      return <TextField {...common} type="number" value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput({ min, max, step: step ?? 1, inputMode: "numeric" })} />;
    case "decimal":
      return <TextField {...common} type="number" value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput({ min, max, step: step ?? "any", inputMode: "decimal" })} />;
    case "currency":
      return (
        <TextField {...common} type="number" value={text} onChange={(e) => onChange(e.target.value)}
          slotProps={{ ...htmlInput({ min, max, step: step ?? 0.01, inputMode: "decimal" }), input: { startAdornment: <InputAdornment position="start">$</InputAdornment> } }} />
      );
    case "email":
      return <TextField {...common} type="email" value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
    case "url":
      return <TextField {...common} type="url" placeholder={placeholder || "https://"} value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
    case "file":
      return <TextField {...common} type="url" placeholder={placeholder || "https://"} helperText={helper || Locale.label("customizations.fileLinkHelp")} value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
    case "phone":
      return (
        <React.Suspense fallback={<TextField {...common} type="tel" value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />}>
          <MuiTelInput fullWidth size={size} label={label} value={text} onChange={(v) => onChange(v)} defaultCountry="US" forceCallingCode focusOnSelectCountry
            disabled={readOnly} required={required} error={!!error} helperText={helper} slotProps={htmlInput()} />
        </React.Suspense>
      );
    case "date":
      return <AppDatePicker {...common} value={text.slice(0, 10)} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
    case "dateTime":
      return <TextField {...common} type="datetime-local" value={text.slice(0, 16)} onChange={(e) => onChange(e.target.value)} slotProps={{ ...htmlInput(), inputLabel: { shrink: true } }} />;
    case "color":
      return (
        <TextField {...common} type="color" value={/^#[0-9a-fA-F]{6}$/.test(text) ? text : "#000000"} onChange={(e) => onChange(e.target.value)} slotProps={{ ...htmlInput(), inputLabel: { shrink: true } }} />
      );
    case "select":
      return (
        <TextField {...common} select value={text} onChange={(e) => onChange(e.target.value)} slotProps={{ htmlInput: { "data-testid": testId } }}>
          <MenuItem value=""><em>{Locale.label("common.none", "None")}</em></MenuItem>
          {choices.map((c) => <MenuItem key={choiceValue(c)} value={choiceValue(c)}>{choiceLabel(c)}</MenuItem>)}
        </TextField>
      );
    case "multiSelect": {
      const selected = toList(text);
      const options = choices.map(choiceValue);
      return (
        <Autocomplete
          multiple
          size={size}
          disableCloseOnSelect
          options={options}
          value={selected}
          disabled={readOnly}
          getOptionLabel={(v) => choiceLabel(choices.find((c) => choiceValue(c) === v) || v)}
          onChange={(_, v) => onChange(v.length ? JSON.stringify(v) : "")}
          renderValue={(vals, getItemProps) => vals.map((v, i) => <Chip size="small" label={choiceLabel(choices.find((c) => choiceValue(c) === v) || v)} {...getItemProps({ index: i })} key={v} />)}
          renderInput={(params) => <TextField {...params} fullWidth label={label} placeholder={placeholder} required={required && selected.length === 0} error={!!error} helperText={helper} inputProps={{ ...params.inputProps, "data-testid": testId }} />}
        />
      );
    }
    case "radio":
      return (
        <FormControl error={!!error} required={required} disabled={readOnly} data-testid={testId}>
          {label && <FormLabel>{label}</FormLabel>}
          <RadioGroup row value={text} onChange={(e) => onChange(e.target.value)}>
            {choices.map((c) => <FormControlLabel key={choiceValue(c)} value={choiceValue(c)} control={<Radio size="small" />} label={choiceLabel(c)} />)}
          </RadioGroup>
          {helper && <FormHelperText>{helper}</FormHelperText>}
        </FormControl>
      );
    case "checkbox":
    case "consentCheckbox":
    case "switch": {
      const checked = toBoolean(text) === true;
      const Control = input === "switch" ? Switch : Checkbox;
      return (
        <FormControl error={!!error} required={required} disabled={readOnly}>
          <FormControlLabel
            control={<Control checked={checked} onChange={(e) => onChange(e.target.checked ? "true" : "false")} slotProps={{ input: { "data-testid": testId } as React.InputHTMLAttributes<HTMLInputElement> }} />}
            label={(input === "consentCheckbox" ? (props.text || label) : label) || ""} />
          {helper && <FormHelperText>{helper}</FormHelperText>}
        </FormControl>
      );
    }
    case "yesNo": {
      const b = toBoolean(text);
      return (
        <FormControl error={!!error} required={required} disabled={readOnly}>
          {label && <FormLabel sx={{ mb: 0.5 }}>{label}</FormLabel>}
          <ToggleButtonGroup exclusive size="small" value={b === null ? null : b ? "true" : "false"} onChange={(_, v) => onChange(v ?? "")} data-testid={testId}>
            <ToggleButton value="true">{Locale.label("common.yes", "Yes")}</ToggleButton>
            <ToggleButton value="false">{Locale.label("common.no", "No")}</ToggleButton>
          </ToggleButtonGroup>
          {helper && <FormHelperText>{helper}</FormHelperText>}
        </FormControl>
      );
    }
    case "rating":
      return (
        <FormControl error={!!error} required={required} disabled={readOnly}>
          {label && <FormLabel sx={{ mb: 0.5 }}>{label}</FormLabel>}
          <Rating value={text === "" ? null : Number(text)} max={max ?? 5} onChange={(_, v) => onChange(v === null ? "" : String(v))} readOnly={readOnly} data-testid={testId} />
          {helper && <FormHelperText>{helper}</FormHelperText>}
        </FormControl>
      );
    case "slider":
      return (
        <FormControl fullWidth error={!!error} required={required} disabled={readOnly}>
          {label && <FormLabel>{label}</FormLabel>}
          <Box sx={{ px: 1 }}>
            <Slider value={text === "" ? (min ?? 0) : Number(text)} min={min ?? 0} max={max ?? 100} step={step ?? 1} valueLabelDisplay="auto" onChange={(_, v) => onChange(String(Array.isArray(v) ? v[0] : v))} data-testid={testId} />
          </Box>
          {helper && <FormHelperText>{helper}</FormHelperText>}
        </FormControl>
      );
    case "campusSelect":
      return <CampusInput {...props} />;
    case "personLookup":
      return <PersonLookup {...props} />;
    case "groupLookup":
      return <ListLookup {...props} path="/groups" api="MembershipApi" />;
    case "fundLookup":
      return <ListLookup {...props} path="/funds" api="GivingApi" />;
    case "text":
    default:
      return <TextField {...common} value={text} onChange={(e) => onChange(e.target.value)} slotProps={htmlInput()} />;
  }
};
