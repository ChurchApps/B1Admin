import React from "react";
import { Locale } from "@churchapps/apphelper";
import { Alert, Box, Button, Grid, Stack, Typography } from "@mui/material";
import {
  DEFAULT_INPUT_FOR_FIELD_TYPE,
  STATIC_INPUT_TYPES,
  fillTemplate,
  getNestedValue,
  setNestedValue,
  type EntityType,
  type FormBlock,
  type FormFieldBlock,
  type InputType,
  type NativeFieldMeta,
  type Scope
} from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { CustomFieldInput, validateInputValue } from "../inputs/CustomFieldInput";
import { customKeyOf, hasAllPermissions, isVisible } from "../scope";
import { hydrateValue, valueToText } from "../format";
import { nativeFieldMeta } from "../nativeFields";
import type { FieldDef } from "../hooks/useCustomFields";
import { useBlockContext } from "./BlockContext";

export { nativeFieldMeta };

/** The text an input edits for a bind: custom fields from the stored text, native fields from the record. */
export const editableText = (bind: string, scope: Scope, rawCustom?: Record<string, string>): string => {
  const key = customKeyOf(bind);
  if (key && rawCustom && Object.prototype.hasOwnProperty.call(rawCustom, key)) return rawCustom[key] ?? "";
  return valueToText(getNestedValue(scope, bind));
};

export interface ResolvedFormField {
  field: FormFieldBlock;
  input: InputType;
  label: string;
  def?: FieldDef;
  native?: NativeFieldMeta;
  key: string | null;
  readOnly: boolean;
  required: boolean;
}

/** Fill in a form field's input, label, choices and flags from the bound custom field or native field. */
export const resolveFormField = (field: FormFieldBlock, defs: Map<string, FieldDef>, entityType: EntityType | null | undefined): ResolvedFormField => {
  const key = customKeyOf(field.bind);
  const def = key ? defs.get(key) : undefined;
  const native = key ? undefined : nativeFieldMeta(entityType, field.bind);
  const input = field.input || (def ? DEFAULT_INPUT_FOR_FIELD_TYPE[def.type] : native ? DEFAULT_INPUT_FOR_FIELD_TYPE[native.type] : "text");
  return {
    field,
    input,
    label: field.label ?? def?.label ?? native?.label ?? field.bind ?? "",
    def,
    native,
    key,
    readOnly: !!field.readOnly || !!native?.readOnly,
    required: field.required ?? def?.required ?? false
  };
};

/** The scope with in-progress values applied; custom values are hydrated like the stored ones. */
export const draftScope = (scope: Scope, draft: Record<string, string>, defs?: Map<string, FieldDef>): Scope => {
  const next = JSON.parse(JSON.stringify(scope || {})) as Scope;
  for (const [bind, value] of Object.entries(draft)) {
    const key = customKeyOf(bind);
    try { setNestedValue(next, bind, key ? hydrateValue(value, defs?.get(key)?.type) : value); } catch { /* forbidden path; ignore */ }
  }
  return next;
};

/** An inline editable form card (or the body of an openModal form). Saves custom and native values together. */
export const CustomFormBlock: React.FC<{ block: FormBlock; scope: Scope; defs: Map<string, FieldDef> }> = ({ block, scope, defs }) => {
  const ctx = useBlockContext();
  const { notify } = useCustomizations();
  const fields = React.useMemo(() => (block.fields || []).map((f) => resolveFormField(f, defs, ctx?.entityType)), [block.fields, defs, ctx?.entityType]);

  const rawCustom = ctx?.rawCustom;
  const initial = React.useMemo(() => {
    const out: Record<string, string> = {};
    fields.forEach((f) => {
      if (!f.field.bind || STATIC_INPUT_TYPES.includes(f.input)) return;
      const current = editableText(f.field.bind, scope, rawCustom);
      const fallback = f.field.defaultValue ?? f.def?.defaultValue;
      out[f.field.bind] = current === "" && fallback !== undefined ? valueToText(fallback) : current;
    });
    return out;
  }, [fields, scope, rawCustom]);

  const [draft, setDraft] = React.useState<Record<string, string>>(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState("");
  const initialJson = JSON.stringify(initial);
  React.useEffect(() => { setDraft(JSON.parse(initialJson)); setErrors({}); }, [initialJson]);

  const liveScope = React.useMemo(() => draftScope(scope, draft, defs), [scope, draft, defs]);
  const visible = fields.filter((f) => hasAllPermissions(f.field.permissions) && isVisible(f.field.showIf, liveScope));
  const canSave = !!ctx?.saveValues;
  const formId = block.id || "form";

  const submit = async () => {
    const nextErrors: Record<string, string> = {};
    visible.forEach((f) => {
      if (!f.field.bind || STATIC_INPUT_TYPES.includes(f.input) || f.readOnly) return;
      const message = validateInputValue(draft[f.field.bind], { required: f.required, validation: f.field.validation || f.def?.validation, input: f.input, label: f.label });
      if (message) nextErrors[f.field.bind] = message;
    });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || !ctx?.saveValues) return;

    const custom: Record<string, unknown> = {};
    const native: Record<string, unknown> = {};
    visible.forEach((f) => {
      const bind = f.field.bind;
      if (!bind || STATIC_INPUT_TYPES.includes(f.input) || f.readOnly) return;
      if ((draft[bind] ?? "") === editableText(bind, scope, rawCustom)) return;
      if (f.key) custom[f.key] = draft[bind] ?? "";
      else native[bind] = draft[bind] ?? "";
    });
    if (!Object.keys(custom).length && !Object.keys(native).length) { ctx.onFormSaved?.(); return; }
    setSaving(true);
    setSaveError("");
    try {
      await ctx.saveValues(custom, native);
      notify(Locale.label("common.saved"));
      ctx.onFormSaved?.();
    } catch (e) {
      setSaveError(e instanceof Error && e.message ? e.message : Locale.label("customizations.saveFailed"));
    }
    setSaving(false);
  };

  return (
    <Box component="form" noValidate onSubmit={(e) => { e.preventDefault(); submit(); }} data-testid={`custom-form-${formId}`}>
      {block.title && <Typography variant="h4" component="h3" sx={{ mb: 2 }}>{fillTemplate(block.title, scope)}</Typography>}
      {saveError && <Alert severity="error" sx={{ mb: 2 }}>{saveError}</Alert>}
      <Grid container spacing={3}>
        {visible.map((f, i) => (
          <Grid key={f.field.bind || i} size={f.field.grid && Object.keys(f.field.grid).length ? f.field.grid : { xs: 12 }}>
            <CustomFieldInput
              input={f.input}
              value={f.field.bind ? draft[f.field.bind] ?? "" : ""}
              onChange={(v) => { if (f.field.bind) { const bind = f.field.bind; setDraft((d) => ({ ...d, [bind]: v })); setErrors((e) => ({ ...e, [bind]: "" })); } }}
              label={f.label}
              placeholder={f.field.placeholder ?? f.def?.placeholder}
              helperText={f.field.helperText ? fillTemplate(f.field.helperText, liveScope) : f.def?.helperText}
              required={f.required}
              readOnly={f.readOnly || !canSave}
              error={f.field.bind ? errors[f.field.bind] : undefined}
              choices={f.field.choices || f.def?.choices || f.native?.choices}
              min={f.field.min ?? f.field.validation?.min}
              max={f.field.max ?? f.field.validation?.max}
              step={f.field.step}
              text={f.field.text ? fillTemplate(f.field.text, liveScope) : undefined}
              name={f.key || f.field.bind}
            />
          </Grid>
        ))}
      </Grid>
      {canSave && (
        <Stack direction="row" justifyContent="flex-end" sx={{ mt: 2 }}>
          <Button type="submit" variant="contained" disabled={saving} data-testid={`custom-form-${formId}-submit`}>{saving ? Locale.label("customizations.saving") : block.submitLabel || Locale.label("common.save")}</Button>
        </Stack>
      )}
    </Box>
  );
};
