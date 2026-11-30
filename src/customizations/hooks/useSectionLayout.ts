import React from "react";
import { resolveSectionLayout, type CustomViewDefinition, type ResolvedSection } from "@churchapps/customizations";
import { useCustomizations } from "../CustomizationContext";
import { hasAllPermissions } from "../scope";

/**
 * Order, hide and relabel a screen's built-in sections and interleave `custom:<id>` cards. With no customization
 * for the screen, `sections` is exactly `builtInSections` in the given order.
 */
export const useSectionLayout = (screenId: string, builtInSections: string[]) => {
  const { merged, resolveScreen } = useCustomizations();
  const key = builtInSections.join("|");
  const sections = React.useMemo<ResolvedSection[]>(() => resolveSectionLayout(merged, screenId, builtInSections), [merged, screenId, key]);
  const screen = React.useMemo(() => resolveScreen(screenId), [resolveScreen, screenId]);
  const customViews = React.useMemo<CustomViewDefinition[]>(() => screen.customViews.filter((v) => hasAllPermissions(v.permissions)), [screen]);
  return {
    sections,
    customized: Object.prototype.hasOwnProperty.call(merged.screens, screenId),
    /** The church's label for a section, or the fallback. */
    label: (id: string, fallback: string) => screen.sections.labels[id] || fallback,
    isHidden: (id: string) => screen.sections.hidden.includes(id),
    customViews,
    /** "custom:<id>" or "<id>" → the view, when it exists and the user may see it. */
    getCustomView: (view: string | null | undefined) => {
      if (!view) return undefined;
      const id = view.startsWith("custom:") ? view.slice(7) : view;
      return customViews.find((v) => v.id === id);
    }
  };
};
