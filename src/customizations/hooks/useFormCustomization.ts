import React from "react";
import type { FieldOverride, Scope } from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { isVisible } from "../scope";

export interface ResolvedFieldOverride {
  hidden: boolean;
  required?: boolean;
  readOnly?: boolean;
  label?: string;
  placeholder?: string;
  helperText?: string;
  defaultValue?: unknown;
}

const NONE: ResolvedFieldOverride = Object.freeze({ hidden: false }) as ResolvedFieldOverride;

/**
 * fieldOverrides for an edit/create screen. `field(path)` returns only what the church changed, so with no
 * customization every native field renders exactly as before. showIf is evaluated against `scope`
 * ({ <entityType>: record, custom, user, church }).
 */
export const useFormCustomization = (screenId: string, scope: Scope = {}) => {
  const { resolveScreen } = useCustomizations();
  const overrides = React.useMemo<Record<string, FieldOverride>>(() => resolveScreen(screenId).fieldOverrides, [resolveScreen, screenId]);
  const active = Object.keys(overrides).length > 0;
  const field = (path: string): ResolvedFieldOverride => {
    if (!active || !Object.prototype.hasOwnProperty.call(overrides, path)) return NONE;
    const o = overrides[path];
    return {
      hidden: !!o.hidden || (!!o.showIf && !isVisible(o.showIf, scope)),
      ...(o.required !== undefined ? { required: o.required } : {}),
      ...(o.readOnly !== undefined ? { readOnly: o.readOnly } : {}),
      ...(o.label !== undefined ? { label: o.label } : {}),
      ...(o.placeholder !== undefined ? { placeholder: o.placeholder } : {}),
      ...(o.helperText !== undefined ? { helperText: o.helperText } : {}),
      ...(o.defaultValue !== undefined ? { defaultValue: o.defaultValue } : {})
    };
  };
  return { active, overrides, field };
};
