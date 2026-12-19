import React from "react";
import { Box, Button, Checkbox } from "@mui/material";
import { Add as AddIcon, Checklist as ChecklistIcon, Close as CloseIcon, Delete as DeleteIcon, DragIndicator as DragIndicatorIcon, Edit as EditIcon, Schedule as ScheduleIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import { type PlanItemInterface } from "../../../helpers";
import { formatTime, formatClockTime, getSectionDuration } from "../PlanUtils";

interface Props {
  planItem: PlanItemInterface;
  startTime?: number;
  duration?: number;
  serviceStartTime?: Date;
  readOnly?: boolean;
  excluded?: boolean;
  positionLabel?: { text: string; assigned: boolean };
  onAddClick: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onEditClick: () => void;
  onDeleteClick?: () => void;
  children?: React.ReactNode;
  /** Wraps just the header row (not the children), e.g. to make it a drop target. */
  wrapRow?: (row: React.ReactNode) => React.ReactNode;
  /** Bulk-select mode for the section's direct children. Omit `onSelectModeChange` to hide the control. */
  selectMode?: boolean;
  onSelectModeChange?: (on: boolean) => void;
  selectedCount?: number;
  selectableCount?: number;
  onSelectAll?: (checked: boolean) => void;
  onDeleteSelected?: () => void;
}

/** Section header row with drag handle, label, action buttons, and duration. */
export const PlanItemHeader: React.FC<Props> = ({
  planItem,
  startTime = 0,
  duration,
  serviceStartTime,
  readOnly,
  excluded,
  positionLabel,
  onAddClick,
  onEditClick,
  onDeleteClick,
  children,
  wrapRow,
  selectMode,
  onSelectModeChange,
  selectedCount = 0,
  selectableCount = 0,
  onSelectAll,
  onDeleteSelected
}) => {
  const sectionDuration = duration ?? getSectionDuration(planItem);
  const canSelect = !readOnly && !!onSelectModeChange && selectableCount > 0;
  const selecting = canSelect && !!selectMode;
  const allSelected = selectableCount > 0 && selectedCount >= selectableCount;
  const railLabel = excluded ? "—" : (serviceStartTime ? formatClockTime(serviceStartTime, startTime) : formatTime(startTime));

  const headerRow = (
    <Box className="planItemHeader" sx={{ display: "flex", alignItems: "center", opacity: excluded ? 0.5 : 1 }}>
      <div className="timeRailCell">
        <span className="timeRailLabel" style={excluded ? { color: "var(--text-muted)" } : undefined}>{railLabel}</span>
        <span className="timeRailDot" />
        <span className="timeRailLine" />
      </div>
      {!readOnly && (
        <Box component="span" className="dragHandle" sx={{ display: "inline-flex", alignItems: "center", color: "text.secondary" }}>
          <DragIndicatorIcon />
        </Box>
      )}
      {selecting && (
        <Checkbox
          size="small"
          checked={allSelected}
          indeterminate={!allSelected && selectedCount > 0}
          onChange={(e) => onSelectAll?.(e.target.checked)}
          data-testid="section-select-all"
          slotProps={{ input: { "aria-label": Locale.label("plans.planItem.selectAllInSection") || "Select all in section" } }}
          sx={{ p: 0.5, mr: 0.5 }}
        />
      )}
      <Box component="span" sx={{ flex: 1, minWidth: 0, overflowWrap: "break-word" }}>{planItem.label}</Box>
      {positionLabel?.text && (
        <Box
          component="span"
          className="planItemPosition"
          sx={{ flexShrink: 0, ml: 1.5, fontSize: "0.85rem", textAlign: "right", color: positionLabel.assigned ? "text.secondary" : "text.disabled", fontStyle: positionLabel.assigned ? "normal" : "italic" }}
        >
          {positionLabel.text}
        </Box>
      )}
      <Box component="span" sx={{ display: "flex", alignItems: "center", gap: { xs: 0.25, sm: 0.75 }, flexShrink: 0, ml: { xs: 0.5, sm: 1.5 } }}>
        {selecting && (
          <>
            <Button
              size="small"
              variant="contained"
              color="error"
              startIcon={<DeleteIcon />}
              disabled={selectedCount === 0}
              onClick={onDeleteSelected}
              data-testid="delete-selected-button"
              sx={{ textTransform: "none", whiteSpace: "nowrap" }}>
              {(Locale.label("plans.planItem.deleteSelected") || "Delete Selected") + (selectedCount > 0 ? ` (${selectedCount})` : "")}
            </Button>
            <Box
              component="button"
              type="button"
              className="actionButton alwaysVisible"
              onClick={() => onSelectModeChange?.(false)}
              data-testid="select-mode-done"
              aria-label={Locale.label("plans.planItem.doneSelecting") || "Done selecting"}
              title={Locale.label("plans.planItem.doneSelecting") || "Done selecting"}
              sx={{ border: 0, cursor: "pointer", color: "primary.main", background: "transparent" }}>
              <CloseIcon />
            </Box>
          </>
        )}
        {!readOnly && !selecting && (
          <>
            {canSelect && (
              <Box
                component="button"
                type="button"
                className="actionButton alwaysVisible"
                onClick={() => onSelectModeChange?.(true)}
                data-testid="select-items-button"
                aria-label={Locale.label("plans.planItem.selectItems") || "Select items"}
                title={Locale.label("plans.planItem.selectItems") || "Select items"}
                sx={{ border: 0, cursor: "pointer", color: "primary.main", background: "transparent" }}>
                <ChecklistIcon />
              </Box>
            )}
            <Box
              component="button"
              type="button"
              className="actionButton alwaysVisible"
              onClick={onAddClick}
              aria-label={Locale.label("plans.planItem.addItem") || "Add item to section"}
              sx={{ border: 0, cursor: "pointer", color: "primary.main", background: "transparent" }}>
              <AddIcon />
            </Box>
            <Box
              component="button"
              type="button"
              className="actionButton alwaysVisible"
              onClick={onEditClick}
              aria-label={Locale.label("plans.planItem.editSection") || "Edit section"}
              sx={{ border: 0, cursor: "pointer", color: "primary.main", background: "transparent" }}>
              <EditIcon />
            </Box>
            {onDeleteClick && (
              <Box
                component="button"
                type="button"
                className="actionButton alwaysVisible"
                onClick={onDeleteClick}
                aria-label={Locale.label("plans.planItem.deleteSection") || "Delete Section"}
                title={Locale.label("plans.planItem.deleteSection") || "Delete Section"}
                sx={{ border: 0, cursor: "pointer", color: "error.main", background: "transparent" }}>
                <DeleteIcon />
              </Box>
            )}
          </>
        )}
        <ScheduleIcon sx={{ fontSize: 18, color: "text.secondary", visibility: sectionDuration > 0 ? "visible" : "hidden", display: { xs: "none", sm: "inline-block" } }} />
        <Box component="span" sx={{ color: "text.secondary", fontSize: "0.85rem", minWidth: 44, textAlign: "right" }}>
          {sectionDuration > 0 ? formatTime(sectionDuration) : ""}
        </Box>
      </Box>
    </Box>
  );

  return (
    <>
      {wrapRow ? wrapRow(headerRow) : headerRow}
      {children}
    </>
  );
};
