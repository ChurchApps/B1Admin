import React from "react";
import { Locale } from "@churchapps/apphelper";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, AlertTitle, Box, Button, Card, Chip, Divider, Grid, IconButton, LinearProgress, Link, Rating, Stack, Tooltip, Typography } from "@mui/material";
import { Check as CheckIcon, ContentCopy as CopyIcon, Edit as EditIcon, Remove as DashIcon } from "@mui/icons-material";
import {
  DEFAULT_DISPLAY_FOR_FIELD_TYPE,
  DEFAULT_INPUT_FOR_FIELD_TYPE,
  fillTemplate,
  fillUrlTemplate,
  isSafeActionUrl,
  type AlertBlock,
  type CardBlock,
  type DisplayBlock,
  type DisplayWidgetType,
  type DividerBlock,
  type EntityType,
  type GridBlock,
  type InlineEditBlock,
  type KeyValueGridBlock,
  type Scope,
  type SlotBlock,
  type StackBlock,
  type StatBlock
} from "@churchapps/customizations";
import type { CustomFieldChoice } from "@churchapps/customizations";
import { CardWithHeader, RecordHeading } from "../../components/ui";
import { InRecordContext } from "../../components/ui/RecordLayout";
import { useCustomizations } from "../CustomizationContext";
import { CustomIcon } from "../icons";
import { customKeyOf, hasPermission, readValue } from "../scope";
import { ageFrom, choiceValue, formatDateTime, formatShortDate, formatValueText, hasTimeOfDay, isEmptyValue, labelForChoice, parseDate, relativeDate, toBoolean, toList, toNumber } from "../format";
import { CustomFieldInput, validateInputValue } from "../inputs/CustomFieldInput";
import { useBlockContext, type BlockLayout } from "../blocks/BlockContext";
import { editableText, resolveFormField } from "../blocks/CustomFormBlock";
import type { FieldDef } from "../hooks/useCustomFields";
import { EntityNameContext, SAFE_ENTITY_ID } from "./EntityNameCache";

// ~72 KB of markdown rendering, loaded only when a markdown widget actually renders.
const MarkdownPreviewLight = React.lazy(() => import("@churchapps/apphelper/markdown").then((m) => ({ default: m.MarkdownPreviewLight })));

type ChipColor = "default" | "primary" | "secondary" | "success" | "warning" | "error" | "info";
const CHIP_COLORS = new Set<string>(["default", "primary", "secondary", "success", "warning", "error", "info"]);
const chipColor = (c?: string): ChipColor => (c && CHIP_COLORS.has(c) ? (c as ChipColor) : "default");
/** A chip's color: the block's colorMap, else the matching choice's own color, else the block's defaultColor. */
const colorFor = (value: string, colorMap?: Record<string, string>, defaultColor?: string, choices?: CustomFieldChoice[]) => {
  const mapped = colorMap && Object.prototype.hasOwnProperty.call(colorMap, value) ? colorMap[value] : undefined;
  const choice = (choices || []).find((c) => choiceValue(c) === value);
  const choiceColor = choice && typeof choice === "object" ? choice.color : undefined;
  return chipColor(mapped || choiceColor || defaultColor);
};

/** Field types whose values are record ids, and the record they point to. */
const REF_ENTITY: Partial<Record<string, EntityType>> = { personRef: "person", groupRef: "group", fundRef: "fund" };

// Ids are validated (SAFE_ENTITY_ID) and encoded before they reach a path, so a stored "../apiKeys" can't redirect a request.
const ENTITY_PATHS: Partial<Record<EntityType, string>> = {
  person: "/people/",
  group: "/groups/",
  fund: "/donations/funds/",
  campaign: "/donations/campaigns/",
  donationBatch: "/donations/batches/",
  task: "/serving/tasks/",
  plan: "/serving/plans/",
  song: "/serving/songs/"
};

const ENTITY_NAME_QUERIES: Partial<Record<EntityType, [string, string]>> = {
  person: ["/people/", "MembershipApi"],
  group: ["/groups/", "MembershipApi"],
  fund: ["/funds/", "GivingApi"],
  campaign: ["/campaigns/", "GivingApi"]
};

const EntityLink: React.FC<{ entityType?: EntityType; id: string }> = ({ entityType, id }) => {
  const valid = SAFE_ENTITY_ID.test(id);
  const lookup = React.useContext(EntityNameContext);
  const cached = valid && lookup ? lookup(entityType, id) : undefined;
  // A table's name cache covers most cells; anything it misses (or a lone link on a record page) fetches the record.
  const useOwn = valid && !!entityType && !!ENTITY_NAME_QUERIES[entityType] && !(cached && (cached.name || cached.loading));
  const base = entityType ? ENTITY_NAME_QUERIES[entityType] : undefined;
  const q = useQuery<{ name?: string | { display?: string }; title?: string }>({
    queryKey: base ? [base[0] + encodeURIComponent(id), base[1]] : ["noop"],
    enabled: useOwn,
    retry: false,
    staleTime: 5 * 60 * 1000
  });
  if (!valid) return <span>{id}</span>;
  const fetched = typeof q.data?.name === "string" ? q.data.name : q.data?.name?.display || q.data?.title || "";
  const name = cached?.name || fetched;
  const loading = cached?.loading || (useOwn && q.isLoading);
  const pathBase = entityType ? ENTITY_PATHS[entityType] : undefined;
  const text = name || (loading ? "…" : id);
  return pathBase ? <Link component={RouterLink} to={pathBase + encodeURIComponent(id)} sx={{ color: "var(--b1-link)" }} onClick={(e: React.MouseEvent) => e.stopPropagation()}>{text}</Link> : <span>{text}</span>;
};

const CopyButton: React.FC<{ text: string }> = ({ text }) => {
  const { notify } = useCustomizations();
  return (
    <Tooltip title={Locale.label("common.copy")}>
      <IconButton size="small" aria-label={Locale.label("common.copy")} onClick={(e) => { e.stopPropagation(); navigator.clipboard?.writeText(text).then(() => notify(Locale.label("customizations.copied"))).catch(() => notify(Locale.label("customizations.copyFailed"), "error")); }} sx={{ ml: 0.5, p: 0.25 }}>
        <CopyIcon sx={{ fontSize: 16 }} />
      </IconButton>
    </Tooltip>
  );
};

/**
 * A URL that's safe to open, or null. Every URL goes through isSafeActionUrl (https/mailto/tel or an in-app path; no
 * backslashes, credentials or control characters). Template- and expression-built URLs must also be on the pack's
 * allowedHosts; only a link bound straight to a url/file custom field may open any https:// host.
 */
const safeHref = (url: string, allowedHosts: string[], anyHost: boolean): string | null => {
  const trimmed = (url || "").trim();
  if (!trimmed) return null;
  return isSafeActionUrl(trimmed, anyHost ? undefined : allowedHosts).safe ? trimmed : null;
};

const URL_FIELD_TYPES = new Set(["url", "file"]);

export interface DisplayValueProps {
  type: DisplayWidgetType;
  value: unknown;
  block?: Partial<DisplayBlock>;
  scope?: Scope;
  def?: FieldDef;
}

/** One value rendered as a display widget (no label, no showIf). */
export const DisplayValue: React.FC<DisplayValueProps> = ({ type, value: rawValue, block = {}, scope = {}, def }) => {
  const { allowedHosts } = useCustomizations();
  const value = isEmptyValue(rawValue) && def?.defaultValue !== undefined ? def.defaultValue : rawValue;
  const empty = isEmptyValue(value);
  const emptyNode = block.emptyText ? <Typography component="span" variant="body2" color="text.secondary">{block.emptyText}</Typography> : null;
  const choices = def?.choices;

  if (type === "link") {
    const fromTemplate = !!block.url;
    const boundUrlField = !fromTemplate && !block.expr && !!def && URL_FIELD_TYPES.has(def.type);
    const href = safeHref(fromTemplate ? fillUrlTemplate(block.url || "", scope) : String(value ?? ""), allowedHosts, boundUrlField);
    const text = !empty ? String(value) : block.label || href || "";
    if (!href) return empty ? emptyNode : <span>{text}</span>;
    const target = block.target || (href.startsWith("/") ? "_self" : "_blank");
    if (href.startsWith("/") && target === "_self") return <Link component={RouterLink} to={href} sx={{ color: "var(--b1-link)" }} onClick={(e: React.MouseEvent) => e.stopPropagation()}>{text}</Link>;
    return <Link href={href} target={target} rel="noopener noreferrer" sx={{ color: "var(--b1-link)", overflowWrap: "anywhere" }} onClick={(e) => e.stopPropagation()}>{text}</Link>;
  }
  if (type === "image") {
    // Images always need an allowed host (or an in-app path): loading one reveals the viewer to that host.
    const src = safeHref(block.url ? fillUrlTemplate(block.url, scope) : String(value ?? ""), allowedHosts, false);
    if (!src || !(/^https:\/\//i.test(src) || src.startsWith("/"))) return emptyNode;
    return <Box component="img" src={src} alt={block.label || ""} referrerPolicy="no-referrer" sx={{ maxWidth: "100%", maxHeight: 240, borderRadius: "var(--b1-radius-control)", display: "block" }} />;
  }
  if (empty) {
    if (type === "boolean" && !block.emptyText) return null;
    return emptyNode;
  }

  const str = String(value);
  switch (type) {
    case "badge":
      return <Chip size="small" label={labelForChoice(str, choices)} color={colorFor(str, block.colorMap, block.defaultColor, choices)} variant={block.variant === "outlined" ? "outlined" : "filled"} />;
    case "tagList":
      return (
        <Stack direction="row" spacing={0.5} useFlexGap flexWrap="wrap" component="span">
          {toList(value).map((t) => <Chip key={t} size="small" label={labelForChoice(t, choices)} color={colorFor(t, block.colorMap, block.defaultColor, choices)} variant={block.variant === "filled" ? "filled" : "outlined"} />)}
        </Stack>
      );
    case "date": {
      const d = parseDate(value);
      if (!d) return <span>{str}</span>;
      // Dates stored as midnight UTC ("2024-05-01T00:00:00Z") are calendar dates, not 7 pm the day before.
      const withTime = def?.type === "dateTime" || hasTimeOfDay(str);
      return <span>{withTime ? formatDateTime(value) : formatShortDate(value)}</span>;
    }
    case "relativeDate":
      return <Tooltip title={formatShortDate(value)}><span>{relativeDate(value) || str}</span></Tooltip>;
    case "age": {
      const a = ageFrom(value);
      return <span>{a === null ? str : a}</span>;
    }
    case "currency":
    case "number":
    case "percent":
      return <Box component="span" sx={{ fontVariantNumeric: "tabular-nums" }}>{formatValueText(value, type)}</Box>;
    case "boolean": {
      const b = toBoolean(value);
      if (b === null) return <span>{str}</span>;
      // `??` so an explicit "" label renders blank (e.g. show only "Restricted", nothing for false).
      if (block.trueLabel !== undefined || block.falseLabel !== undefined) return <span>{b ? block.trueLabel ?? Locale.label("common.yes") : block.falseLabel ?? Locale.label("common.no")}</span>;
      return b
        ? <CheckIcon aria-label={Locale.label("common.yes")} sx={{ fontSize: 18, color: "success.main", verticalAlign: "text-bottom" }} />
        : <DashIcon aria-label={Locale.label("common.no")} sx={{ fontSize: 18, color: "text.disabled", verticalAlign: "text-bottom" }} />;
    }
    case "email":
      return (
        <Box component="span" sx={{ overflowWrap: "anywhere" }}>
          <Link href={"mailto:" + encodeURI(str.trim())} sx={{ color: "var(--b1-link)" }} onClick={(e) => e.stopPropagation()}>{str}</Link>
          {block.copyable && <CopyButton text={str} />}
        </Box>
      );
    case "phone":
      return (
        <Box component="span">
          <Link href={"tel:" + str.replace(/[^0-9+]/g, "")} sx={{ color: "var(--b1-link)" }} onClick={(e) => e.stopPropagation()}>{str}</Link>
          {block.copyable && <CopyButton text={str} />}
        </Box>
      );
    case "rating": {
      const n = toNumber(value);
      return <Rating size="small" readOnly value={n ?? 0} max={block.max ?? 5} sx={{ verticalAlign: "middle" }} />;
    }
    case "progress": {
      const n = toNumber(value) ?? 0;
      const max = block.max ?? 100;
      const pct = Math.max(0, Math.min(100, max ? (n / max) * 100 : 0));
      return (
        <Stack direction="row" spacing={1} alignItems="center" sx={{ minWidth: 120 }}>
          <LinearProgress variant="determinate" value={pct} sx={{ flex: 1, height: 6, borderRadius: 3 }} />
          <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>{Math.round(pct)}%</Typography>
        </Stack>
      );
    }
    case "markdown":
      return (
        <Box sx={{ "& p:first-of-type": { mt: 0 }, "& p:last-of-type": { mb: 0 } }}>
          <React.Suspense fallback={<Box component="span" sx={{ whiteSpace: "pre-wrap" }}>{str}</Box>}><MarkdownPreviewLight value={str} /></React.Suspense>
        </Box>
      );
    case "entityLink":
      return <EntityLink entityType={block.entityType ?? (def ? REF_ENTITY[def.type] : undefined)} id={str.trim()} />;
    case "text":
    default: {
      const display = choices ? labelForChoice(str, choices) : formatValueText(value, "text");
      const sx = block.variant === "bold" ? { fontWeight: 600 } : block.variant === "muted" ? { color: "text.secondary" } : block.variant === "monospace" ? { fontFamily: "monospace" } : {};
      return (
        <Box component="span" sx={{ ...sx, overflowWrap: "anywhere" }}>
          {display}
          {block.copyable && <CopyButton text={display} />}
        </Box>
      );
    }
  }
};

/** The widget to use for a bind when the block doesn't say: the bound custom field's default. */
export const defaultDisplayFor = (bind: string | undefined, defs: Map<string, FieldDef> | undefined): DisplayWidgetType => {
  const key = customKeyOf(bind);
  const def = key ? defs?.get(key) : undefined;
  return def ? DEFAULT_DISPLAY_FOR_FIELD_TYPE[def.type] || "text" : "text";
};

/** Read a display block's value, falling back to the bound custom field's defaultValue when unset. */
const readDisplayValue = (block: { bind?: string; expr?: string }, scope: Scope, defs?: Map<string, FieldDef>) => {
  const raw = readValue(block, scope);
  if (!isEmptyValue(raw)) return raw;
  const key = customKeyOf(block.bind);
  const def = key ? defs?.get(key) : undefined;
  return def?.defaultValue !== undefined ? def.defaultValue : raw;
};

/** A display block: value plus optional label. Blank values with no emptyText render nothing. */
export const DisplayWidget: React.FC<{ block: DisplayBlock; scope: Scope; defs?: Map<string, FieldDef>; layout?: BlockLayout; hideLabel?: boolean }> = ({ block, scope, defs, layout, hideLabel }) => {
  const inRecord = React.useContext(InRecordContext);
  const key = customKeyOf(block.bind);
  const def = key ? defs?.get(key) : undefined;
  const value = readDisplayValue(block, scope, defs);
  const content = <DisplayValue type={block.type} value={value} block={block} scope={scope} def={def} />;
  if (isEmptyValue(value) && !block.emptyText && block.type !== "link" && block.type !== "image") return null;
  const label = hideLabel ? undefined : block.label ?? (layout === "rows" ? def?.label : undefined);
  // Record sections read in body1 like native summaries; identity rows and other pages use body2 like PersonIdentity.
  const typography = inRecord && layout !== "rows" ? "body1" : "body2";
  if (!label) return layout === "row" || layout === "inline" ? content : <Box sx={{ typography, minWidth: 0 }}>{content}</Box>;
  return (
    <Typography component="div" variant={typography} color="text.secondary" sx={{ overflowWrap: "anywhere" }}>
      {label}{" "}<Box component="span" sx={{ color: "text.primary" }}>{content}</Box>
    </Typography>
  );
};

// ---------------------------------------------------------------------------------------------------------------
// Layout blocks
// ---------------------------------------------------------------------------------------------------------------

const gridSize = (b: SlotBlock, fallback: Record<string, number>) => {
  const g = (b as { grid?: Record<string, number> }).grid;
  return g && Object.keys(g).length ? g : fallback;
};

type LayoutProps = {
  block: CardBlock | GridBlock | StackBlock | KeyValueGridBlock | StatBlock | AlertBlock | DividerBlock;
  scope: Scope;
  defs?: Map<string, FieldDef>;
  renderBlocks: (blocks: SlotBlock[], layout?: BlockLayout) => React.ReactNode;
};

export const LayoutBlockView: React.FC<LayoutProps> = ({ block, scope, defs, renderBlocks }) => {
  // Inside a RecordLayout slice (person, group, plan, task records) blocks render flat like the native summaries:
  // no card chrome, a RecordHeading title and the record's body1 type scale.
  const inRecord = React.useContext(InRecordContext);
  const headingId = React.useId();
  switch (block.type) {
    case "card": {
      const title = block.title ? fillTemplate(block.title, scope) : "";
      const subtitle = block.subtitle ? fillTemplate(block.subtitle, scope) : "";
      const testId = block.id ? `custom-card-${block.id}` : undefined;
      if (inRecord) {
        return (
          <Box component="section" aria-labelledby={title ? headingId : undefined} data-testid={testId}>
            {title && <RecordHeading id={headingId} label={title} />}
            {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{subtitle}</Typography>}
            {renderBlocks(block.children || [], "stack")}
          </Box>
        );
      }
      const body = (
        <>
          {subtitle && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{subtitle}</Typography>}
          {renderBlocks(block.children || [], "stack")}
        </>
      );
      if (title) return <Box data-testid={testId}><CardWithHeader title={title} icon={block.icon ? <CustomIcon name={block.icon} /> : undefined}>{body}</CardWithHeader></Box>;
      return <Card data-testid={testId} sx={{ p: { xs: 2, md: 3 } }}>{body}</Card>;
    }
    case "grid":
      return (
        <Grid container spacing={block.spacing ?? 2}>
          {(block.children || []).map((child, i) => <Grid key={i} size={gridSize(child, { xs: 12, sm: 6 })}>{renderBlocks([child], "stack")}</Grid>)}
        </Grid>
      );
    case "stack":
      return <Stack direction={block.direction === "row" ? "row" : "column"} spacing={block.spacing ?? (block.direction === "row" ? 1 : 2)} useFlexGap flexWrap={block.direction === "row" ? "wrap" : undefined} alignItems={block.direction === "row" ? "center" : undefined}>{renderBlocks(block.children || [], block.direction === "row" ? "inline" : "stack")}</Stack>;
    case "keyValueGrid": {
      const cols = Math.max(1, Math.min(4, block.columns ?? 2));
      const visible = (block.items || []).filter((item) => !isEmptyValue(readDisplayValue(item, scope, defs)) || item.emptyText);
      if (visible.length === 0) return null;
      return (
        <Grid container spacing={2}>
          {visible.map((item, i) => {
            const key = customKeyOf(item.bind);
            const label = item.label ?? (key ? defs?.get(key)?.label : undefined) ?? "";
            return (
              <Grid key={i} size={{ xs: 12, sm: cols > 1 ? 6 : 12, md: 12 / cols }} sx={{ minWidth: 0 }}>
                <Typography variant="body2" color="text.secondary" component="div" sx={{ fontWeight: 500, mb: 0.25 }}>{label}</Typography>
                <Box sx={{ typography: inRecord ? "body1" : "body2", color: "text.primary", overflowWrap: "anywhere" }}>{renderBlocks([{ ...item, label: undefined } as SlotBlock], "inline")}</Box>
              </Grid>
            );
          })}
        </Grid>
      );
    }
    case "stat": {
      const value = readDisplayValue(block, scope, defs);
      const key = customKeyOf(block.bind);
      const display = block.display || defaultDisplayFor(block.bind, defs);
      const testId = block.id ? `custom-stat-${block.id}` : undefined;
      const tone = block.color && block.color !== "default" ? `${block.color}.main` : "text.secondary";
      const metric = isEmptyValue(value) ? "—" : <DisplayValue type={display} value={value} scope={scope} def={key ? defs?.get(key) : undefined} />;
      const helper = block.helperText ? <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>{fillTemplate(block.helperText, scope)}</Typography> : null;
      if (inRecord) {
        return (
          <Box data-testid={testId} sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={0.75} alignItems="center" sx={{ color: tone }}>
              {block.icon && <CustomIcon name={block.icon} sx={{ fontSize: 18 }} />}
              <Typography variant="body2" sx={{ fontWeight: 500, color: "text.secondary" }}>{block.label}</Typography>
            </Stack>
            <Typography variant="h2" component="div" sx={{ mt: 0.5, fontWeight: 700, color: "text.primary", fontVariantNumeric: "tabular-nums" }}>{metric}</Typography>
            {helper}
          </Box>
        );
      }
      return (
        <Card sx={{ p: 2, height: "100%" }} data-testid={testId}>
          <Stack direction="row" spacing={1} alignItems="center" sx={{ color: tone }}>
            {block.icon && <CustomIcon name={block.icon} sx={{ fontSize: 20 }} />}
            <Typography variant="caption" sx={{ fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.04em" }}>{block.label}</Typography>
          </Stack>
          <Typography variant="h2" component="div" sx={{ mt: 1, fontVariantNumeric: "tabular-nums" }}>{metric}</Typography>
          {helper}
        </Card>
      );
    }
    case "alert":
      return (
        <Alert severity={block.severity || "info"} data-testid={block.id ? `custom-alert-${block.id}` : "custom-alert"}>
          {block.title && <AlertTitle>{fillTemplate(block.title, scope)}</AlertTitle>}
          {fillTemplate(block.text || "", scope)}
        </Alert>
      );
    case "divider":
      return block.label ? <Divider><Typography variant="caption" color="text.secondary">{block.label}</Typography></Divider> : <Divider />;
    default:
      return null;
  }
};

// ---------------------------------------------------------------------------------------------------------------
// inlineEdit
// ---------------------------------------------------------------------------------------------------------------

const NO_DEFS = new Map<string, FieldDef>();

export const InlineEdit: React.FC<{ block: InlineEditBlock; scope: Scope; defs?: Map<string, FieldDef> }> = ({ block, scope, defs }) => {
  const ctx = useBlockContext();
  const inRecord = React.useContext(InRecordContext);
  const { notify } = useCustomizations();
  const key = customKeyOf(block.bind);
  const def = key ? defs?.get(key) : undefined;
  const value = readValue(block, scope);
  const [editing, setEditing] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  // Same input/label/choices a form field would get, so native choice fields (membershipStatus, ...) edit with a Select.
  const resolved = resolveFormField({ bind: block.bind, input: block.input, label: block.label }, defs || NO_DEFS, ctx?.entityType);
  const label = resolved.label || block.bind;
  const input = resolved.input || (def ? DEFAULT_INPUT_FOR_FIELD_TYPE[def.type] : "text");
  const choices = block.choices || def?.choices || resolved.native?.choices;
  const display = block.display || defaultDisplayFor(block.bind, defs);
  const editPermission = def?.permissions?.edit;
  const canSave = !!ctx?.saveValues && !resolved.readOnly && (!editPermission || hasPermission(editPermission));

  const start = () => { setDraft(editableText(block.bind, scope, ctx?.rawCustom)); setError(""); setEditing(true); };
  const save = async () => {
    const message = validateInputValue(draft, { required: def?.required, validation: block.validation || def?.validation, input, label });
    if (message) { setError(message); return; }
    if (!ctx?.saveValues) return;
    setSaving(true);
    try {
      if (key) await ctx.saveValues({ [key]: draft }, {});
      else await ctx.saveValues({}, { [block.bind]: draft });
      setEditing(false);
      notify(Locale.label("common.saved"));
    } catch {
      setError(Locale.label("customizations.saveFailed"));
    }
    setSaving(false);
  };

  const testId = `inline-edit-${(key || block.bind).replace(/[^a-zA-Z0-9_-]/g, "-")}`;
  if (editing) {
    return (
      <Stack spacing={1} data-testid={testId}>
        <CustomFieldInput input={input} value={draft} onChange={setDraft} label={label} choices={choices} error={error} size="small" name={key || block.bind} autoFocus />
        <Stack direction="row" spacing={1}>
          <Button size="small" variant="contained" onClick={save} disabled={saving} data-testid={`${testId}-save`}>{saving ? Locale.label("customizations.saving") : Locale.label("common.save")}</Button>
          <Button size="small" onClick={() => setEditing(false)} disabled={saving} data-testid={`${testId}-cancel`}>{Locale.label("common.cancel")}</Button>
        </Stack>
      </Stack>
    );
  }
  return (
    <Stack direction="row" spacing={0.75} alignItems="center" data-testid={testId} sx={{ typography: inRecord ? "body1" : "body2", minWidth: 0, "&:hover .inline-edit-pencil, & .inline-edit-pencil:focus-visible": { opacity: 1 } }}>
      {label && <Box component="span" sx={{ color: "text.secondary" }}>{label}</Box>}
      <Box component="span" sx={{ minWidth: 0, color: "text.primary" }}>
        {isEmptyValue(value)
          ? <Box component="span" sx={{ color: "text.secondary" }}>{block.emptyText || "—"}</Box>
          : <DisplayValue type={display} value={value} block={{ colorMap: block.colorMap, defaultColor: block.defaultColor }} scope={scope} def={def} />}
      </Box>
      {canSave && (
        <IconButton size="small" className="inline-edit-pencil" aria-label={Locale.label("customizations.editLabel").replace("{label}", label)} onClick={start} sx={{ p: 0.25, color: "text.secondary", opacity: 0.7, "&:hover": { color: "var(--b1-link)", bgcolor: "transparent" } }} data-testid={`${testId}-edit`}>
          <EditIcon sx={{ fontSize: 16 }} />
        </IconButton>
      )}
    </Stack>
  );
};
