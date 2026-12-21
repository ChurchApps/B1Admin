import { useEffect, useState } from "react";
import { Badge, Box, Button, Chip, Divider, Icon, Menu, MenuItem, ListItemIcon, ListItemText, ToggleButton, ToggleButtonGroup, Tooltip } from "@mui/material";
import { Undo as UndoIcon, Redo as RedoIcon, MoreVert as MoreVertIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import type { PageInterface, BlockInterface } from "../../helpers/Interfaces";
import { AppIconButton } from "../../components/ui/AppIconButton";
import type { SaveStatus } from "./saveStatusTracker";

interface EditorToolbarProps {
  onDone: () => void;
  container: PageInterface | BlockInterface | null;
  isPageMode: boolean;
  showHelp: boolean;
  onToggleHelp: () => void;
  showAdd: boolean;
  onToggleAdd: () => void;
  deviceType: string;
  onDeviceTypeChange: (deviceType: string) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onShowHistory?: () => void;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  hasUnpublishedChanges?: boolean;
  onPublish?: () => void;
  onDiscardChanges?: () => void;
  onUnpublish?: () => void;
  onShowAccessibility?: () => void;
  accessibilityIssueCount?: number;
  onEditFooter?: () => void;
}

function formatRelative(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 5) return Locale.label("site.editorToolbar.justNow");
  if (diffSec < 60) return `${diffSec}s ${Locale.label("site.editorToolbar.ago")}`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ${Locale.label("site.editorToolbar.ago")}`;
  const diffH = Math.round(diffMin / 60);
  return `${diffH}h ${Locale.label("site.editorToolbar.ago")}`;
}

export function EditorToolbar(props: EditorToolbarProps) {
  const {
    onDone,
    container,
    isPageMode,
    showAdd,
    onToggleAdd,
    deviceType,
    onDeviceTypeChange,
    canUndo,
    canRedo,
    onUndo,
    onRedo,
    onShowHistory,
    onToggleHelp,
    saveStatus,
    lastSavedAt,
    hasUnpublishedChanges,
    onPublish,
    onDiscardChanges,
    onUnpublish,
    onShowAccessibility,
    accessibilityIssueCount,
    onEditFooter
  } = props;

  const publishedAt = isPageMode ? (container as PageInterface)?.publishedAt : null;
  const publishTooltip = publishedAt
    ? `${Locale.label("site.editorToolbar.publishedLabel")} ${formatRelative(new Date(publishedAt).getTime())}`
    : Locale.label("site.editorToolbar.publishOffTip");

  const [menuAnchor, setMenuAnchor] = useState<null | HTMLElement>(null);
  const [, setTick] = useState(0);

  // Refresh the "saved Xs ago" label every 15s without re-rendering the whole tree
  useEffect(() => {
    if (!lastSavedAt) return;
    const t = setInterval(() => setTick((n) => n + 1), 15000);
    return () => clearInterval(t);
  }, [lastSavedAt]);

  const containerName = isPageMode
    ? (container as PageInterface)?.title
    : (container as BlockInterface)?.name;

  const status: SaveStatus = saveStatus || "saved";
  const savedLabel = status === "saving"
    ? Locale.label("site.editorToolbar.saving")
    : status === "error"
      ? Locale.label("site.editorToolbar.saveError")
      : lastSavedAt
        ? `${Locale.label("site.editorToolbar.savedAllChanges")} · ${formatRelative(lastSavedAt)}`
        : Locale.label("site.editorToolbar.savedAllChanges");
  const savedIcon = status === "saving" ? "sync" : status === "error" ? "cloud_off" : "cloud_done";
  const savedColor = status === "saving" ? "text.secondary" : status === "error" ? "warning.main" : "success.main";

  const needsPublish = !publishedAt || hasUnpublishedChanges;
  const pillStatus = publishedAt ? (hasUnpublishedChanges ? "unpublished-changes" : "published") : "live-on-save";
  const pillLabel = pillStatus === "published"
    ? Locale.label("site.editorToolbar.statusPublished")
    : pillStatus === "unpublished-changes"
      ? Locale.label("site.editorToolbar.statusUnpublishedChanges")
      : Locale.label("site.editorToolbar.statusLiveOnSave");
  const pillTooltip = pillStatus === "published"
    ? Locale.label("site.editorToolbar.statusPublishedTip")
    : pillStatus === "unpublished-changes"
      ? Locale.label("site.editorToolbar.statusUnpublishedChangesTip")
      : Locale.label("site.editorToolbar.statusLiveOnSaveTip");
  const pillSx = pillStatus === "published"
    ? { backgroundColor: "var(--b1-success-bg)", color: "success.main" }
    : pillStatus === "unpublished-changes"
      ? { backgroundColor: "var(--b1-warning-bg)", color: "warning.main" }
      : { backgroundColor: "var(--b1-neutral-bg)", color: "text.secondary" };

  return (
    <Box
      sx={{
        backgroundColor: "background.paper",
        width: "100%",
        zIndex: 1200,
        borderBottom: 1,
        borderColor: "divider",
        display: "flex",
        alignItems: "center",
        gap: 2,
        px: 2,
        py: 1,
        minHeight: 56,
        flexShrink: 0,
        "@media (max-width: 900px)": {
          flexWrap: "wrap",
          gap: 0.5,
          px: 1,
          py: 0.5,
          maxHeight: "45dvh",
          overflowY: "auto",
          "& .editorTitle": { flex: "1 1 100%", gap: 1 },
          "& .editorHistory": { justifyContent: "flex-start", flex: "1 1 auto" },
          "& .editorActions": { flex: "1 1 auto", flexWrap: "wrap", gap: 0.5 },
          "& [data-testid=device-type-toggle]": { display: "none" },
          "& [data-testid=save-status]": { display: "flex", whiteSpace: "normal" },
          "& button": { minHeight: 40 },
          "& .MuiIconButton-root": { minWidth: 40 },
          "& .MuiButton-startIcon": { display: "none" }
        }
      }}
    >
      <Box className="editorTitle" sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0, flex: "0 0 auto" }}>
        <Button
          variant="text"
          color="inherit"
          onClick={onDone}
          startIcon={<Icon>arrow_back</Icon>}
          data-testid="content-editor-done-button"
          sx={{ color: "text.primary" }}
        >
          {Locale.label("site.editorToolbar.exit")}
        </Button>
        <Divider orientation="vertical" flexItem sx={{ my: 1 }} />
        <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
          <Box
            component="span"
            sx={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: "0.06em",
              textTransform: "uppercase",
              color: "text.secondary",
              lineHeight: 1
            }}
          >
            {isPageMode
              ? Locale.label("site.editorToolbar.page")
              : Locale.label("site.editorToolbar.block")}
          </Box>
          <Box
            component="span"
            sx={{
              fontSize: 16,
              fontWeight: 600,
              color: "text.primary",
              lineHeight: 1.3,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
              maxWidth: 320
            }}
          >
            {containerName || ""}
          </Box>
        </Box>
        {isPageMode && container && (
          <Tooltip title={pillTooltip} placement="bottom">
            <Chip
              size="small"
              label={pillLabel}
              data-testid="publish-status-pill"
              data-status={pillStatus}
              sx={{ fontWeight: 600, fontSize: 12, ...pillSx }}
            />
          </Tooltip>
        )}
      </Box>

      <Box className="editorHistory"
        sx={{
          flex: "1 1 auto",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 1.5,
          minWidth: 0
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center" }}>
          <AppIconButton label={Locale.label("site.editorToolbar.undoTip")} icon={<UndoIcon />} onClick={onUndo} disabled={!canUndo} />
          <AppIconButton label={Locale.label("site.editorToolbar.redoTip")} icon={<RedoIcon />} onClick={onRedo} disabled={!canRedo} />
        </Box>

        <Box
          role="status"
          data-testid="save-status"
          data-status={status}
          sx={{
            display: { xs: "none", md: "flex" },
            alignItems: "center",
            gap: 0.5,
            color: savedColor,
            fontSize: 14,
            fontWeight: 500,
            whiteSpace: "nowrap",
            "@keyframes saveSpin": { from: { transform: "rotate(0deg)" }, to: { transform: "rotate(360deg)" } }
          }}
        >
          <Icon fontSize="inherit" sx={{ fontSize: "0.95rem", animation: status === "saving" ? "saveSpin 1s linear infinite" : "none" }}>
            {savedIcon}
          </Icon>
          <span>{savedLabel}</span>
        </Box>
      </Box>

      <Box className="editorActions" sx={{ display: "flex", alignItems: "center", gap: 1, flex: "0 0 auto" }}>
        {isPageMode && onPublish && (
          <Tooltip title={publishTooltip} placement="bottom">
            <Button
              variant={needsPublish ? "contained" : "outlined"}
              color={needsPublish ? "success" : "inherit"}
              onClick={onPublish}
              startIcon={<Icon>{needsPublish ? "publish" : "check"}</Icon>}
              sx={needsPublish ? undefined : { color: "text.secondary" }}
              data-testid="publish-button"
            >
              {needsPublish ? Locale.label("site.editorToolbar.publish") : Locale.label("site.editorToolbar.publishedLabel")}
            </Button>
          </Tooltip>
        )}

        <ToggleButtonGroup
          size="small"
          value={deviceType}
          exclusive
          onChange={(_e, newDeviceType) => {
            if (newDeviceType !== null) onDeviceTypeChange(newDeviceType);
          }}
          data-testid="device-type-toggle"
          sx={{
            "& .MuiToggleButton-root": {
              border: 1,
              borderColor: "divider",
              color: "text.secondary",
              px: 1,
              "&.Mui-selected": {
                backgroundColor: "var(--b1-selected)",
                color: "var(--b1-on-selected)",
                "&:hover": { backgroundColor: "var(--b1-selected)" }
              }
            }
          }}
        >
          <ToggleButton aria-label={Locale.label("site.editorToolbar.switchToDesktop")} value="desktop" data-testid="device-type-desktop">
            <Tooltip title={Locale.label("site.editorToolbar.switchToDesktop")} placement="bottom">
              <Icon fontSize="small">computer</Icon>
            </Tooltip>
          </ToggleButton>
          <ToggleButton aria-label={Locale.label("site.editorToolbar.switchToMobile")} value="mobile" data-testid="device-type-mobile">
            <Tooltip title={Locale.label("site.editorToolbar.switchToMobile")} placement="bottom">
              <Icon fontSize="small">smartphone</Icon>
            </Tooltip>
          </ToggleButton>
        </ToggleButtonGroup>

        <Button
          variant="contained"
          color="primary"
          aria-expanded={showAdd}
          onClick={onToggleAdd}
          startIcon={<Icon>add</Icon>}
          sx={showAdd ? { backgroundColor: "primary.dark" } : undefined}
          data-testid="content-editor-add-button"
        >
          {Locale.label("site.editorToolbar.addContent")}
        </Button>

        {onShowAccessibility && (
          <Tooltip
            title={accessibilityIssueCount
              ? Locale.label("site.a11y.buttonTipIssues").replace("{count}", String(accessibilityIssueCount))
              : Locale.label("site.a11y.buttonTip")}
            placement="bottom"
          >
            <Badge badgeContent={accessibilityIssueCount || 0} color="warning" overlap="circular" data-testid="a11y-badge">
              <AppIconButton
                label={Locale.label("site.a11y.buttonTip")}
                icon={<Icon>accessibility_new</Icon>}
                onClick={onShowAccessibility}
                data-testid="content-editor-a11y-button"
              />
            </Badge>
          </Tooltip>
        )}

        <AppIconButton
          label={Locale.label("common.more", "More")}
          icon={<MoreVertIcon />}
          onClick={(e) => setMenuAnchor(e.currentTarget)}
          data-testid="content-editor-overflow-button"
        />
        <Menu
          anchorEl={menuAnchor}
          open={Boolean(menuAnchor)}
          onClose={() => setMenuAnchor(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
          transformOrigin={{ vertical: "top", horizontal: "right" }}
        >
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onShowHistory?.();
            }}
          >
            <ListItemIcon>
              <Icon fontSize="small">history</Icon>
            </ListItemIcon>
            <ListItemText>
              {Locale.label("site.editorToolbar.viewHistory")}
            </ListItemText>
          </MenuItem>
          {isPageMode && publishedAt && hasUnpublishedChanges && onDiscardChanges && (
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                onDiscardChanges();
              }}
              data-testid="discard-changes-menu-item"
            >
              <ListItemIcon>
                <Icon fontSize="small">restore_page</Icon>
              </ListItemIcon>
              <ListItemText>{Locale.label("site.editorToolbar.discardChanges")}</ListItemText>
            </MenuItem>
          )}
          {isPageMode && publishedAt && onUnpublish && (
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                onUnpublish();
              }}
              data-testid="disable-publish-menu-item"
            >
              <ListItemIcon>
                <Icon fontSize="small">public_off</Icon>
              </ListItemIcon>
              <ListItemText>{Locale.label("site.editorToolbar.disablePublish")}</ListItemText>
            </MenuItem>
          )}
          {isPageMode && onEditFooter && (
            <MenuItem
              onClick={() => {
                setMenuAnchor(null);
                onEditFooter();
              }}
              data-testid="edit-site-footer-menu-item"
            >
              <ListItemIcon>
                <Icon fontSize="small">smart_button</Icon>
              </ListItemIcon>
              <ListItemText>{Locale.label("site.editorToolbar.editSiteFooter")}</ListItemText>
            </MenuItem>
          )}
          <MenuItem
            onClick={() => {
              setMenuAnchor(null);
              onToggleHelp();
            }}
          >
            <ListItemIcon>
              <Icon fontSize="small">help_outline</Icon>
            </ListItemIcon>
            <ListItemText>{Locale.label("common.help")}</ListItemText>
          </MenuItem>
        </Menu>
      </Box>
    </Box>
  );
}
