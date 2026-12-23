import React from "react";
import { Box, type SxProps, type Theme } from "@mui/material";
import { useQueryClient } from "@tanstack/react-query";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { ApiListType } from "@churchapps/helpers";
import { SCREEN_REGISTRY, setNestedValue, type EntityType, type Scope, type SlotBlock } from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { BlockContext, type BlockContextValue, type BlockLayout, type SlotFormState } from "../blocks/BlockContext";
import { BlockErrorBoundary } from "../blocks/BlockErrorBoundary";
import { LazyRenderBlocks } from "../blocks/LazyRenderBlocks";
import { invalidateCustomValues, saveCustomFieldValues, useEntityCustomFields, useFieldDefs } from "../hooks/useCustomFields";
import { hydrateCustomValues } from "../format";
import { coerceNative } from "../nativeFields";
import { baseScope, blockIsVisible, blocksNeedCustom } from "../scope";
import type { CustomValues } from "../types";

export interface SlotContext {
  /** Defaults to the screen's record type from SCREEN_REGISTRY. */
  entityType?: EntityType | null;
  entityId?: string | null;
  /** The native record; in scope as `<entityType>`. */
  record?: unknown;
  /** Custom values (stored text) when the screen already has them; otherwise they load on demand. */
  custom?: CustomValues;
  /** Extra names in scope (e.g. row). */
  scope?: Scope;
  /** After an inline form or inlineEdit saves. */
  onSaved?: () => void;
  /** Persist native field changes ({ "person.contactInfo.email": "..." }). Defaults to re-posting the record. */
  onSaveNative?: (native: Record<string, unknown>) => Promise<void>;
  /** Edit screens: inputs bind to the screen's form instead of saving. */
  form?: SlotFormState;
}

const NATIVE_SAVERS: Partial<Record<EntityType, [string, ApiListType]>> = {
  person: ["/people", "MembershipApi"],
  group: ["/groups", "MembershipApi"],
  fund: ["/funds", "GivingApi"],
  campaign: ["/campaigns", "GivingApi"],
  donationBatch: ["/donationbatches", "GivingApi"],
  donation: ["/donations", "GivingApi"],
  event: ["/events", "ContentApi"],
  plan: ["/plans", "DoingApi"],
  task: ["/tasks", "DoingApi"]
};

/** Apply "<entityType>.a.b" values (booleans/numbers coerced) to a copy of the record and post it to the record's own endpoint. */
export const saveNativeFields = async (entityType: EntityType, record: unknown, native: Record<string, unknown>) => {
  const target = NATIVE_SAVERS[entityType];
  if (!target || !record || typeof record !== "object") throw new Error(Locale.label("customizations.cannotSaveHere"));
  const copy = JSON.parse(JSON.stringify(record));
  for (const [path, value] of Object.entries(native)) {
    const segs = path.split(".");
    if (segs[0] !== entityType || segs.length < 2) continue;
    setNestedValue(copy, segs.slice(1), coerceNative(entityType, path, value));
  }
  await ApiHelper.post(target[0], [copy], target[1]);
};

const renderLazyBlocks = (blocks: SlotBlock[], layout?: BlockLayout) => <LazyRenderBlocks blocks={blocks} layout={layout} />;

/**
 * Builds the block context for a screen + record. Shared by CustomSlot, custom sections and custom views.
 * `needsCustom` turns on the custom field definition/value queries; pass false when no block reads `custom.*`.
 */
export const useBlockContextValue = (screenId: string, context: SlotContext, needsCustom: boolean): BlockContextValue => {
  const queryClient = useQueryClient();
  const entityType = context.entityType !== undefined ? context.entityType : SCREEN_REGISTRY[screenId]?.entityType ?? null;
  const entityId = context.entityId || undefined;
  const { defs } = useFieldDefs(entityType, needsCustom);
  const loaded = useEntityCustomFields(entityType, entityId, needsCustom && !context.custom);
  const rawCustom = context.custom ?? loaded.values;
  const custom = React.useMemo(() => hydrateCustomValues(rawCustom, defs), [rawCustom, defs]);

  const scope = React.useMemo<Scope>(() => ({
    ...baseScope(),
    ...(entityType ? { [entityType]: context.record ?? {} } : {}),
    custom,
    ...(context.scope || {})
  }), [entityType, context.record, custom, context.scope]);

  const { record, onSaved, onSaveNative } = context;
  const saveValues = React.useCallback(async (customUpdates: Record<string, unknown>, native: Record<string, unknown>) => {
    if (!entityType) throw new Error(Locale.label("customizations.nothingToSaveTo"));
    if (Object.keys(customUpdates).length) {
      if (!entityId) throw new Error(Locale.label("customizations.saveRecordFirst"));
      await saveCustomFieldValues(entityType, entityId, customUpdates);
      invalidateCustomValues(queryClient, entityType);
    }
    if (Object.keys(native).length) {
      if (onSaveNative) await onSaveNative(native);
      else await saveNativeFields(entityType, record, native);
    }
    onSaved?.();
  }, [entityType, entityId, record, onSaved, onSaveNative, queryClient]);

  return React.useMemo<BlockContextValue>(() => ({
    screenId,
    entityType,
    entityId,
    scope,
    rawCustom,
    defs,
    saveValues: entityType ? saveValues : undefined,
    form: context.form,
    renderBlocks: renderLazyBlocks
  }), [
    screenId, entityType, entityId, scope, rawCustom, defs, saveValues, context.form
  ]);
};

interface Props {
  screenId: string;
  slot: string;
  context?: SlotContext;
  /** How the slot's blocks lay out: stack (default), row (chips/buttons), grid (edit-screen inputs), rows (detail lines). */
  layout?: BlockLayout;
  /** Applied to a wrapper Box, only when something renders. */
  sx?: SxProps<Theme>;
  /** Wrap the rendered blocks (e.g. in a Grid container), only when something renders. */
  wrap?: (children: React.ReactNode) => React.ReactNode;
}

const EMPTY: SlotContext = {};
const NO_BLOCKS: SlotBlock[] = [];

/** Renders a slot's blocks for the current screen, or nothing at all when the slot is unused. */
export const CustomSlot: React.FC<Props> = ({ screenId, slot, context = EMPTY, layout = "stack", sx, wrap }) => {
  const { resolveScreen } = useCustomizations();
  const blocks = React.useMemo(() => resolveScreen(screenId).slots[slot] || NO_BLOCKS, [resolveScreen, screenId, slot]);
  const needsCustom = React.useMemo(() => blocksNeedCustom(blocks), [blocks]);
  const value = useBlockContextValue(screenId, context, needsCustom);
  if (blocks.length === 0) return null;
  const visible = blocks.filter((b) => b && typeof b === "object" && blockIsVisible(b, value.scope));
  if (visible.length === 0) return null;
  const body = (
    <BlockContext.Provider value={value}>
      <BlockErrorBoundary label={`${screenId} ${slot}`}>
        <LazyRenderBlocks blocks={visible} layout={layout} />
      </BlockErrorBoundary>
    </BlockContext.Provider>
  );
  const wrapped = wrap ? wrap(body) : body;
  const testId = `custom-slot-${screenId}-${slot}`.replace(/[^a-zA-Z0-9_-]/g, "-");
  if (layout === "row" || layout === "inline") return <Box component="span" data-testid={testId} sx={[{ display: "inline-flex", flexWrap: "wrap", gap: 1, alignItems: "center" }, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]}>{wrapped}</Box>;
  return <Box data-testid={testId} sx={sx}>{wrapped}</Box>;
};

/** Renders arbitrary blocks (a custom section card, a custom view) with a screen's record context. */
export const CustomBlocks: React.FC<{ screenId: string; blocks: SlotBlock[]; context?: SlotContext; layout?: BlockLayout }> = ({ screenId, blocks, context = EMPTY, layout = "stack" }) => {
  const needsCustom = React.useMemo(() => blocksNeedCustom(blocks), [blocks]);
  const value = useBlockContextValue(screenId, context, needsCustom);
  if (!blocks.length) return null;
  return (
    <BlockContext.Provider value={value}>
      <BlockErrorBoundary label={screenId}>
        <LazyRenderBlocks blocks={blocks} layout={layout} />
      </BlockErrorBoundary>
    </BlockContext.Provider>
  );
};
