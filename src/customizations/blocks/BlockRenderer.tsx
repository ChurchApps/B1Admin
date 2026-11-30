import React from "react";
import { Box, Grid, Stack } from "@mui/material";
import {
  DISPLAY_WIDGET_TYPES,
  LAYOUT_BLOCK_TYPES,
  STATIC_INPUT_TYPES,
  fillTemplate,
  type ActionBlock,
  type ActionGroupBlock,
  type DisplayBlock,
  type FormBlock,
  type FormFieldBlock,
  type InlineEditBlock,
  type LayoutBlock,
  type SlotBlock
} from "@churchapps/customizations";
import { ActionButton, ActionGroup } from "../actions/ActionRenderer";
import { DisplayWidget, InlineEdit, LayoutBlockView } from "../display/DisplayWidget";
import { CustomFieldInput } from "../inputs/CustomFieldInput";
import { useCustomizations } from "../CustomizationContext";
import { blockIsVisible, isVisible } from "../scope";
import { CustomFormBlock, resolveFormField } from "./CustomFormBlock";
import { useBlockContext, type BlockLayout } from "./BlockContext";
import { BlockErrorBoundary } from "./BlockErrorBoundary";

export { BlockErrorBoundary, blockIsVisible };

const DISPLAY = new Set<string>(DISPLAY_WIDGET_TYPES);
const LAYOUT = new Set<string>(LAYOUT_BLOCK_TYPES);

/** `type: "input"`, or an untyped block with an input or a bind (the input is then inferred from the field type). */
const isInputBlock = (b: SlotBlock): b is FormFieldBlock => {
  const r = b as { type?: string; input?: unknown; bind?: unknown };
  return r.type === "input" || (!r.type && (typeof r.input === "string" || typeof r.bind === "string"));
};

/** An input in an edit-screen slot: reads and writes the screen's in-progress form state. */
const SlotInput: React.FC<{ field: FormFieldBlock }> = ({ field }) => {
  const ctx = useBlockContext();
  const { resolveScreen } = useCustomizations();
  if (!ctx) return null;
  const f = resolveFormField(field, ctx.defs, ctx.entityType);
  if (STATIC_INPUT_TYPES.includes(f.input)) {
    return <CustomFieldInput input={f.input} value="" onChange={() => {}} label={field.label} text={field.text ? fillTemplate(field.text, ctx.scope) : undefined} />;
  }
  if (!field.bind || !ctx.form) return null;
  const bind = field.bind;
  // fieldOverrides apply to custom.<key> inputs as well as native ones.
  const o = resolveScreen(ctx.screenId).fieldOverrides[bind];
  if (o?.hidden || (o?.showIf && !isVisible(o.showIf, ctx.scope))) return null;
  return (
    <CustomFieldInput
      input={f.input}
      value={ctx.form.getValue(bind) ?? ""}
      onChange={(v) => ctx.form?.setValue(bind, v)}
      label={o?.label ?? f.label}
      placeholder={o?.placeholder ?? field.placeholder ?? f.def?.placeholder}
      helperText={o?.helperText ?? (field.helperText ? fillTemplate(field.helperText, ctx.scope) : f.def?.helperText)}
      required={o?.required ?? f.required}
      readOnly={o?.readOnly ?? f.readOnly}
      error={ctx.form.errors[bind]}
      choices={field.choices || f.def?.choices || f.native?.choices}
      min={field.min ?? field.validation?.min}
      max={field.max ?? field.validation?.max}
      step={field.step}
      text={field.text ? fillTemplate(field.text, ctx.scope) : undefined}
      name={f.key || bind}
    />
  );
};

const BlockView: React.FC<{ block: SlotBlock; layout: BlockLayout }> = ({ block, layout }) => {
  const ctx = useBlockContext();
  if (!ctx) return null;
  const { scope, defs } = ctx;
  if (isInputBlock(block)) return <SlotInput field={block} />;
  const type = (block as { type?: string }).type || "";
  if (type === "action") return <ActionButton action={block as ActionBlock} scope={scope} />;
  if (type === "actionGroup") return <ActionGroup block={block as ActionGroupBlock} scope={scope} />;
  if (type === "form") return <CustomFormBlock block={block as FormBlock} scope={scope} defs={defs} />;
  if (type === "inlineEdit") return <InlineEdit block={block as InlineEditBlock} scope={scope} defs={defs} />;
  if (LAYOUT.has(type)) return <LayoutBlockView block={block as LayoutBlock} scope={scope} defs={defs} renderBlocks={ctx.renderBlocks} />;
  if (DISPLAY.has(type)) return <DisplayWidget block={block as DisplayBlock} scope={scope} defs={defs} layout={layout} />;
  return null;
};

const defaultGrid = { xs: 12, md: 4 };
const fullWidth = { xs: 12 };

/** A block's grid span on edit screens: its own `grid`, else full width for headings/dividers/info text and cards, else a third. */
const gridSizeOf = (b: SlotBlock): Record<string, number> => {
  const r = b as { grid?: Record<string, number>; type?: string; input?: string };
  if (r.grid && Object.keys(r.grid).length) return r.grid;
  if (r.type === "card" || (typeof r.input === "string" && STATIC_INPUT_TYPES.includes(r.input as never))) return fullWidth;
  return defaultGrid;
};

/** Render blocks in a layout. Hidden blocks (showIf / permissions) are dropped first. */
export const RenderBlocks: React.FC<{ blocks: SlotBlock[]; layout?: BlockLayout }> = ({ blocks, layout = "stack" }) => {
  const ctx = useBlockContext();
  if (!ctx) return null;
  const visible = (blocks || []).filter((b) => b && typeof b === "object" && blockIsVisible(b, ctx.scope));
  if (visible.length === 0) return null;
  const items = visible.map((b, i) => (
    <BlockErrorBoundary key={(b as { id?: string }).id || i} label={(b as { type?: string }).type}>
      <BlockView block={b} layout={layout} />
    </BlockErrorBoundary>
  ));
  switch (layout) {
    case "grid":
      return (
        <>
          {visible.map((b, i) => (
            <Grid key={(b as { id?: string }).id || i} size={gridSizeOf(b)}>
              {items[i]}
            </Grid>
          ))}
        </>
      );
    case "row":
    case "inline":
      return <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" alignItems="center" component="span" sx={{ display: "inline-flex" }}>{items}</Stack>;
    case "rows":
      return <Stack spacing={1}>{items}</Stack>;
    case "stack":
    default:
      // A lone card renders its own container (a <section> inside record pages), so it stays a direct child and picks up
      // RecordLayout's native "section + section" dividers.
      if (visible.length === 1 && (visible[0] as { type?: string }).type === "card") return <>{items[0]}</>;
      return visible.length === 1 ? <Box>{items[0]}</Box> : <Stack spacing={2}>{items}</Stack>;
  }
};
