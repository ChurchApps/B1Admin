import { Dialog, DialogTitle, DialogContent, List, ListItem, ListItemButton, ListItemText, Typography, Box } from "@mui/material";
import { Icon } from "@mui/material";
import { Close as CloseIcon, Restore as RestoreIcon } from "@mui/icons-material";
import { Locale, DateHelper } from "@churchapps/apphelper";
import { AppIconButton } from "../../components/ui/AppIconButton";

// Snapshot descriptions are saved in English with the page history, so they are translated when shown.
const descriptionLabel = (description: string) => {
  switch (description) {
    case "Initial state": return Locale.label("site.historyPanel.initialState");
    case "Before adding section": return Locale.label("site.historyPanel.beforeAddingSection");
    case "After adding section": return Locale.label("site.historyPanel.afterAddingSection");
    case "After adding element": return Locale.label("site.historyPanel.afterAddingElement");
    case "Before adjusting spacing": return Locale.label("site.historyPanel.beforeAdjustingSpacing");
    case "After adjusting spacing": return Locale.label("site.historyPanel.afterAdjustingSpacing");
    case "Before AI rewrite": return Locale.label("site.historyPanel.beforeAIRewrite");
    case "After AI rewrite": return Locale.label("site.historyPanel.afterAIRewrite");
    case "Before deleting element": return Locale.label("site.historyPanel.beforeDeletingElement");
    case "After deleting element": return Locale.label("site.historyPanel.afterDeletingElement");
    case "Before deleting section": return Locale.label("site.historyPanel.beforeDeletingSection");
    case "After deleting section": return Locale.label("site.historyPanel.afterDeletingSection");
    case "Before discarding unpublished changes": return Locale.label("site.historyPanel.beforeDiscardingUnpublishedChanges");
    case "After discarding unpublished changes": return Locale.label("site.historyPanel.afterDiscardingUnpublishedChanges");
    case "Before duplicating element": return Locale.label("site.historyPanel.beforeDuplicatingElement");
    case "After duplicating element": return Locale.label("site.historyPanel.afterDuplicatingElement");
    case "Before duplicating section": return Locale.label("site.historyPanel.beforeDuplicatingSection");
    case "After duplicating section": return Locale.label("site.historyPanel.afterDuplicatingSection");
    case "After editing element": return Locale.label("site.historyPanel.afterEditingElement");
    case "After editing section": return Locale.label("site.historyPanel.afterEditingSection");
    case "Before moving element": return Locale.label("site.historyPanel.beforeMovingElement");
    case "After moving element": return Locale.label("site.historyPanel.afterMovingElement");
    case "Before moving section": return Locale.label("site.historyPanel.beforeMovingSection");
    case "After moving section": return Locale.label("site.historyPanel.afterMovingSection");
    case "Before switching layout": return Locale.label("site.historyPanel.beforeSwitchingLayout");
    case "After switching layout": return Locale.label("site.historyPanel.afterSwitchingLayout");
    default: return description;
  }
};

interface HistoryEntry {
  description: string;
  timestamp: number;
}

interface HistoryPanelProps {
  open: boolean;
  onClose: () => void;
  history: HistoryEntry[];
  currentIndex: number;
  onRestore: (index: number) => void;
}

export function HistoryPanel({ open, onClose, history, currentIndex, onRestore }: HistoryPanelProps) {
  const formatTime = (timestamp: number) => {
    const date = new Date(timestamp);
    return date.toLocaleTimeString(DateHelper.locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  const handleRestore = (index: number) => {
    onRestore(index);
    onClose();
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span>{Locale.label("site.historyPanel.title")}</span>
        <AppIconButton label={Locale.label("common.close")} icon={<CloseIcon />} onClick={onClose} />
      </DialogTitle>
      <DialogContent dividers>
        {history.length === 0 ? (
          <Typography color="text.secondary" sx={{ textAlign: "center", py: 4 }}>
            {Locale.label("site.historyPanel.noHistory")}
          </Typography>
        ) : (
          <List dense>
            {history.map((entry, index) => {
              const isCurrentState = index === currentIndex;
              const isFutureState = index > currentIndex;

              return (
                <ListItem
                  key={index}
                  disablePadding
                  secondaryAction={
                    !isCurrentState && (
                      <AppIconButton
                        label={Locale.label("site.historyPanel.restoreToPoint")}
                        icon={<RestoreIcon />}
                        edge="end"
                        onClick={() => handleRestore(index)}
                      />
                    )
                  }
                >
                  <ListItemButton
                    onClick={() => !isCurrentState && handleRestore(index)}
                    disabled={isCurrentState}
                    sx={{
                      bgcolor: isCurrentState ? "action.selected" : "transparent",
                      opacity: isFutureState ? 0.5 : 1,
                      borderLeft: isCurrentState ? "3px solid" : "3px solid transparent",
                      borderLeftColor: isCurrentState ? "primary.main" : "transparent"
                    }}
                  >
                    <ListItemText
                      primary={
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                          <Icon fontSize="small" sx={{ color: isCurrentState ? "primary.main" : "text.secondary" }}>
                            {isCurrentState ? "radio_button_checked" : isFutureState ? "radio_button_unchecked" : "history"}
                          </Icon>
                          <span>{descriptionLabel(entry.description)}</span>
                          {isCurrentState && (
                            <Typography variant="caption" color="primary" sx={{ ml: 1 }}>
                              {Locale.label("site.historyPanel.current")}
                            </Typography>
                          )}
                        </Box>
                      }
                      secondary={formatTime(entry.timestamp)}
                    />
                  </ListItemButton>
                </ListItem>
              );
            })}
          </List>
        )}
      </DialogContent>
    </Dialog>
  );
}
