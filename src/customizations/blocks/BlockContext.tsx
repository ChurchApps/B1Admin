import React from "react";
import type { EntityType, Scope, SlotBlock } from "@churchapps/customizations";
import type { FieldDef } from "../hooks/useCustomFields";

/** An edit screen's in-progress values: slot inputs read and write these and save with the native form. */
export interface SlotFormState {
  getValue: (bind: string) => unknown;
  setValue: (bind: string, value: unknown) => void;
  errors: Record<string, string>;
}

export interface BlockContextValue {
  screenId: string;
  entityType: EntityType | null;
  entityId?: string;
  /** { <entityType>: record, custom, user, church, row? }; `custom` holds typed (hydrated) values. */
  scope: Scope;
  /** The record's custom values as stored text, for inputs to edit (scope.custom is typed). */
  rawCustom?: Record<string, string>;
  defs: Map<string, FieldDef>;
  /** Persist values for the current record: custom values by key, native values by full path (e.g. "person.contactInfo.email"). */
  saveValues?: (custom: Record<string, unknown>, native: Record<string, unknown>) => Promise<void>;
  /** Set on edit screens; inputs bind here instead of saving on their own. */
  form?: SlotFormState;
  renderBlocks: (blocks: SlotBlock[], layout?: BlockLayout) => React.ReactNode;
  /** Called after a form block saves (an openModal dialog closes itself this way). */
  onFormSaved?: () => void;
}

export type BlockLayout = "stack" | "row" | "grid" | "rows" | "inline";

export const BlockContext = React.createContext<BlockContextValue | null>(null);

export const useBlockContext = () => React.useContext(BlockContext);
