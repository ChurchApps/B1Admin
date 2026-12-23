import React from "react";
import { useNavigate } from "react-router-dom";
import { Button, Dialog, DialogContent, DialogTitle, IconButton, Link, ListItemIcon, ListItemText, Menu, MenuItem, Stack, Tooltip } from "@mui/material";
import { Close as CloseIcon, ExpandMore as ExpandMoreIcon } from "@mui/icons-material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { fillTemplate, fillUrlTemplate, isSafeActionUrl, type ActionBlock, type ActionGroupBlock, type Scope } from "@churchapps/customizations";
import { ConfirmDialog } from "../../components/ui";
import { useCustomizations } from "../CustomizationContext";
import { CustomIcon } from "../icons";
import { hasAllPermissions, isVisible } from "../scope";
import { BlockContext, useBlockContext } from "../blocks/BlockContext";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const actionTestId = (a: ActionBlock) => `custom-action-${a.id || slug(a.label || a.action)}`;

/** An in-app path that can't escape the app: starts with one "/", no backslashes, ".." segments or control characters. */
export const isSafeAppPath = (to: string): boolean => {
  if (!to.startsWith("/") || to.startsWith("//") || to.startsWith("/\\")) return false;
  if (to.includes("\\") || to.includes("..")) return false;
  // eslint-disable-next-line no-control-regex
  return !/[\u0000-\u001f\u007f\s]/.test(to);
};

const personLabel = (scope: Scope) => {
  const p = scope.person as { name?: { display?: string } } | undefined;
  return p?.name?.display || "";
};

interface RunnerProps {
  action: ActionBlock;
  scope: Scope;
  children: (run: () => void, busy: boolean) => React.ReactNode;
}

/** Runs one action (after its optional confirm) and owns the dialogs it opens. */
export const ActionRunner: React.FC<RunnerProps> = ({ action, scope, children }) => {
  const ctx = useBlockContext();
  const navigate = useNavigate();
  const { allowedHosts, notify } = useCustomizations();
  const [confirming, setConfirming] = React.useState(false);
  const [modalOpen, setModalOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  const execute = async () => {
    try {
      switch (action.action) {
        case "openUrl": {
          const url = fillUrlTemplate(action.url || "", scope).trim();
          const check = isSafeActionUrl(url, allowedHosts);
          if (!check.safe) { notify(check.reason || Locale.label("customizations.linkNotAllowed"), "error"); return; }
          if (url.startsWith("/") && !url.startsWith("//") && action.target !== "_blank") { navigate(url); return; }
          if (action.target === "_self") window.location.assign(url);
          else window.open(url, "_blank", "noopener,noreferrer");
          return;
        }
        case "navigate": {
          // fillUrlTemplate URL-encodes each {expr}, so a value can't add "/../" segments or a query of its own.
          const to = fillUrlTemplate(action.to || "", scope).trim();
          if (!isSafeAppPath(to)) { notify(Locale.label("customizations.inAppOnly"), "error"); return; }
          navigate(to);
          return;
        }
        case "copyToClipboard": {
          const text = fillTemplate(action.text || "", scope);
          await navigator.clipboard.writeText(text);
          notify(Locale.label("customizations.copied"));
          return;
        }
        case "openModal":
          setModalOpen(true);
          return;
        case "startWorkflow": {
          if (ctx?.entityType !== "person" || !ctx.entityId || !action.workflowId) { notify(Locale.label("customizations.workflowNeedsPerson"), "error"); return; }
          setBusy(true);
          await ApiHelper.post("/tasks/addToWorkflow", { workflowId: action.workflowId, associatedWith: { type: "person", id: ctx.entityId, label: personLabel(scope) } }, "DoingApi");
          notify(Locale.label("customizations.addedToWorkflow"));
          return;
        }
        case "triggerWebhook": {
          if (!ctx?.entityType || !ctx.entityId || !action.webhookKey) { notify(Locale.label("customizations.needsRecord"), "error"); return; }
          setBusy(true);
          await ApiHelper.post("/customizations/trigger-webhook", { webhookKey: action.webhookKey, entityType: ctx.entityType, entityId: ctx.entityId, actionLabel: action.label }, "MembershipApi");
          notify(Locale.label("customizations.sent").replace("{label}", action.label));
          return;
        }
        default:
          return;
      }
    } catch (e) {
      notify(e instanceof Error && e.message ? e.message : Locale.label("customizations.somethingWrong"), "error");
    } finally {
      setBusy(false);
    }
  };

  const run = () => {
    if (busy) return;
    if (action.confirm) setConfirming(true);
    else execute();
  };

  const modal = action.modal;
  return (
    <>
      {children(run, busy)}
      {action.confirm && (
        <ConfirmDialog
          open={confirming}
          title={fillTemplate(action.confirm.title || "", scope)}
          message={fillTemplate(action.confirm.message || "", scope)}
          confirmLabel={action.confirm.confirmLabel}
          onCancel={() => setConfirming(false)}
          onConfirm={() => { setConfirming(false); execute(); }}
          data-testid={`${actionTestId(action)}-confirm`}
        />
      )}
      {modal && ctx && modalOpen && (
        <Dialog open onClose={() => setModalOpen(false)} fullWidth maxWidth={modal.maxWidth || "sm"} data-testid={`${actionTestId(action)}-modal`}>
          <DialogTitle sx={{ pr: 6 }}>
            {fillTemplate(modal.title || "", scope)}
            <IconButton aria-label={Locale.label("common.close")} onClick={() => setModalOpen(false)} sx={{ position: "absolute", right: 8, top: 8 }}><CloseIcon /></IconButton>
          </DialogTitle>
          <DialogContent>
            <BlockContext.Provider value={{ ...ctx, onFormSaved: () => setModalOpen(false) }}>
              <Stack spacing={2} sx={{ pt: 1 }}>{ctx.renderBlocks(modal.blocks || [], "stack")}</Stack>
            </BlockContext.Provider>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

/** One action button (or link / icon button). Hidden when showIf is false or permissions are missing. */
export const ActionButton: React.FC<{ action: ActionBlock; scope: Scope; size?: "small" | "medium" }> = ({ action, scope, size = "small" }) => {
  if (!hasAllPermissions(action.permissions) || !isVisible(action.showIf, scope)) return null;
  const icon = action.icon ? <CustomIcon name={action.icon} fontSize="small" /> : undefined;
  const color = action.color || "primary";
  const testId = actionTestId(action);
  return (
    <ActionRunner action={action} scope={scope}>
      {(run, busy) => {
        const onClick = (e: React.MouseEvent) => { e.stopPropagation(); run(); };
        if (action.variant === "icon") {
          return (
            <Tooltip title={action.label}>
              <span><IconButton size={size} color={color === "inherit" ? "default" : color} aria-label={action.label} onClick={onClick} disabled={busy} data-testid={testId}>{icon || action.label.slice(0, 1)}</IconButton></span>
            </Tooltip>
          );
        }
        if (action.variant === "link") {
          return <Link component="button" type="button" variant="body2" onClick={onClick} disabled={busy} data-testid={testId} sx={{ fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 0.5, color: "var(--b1-link)" }}>{icon}{action.label}</Link>;
        }
        return <Button size={size} variant={action.variant || "outlined"} color={color} startIcon={icon} onClick={onClick} disabled={busy} data-testid={testId}>{action.label}</Button>;
      }}
    </ActionRunner>
  );
};

const MenuAction: React.FC<{ action: ActionBlock; scope: Scope; onDone: () => void }> = ({ action, scope, onDone }) => (
  <ActionRunner action={action} scope={scope}>
    {(run, busy) => (
      <MenuItem disabled={busy} onClick={() => { onDone(); run(); }} data-testid={actionTestId(action)}>
        {action.icon && <ListItemIcon><CustomIcon name={action.icon} fontSize="small" /></ListItemIcon>}
        <ListItemText>{action.label}</ListItemText>
      </MenuItem>
    )}
  </ActionRunner>
);

export const ActionGroup: React.FC<{ block: ActionGroupBlock; scope: Scope }> = ({ block, scope }) => {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const actions = (block.actions || []).filter((a) => hasAllPermissions(a.permissions) && isVisible(a.showIf, scope));
  if (actions.length === 0) return null;
  if (block.variant !== "menu") {
    return <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap">{actions.map((a, i) => <ActionButton key={a.id || i} action={a} scope={scope} />)}</Stack>;
  }
  const testId = `custom-action-group-${block.id || slug(block.label || "actions")}`;
  return (
    <>
      <Button size="small" variant="outlined" startIcon={block.icon ? <CustomIcon name={block.icon} fontSize="small" /> : undefined} endIcon={<ExpandMoreIcon />} onClick={(e) => { e.stopPropagation(); setAnchor(e.currentTarget); }} data-testid={testId}>
        {block.label || Locale.label("common.actions")}
      </Button>
      {/* Menu items stay mounted while their dialogs are open, so keepMounted. */}
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} keepMounted onClick={(e) => e.stopPropagation()}>
        {actions.map((a, i) => <MenuAction key={a.id || i} action={a} scope={scope} onDone={() => setAnchor(null)} />)}
      </Menu>
    </>
  );
};
