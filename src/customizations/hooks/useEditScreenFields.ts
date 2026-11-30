import React from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  SCREEN_REGISTRY,
  STATIC_INPUT_TYPES,
  getNestedValue,
  setNestedValue,
  walkBlocks,
  type EntityType,
  type FormFieldBlock,
  type Scope
} from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import type { SlotFormState } from "../blocks/BlockContext";
import { resolveFormField } from "../blocks/CustomFormBlock";
import { validateInputValue } from "../inputs/CustomFieldInput";
import { baseScope, blocksNeedCustom, customKeyOf, hasAllPermissions, isVisible } from "../scope";
import { hydrateCustomValues, valueToText } from "../format";
import { coerceNative } from "../nativeFields";
import type { SlotContext } from "../slots/CustomSlot";
import type { CustomValues } from "../types";
import { invalidateCustomValues, saveCustomFieldValues, useEntityCustomFields, useFieldDefs } from "./useCustomFields";

const isInput = (b: unknown): b is FormFieldBlock => {
  const r = b as { type?: string; input?: unknown; bind?: unknown };
  return !!r && (r.type === "input" || (!r.type && (typeof r.input === "string" || typeof r.bind === "string")));
};

interface Options {
  screenId: string;
  /** Slots whose inputs save with this form; defaults to every slot on the screen. */
  slots?: string[];
  entityType?: EntityType;
  /** Missing for a record that isn't created yet; pass the new id to save(). */
  entityId?: string | null;
  record?: unknown;
}

/**
 * State for the inputs a manifest adds to an edit/create screen. Inputs bind to `form` (pass it to CustomSlot via
 * `slotContext`); call `validate()` before the native save, `applyNative(record)` to fold native binds into the
 * record being saved, and `save(id)` after it to store custom values. Does nothing when the screen has no inputs.
 */
export const useEditScreenFields = ({ screenId, slots, entityType: entityTypeProp, entityId, record }: Options) => {
  const queryClient = useQueryClient();
  const { resolveScreen } = useCustomizations();
  const entityType = entityTypeProp ?? SCREEN_REGISTRY[screenId]?.entityType ?? null;
  const screen = React.useMemo(() => resolveScreen(screenId), [resolveScreen, screenId]);
  const slotKey = (slots || []).join("|");

  const { inputs, needsCustom } = React.useMemo(() => {
    const out: FormFieldBlock[] = [];
    const names = slots && slots.length ? slots : Object.keys(screen.slots);
    let custom = false;
    names.forEach((name) => {
      const blocks = screen.slots[name] || [];
      if (blocksNeedCustom(blocks)) custom = true;
      walkBlocks(blocks, (b) => { if (isInput(b) && b.bind && !STATIC_INPUT_TYPES.includes(b.input as never)) out.push(b); });
    });
    // fieldOverrides showIf can read custom values too.
    if (Object.values(screen.fieldOverrides).some((o) => typeof o?.showIf === "string" && o.showIf.includes("custom"))) custom = true;
    return { inputs: out, needsCustom: custom };
  }, [screen, slotKey]);
  const hasInputs = inputs.length > 0;

  // Definitions and stored values load only when something on the screen reads or edits a custom field.
  const { defs } = useFieldDefs(entityType, needsCustom);
  const loaded = useEntityCustomFields(entityType, entityId, needsCustom);

  const initial = React.useMemo(() => {
    const out: Record<string, string> = {};
    const recordScope = entityType ? { [entityType]: record ?? {} } : {};
    inputs.forEach((field) => {
      const bind = field.bind as string;
      const key = customKeyOf(bind);
      const current = key ? loaded.values[key] ?? "" : valueToText(getNestedValue(recordScope, bind));
      const override = screen.fieldOverrides[bind]?.defaultValue;
      const fallback = field.defaultValue ?? override ?? (key ? defs.get(key)?.defaultValue : undefined);
      out[bind] = current === "" && !entityId && fallback !== undefined ? valueToText(fallback) : current;
    });
    return out;
  }, [inputs, loaded.values, record, entityType, entityId, defs, screen.fieldOverrides]);

  const [values, setValues] = React.useState<Record<string, string>>(initial);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const dirty = React.useRef(false);
  const initialJson = JSON.stringify(initial);
  React.useEffect(() => {
    if (dirty.current) return;
    setValues(JSON.parse(initialJson));
  }, [initialJson]);
  React.useEffect(() => { dirty.current = false; setErrors({}); }, [entityId]);

  const form = React.useMemo<SlotFormState>(() => ({
    getValue: (bind) => values[bind] ?? "",
    setValue: (bind, value) => {
      dirty.current = true;
      setValues((v) => ({ ...v, [bind]: valueToText(value) }));
      setErrors((e) => (e[bind] ? { ...e, [bind]: "" } : e));
    },
    errors
  }), [values, errors]);

  /** Stored custom text with the in-progress custom inputs applied. */
  const draftCustom = React.useMemo<CustomValues>(() => {
    const out: CustomValues = { ...loaded.values };
    Object.entries(values).forEach(([bind, v]) => { const key = customKeyOf(bind); if (key) out[key] = v; });
    return out;
  }, [loaded.values, values]);

  /** The record with in-progress native inputs applied (typed like the record stores them). */
  const draftRecord = React.useMemo(() => {
    if (!entityType) return record;
    const copy = JSON.parse(JSON.stringify(record ?? {}));
    Object.entries(values).forEach(([bind, v]) => {
      const segs = bind.split(".");
      if (customKeyOf(bind) || segs[0] !== entityType || segs.length < 2) return;
      try { setNestedValue(copy, segs.slice(1), coerceNative(entityType, bind, v)); } catch { /* forbidden path; ignore */ }
    });
    return copy;
  }, [entityType, record, values]);

  /** { user, church, <entityType>: record + draft, custom: typed stored values + draft } — what showIf sees while editing. */
  const scope = React.useMemo<Scope>(() => ({
    ...baseScope(),
    ...(entityType ? { [entityType]: draftRecord ?? {} } : {}),
    custom: hydrateCustomValues(draftCustom, defs)
  }), [entityType, draftRecord, draftCustom, defs]);
  const scopeWithDraft = React.useCallback((): Scope => scope, [scope]);

  /** Runs required/validation rules on visible inputs; returns the messages (empty when valid). */
  const validate = React.useCallback((): string[] => {
    if (!hasInputs) return [];
    const scope = scopeWithDraft();
    const next: Record<string, string> = {};
    inputs.forEach((field) => {
      const bind = field.bind as string;
      const o = screen.fieldOverrides[bind];
      if (!hasAllPermissions(field.permissions) || !isVisible(field.showIf, scope) || o?.hidden || (o?.showIf && !isVisible(o.showIf, scope))) return;
      const f = resolveFormField(field, defs, entityType);
      if (f.readOnly || o?.readOnly) return;
      const message = validateInputValue(values[bind], { required: o?.required ?? f.required, validation: field.validation || f.def?.validation, input: f.input, label: o?.label ?? f.label });
      if (message) next[bind] = message;
    });
    setErrors(next);
    return Object.values(next);
  }, [hasInputs, scopeWithDraft, inputs, screen.fieldOverrides, defs, entityType, values]);

  /** Fold changed native binds ("group.about") into a copy of the record about to be saved. */
  const applyNative = React.useCallback(<R extends object>(target: R): R => {
    if (!hasInputs || !entityType) return target;
    const copy = JSON.parse(JSON.stringify(target));
    inputs.forEach((field) => {
      const bind = field.bind as string;
      if (customKeyOf(bind)) return;
      const segs = bind.split(".");
      if (segs[0] !== entityType || segs.length < 2) return;
      if ((values[bind] ?? "") === (initial[bind] ?? "")) return;
      try { setNestedValue(copy, segs.slice(1), coerceNative(entityType, bind, values[bind] ?? "")); } catch { /* ignore */ }
    });
    return copy;
  }, [hasInputs, entityType, inputs, values, initial]);

  /** Store changed custom values for the record (pass the id when it was just created). */
  const save = React.useCallback(async (id?: string | null) => {
    const targetId = id || entityId;
    if (!hasInputs || !entityType || !targetId) return;
    const updates: Record<string, string> = {};
    const isNew = !entityId;
    inputs.forEach((field) => {
      const key = customKeyOf(field.bind);
      if (!key) return;
      const v = values[field.bind as string] ?? "";
      if (isNew ? v !== "" : v !== (loaded.values[key] ?? "")) updates[key] = v;
    });
    if (!Object.keys(updates).length) return;
    await saveCustomFieldValues(entityType, targetId, updates);
    invalidateCustomValues(queryClient, entityType);
    dirty.current = false;
  }, [hasInputs, entityType, entityId, inputs, values, loaded.values, queryClient]);

  const reset = React.useCallback(() => { dirty.current = false; setValues(JSON.parse(initialJson)); setErrors({}); }, [initialJson]);

  /** Pass to CustomSlot so its inputs bind to this form; blocks see the live draft (record and custom values). */
  const slotContext = React.useMemo<SlotContext>(() => ({ entityType, entityId, record: draftRecord, custom: draftCustom, form }), [entityType, entityId, draftRecord, draftCustom, form]);

  return { hasInputs, form, values, errors, validate, applyNative, save, reset, slotContext, scope, customKeys: inputs.map((i) => customKeyOf(i.bind)).filter(Boolean) as string[] };
};
