import { OrderActions, QuickEdit } from "./planItem/QuickEdit";
import type { serviceSchedule } from "../plans/serviceSchedule";
import React from "react";
import { Alert, Menu, MenuItem, Snackbar } from "@mui/material";
import { FormatListBulleted as FormatListBulletedIcon, MenuBook as MenuBookIcon, MusicNote as MusicNoteIcon } from "@mui/icons-material";
import { type PlanItemInterface, type PlanItemTimeInterface } from "../../helpers";
import { DraggableWrapper } from "../../components/DraggableWrapper";
import { RowDropZone, type PlanItemDragItem } from "./RowDropZone";
import { type TimeInterface } from "@churchapps/helpers";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { SongDialog } from "./SongDialog";
import { LessonDialog } from "./LessonDialog";
import { getNextChildSort, estimateSeconds, duplicatePlanItem, findExpandedRuns, getExpandedSectionPath, buildSectionLabels, type ProviderMediaInfo, type SectionLabel } from "./planItemUtils";
import { ActionDialog } from "./ActionDialog";
import { ActionSelector } from "./ActionSelector";
import { type ProviderItemSelection } from "./ActionSelectorHelpers";
import { PlanItemHeader, PlanItemRow } from "./planItem/index";
import { usePlanItemExpand } from "./planItem/usePlanItemExpand";
import { useConfirmDelete } from "../../hooks";
import { useQuery } from "@tanstack/react-query";
import { type Instructions } from "@churchapps/content-providers";
import { fetchServingProviderInstructions } from "../servingProviders";

interface Props {
  planItem: PlanItemInterface;
  showItemDrop?: boolean;
  onDragChange?: (isDragging: boolean) => void;
  setEditPlanItem: ((pi: PlanItemInterface) => void) | null;
  onChange?: () => void;
  readOnly?: boolean;
  startTime?: number;
  associatedContentPath?: string;
  associatedProviderId?: string;
  ministryId?: string;
  schedule?: ReturnType<typeof serviceSchedule>;
  serviceTime?: TimeInterface | null;
  exclusions?: PlanItemTimeInterface[];
  selectedServiceTimeId?: string;
  excluded?: boolean;
  mediaLookup?: Record<string, ProviderMediaInfo>;
  /** Set on the first item of a run of actions expanded from one section, enabling the collapse control. */
  collapseItems?: PlanItemInterface[];
  positionLabels?: Record<string, { text: string; assigned: boolean }>;
  sectionLabels?: Record<string, SectionLabel>;
  /** Tells the parent this section was deliberately expanded, so its rows stay visible instead of folding. */
  onExpanded?: (runKey: string) => void;
  /** This item starts an expanded run that is shown as one section row; the rest of the run is hidden. */
  folded?: boolean;
  onToggleFold?: () => void;
  /** Set by the parent section while it is in bulk-select mode. */
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: () => void;
}

export const PlanItem = React.memo((props: Props) => {
  const actions = React.useContext(OrderActions);
  const [quick, setQuick] = React.useState(false);
  const [anchorEl, setAnchorEl] = React.useState<HTMLElement | null>(null);
  const [dialogKeyId, setDialogKeyId] = React.useState<string | null>(null);
  const [lessonSectionId, setLessonSectionId] = React.useState<string | null>(null);
  const [actionId, setActionId] = React.useState<string | null>(null);
  const [showActionSelector, setShowActionSelector] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const open = Boolean(anchorEl);

  // Use the expand hook for section expansion functionality
  const { canExpand, handleExpandToActions, canCollapse, handleCollapseToSection, handleSaveDescription, handleRestoreOriginal, handleSaveSectionEdits } = usePlanItemExpand({
    planItem: props.planItem,
    associatedProviderId: props.associatedProviderId,
    associatedContentPath: props.associatedContentPath,
    ministryId: props.ministryId,
    collapseItems: props.collapseItems,
    onChange: props.onChange,
    onError: setErrorMessage
  });
  const { confirm, ConfirmDialogElement } = useConfirmDelete();

  // Bulk select/delete of a section's direct children (ChurchAppsSupport#1060). Nested headers keep
  // their own selection so "select all" never reaches past this section.
  const isHeader = props.planItem.itemType === "header";
  const [selectMode, setSelectMode] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const selectableIds = React.useMemo(
    () => (props.planItem.children || []).filter((c) => c.id && c.itemType !== "header").map((c) => c.id as string),
    [props.planItem.children]
  );
  const selectedIds = React.useMemo(() => selectableIds.filter((id) => selected.has(id)), [selectableIds, selected]);
  const selecting = isHeader && !props.readOnly && selectMode && selectableIds.length > 0;

  const handleSelectModeChange = (on: boolean) => {
    setSelectMode(on);
    if (!on) setSelected(new Set());
  };

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSelectAll = (checked: boolean) => {
    setSelected(checked ? new Set(selectableIds) : new Set());
  };

  const deletingSelected = React.useRef(false);
  const handleDeleteSelected = async () => {
    if (deletingSelected.current || selectedIds.length === 0) return;
    const message = (Locale.label("plans.planItem.deleteSelectedConfirm") || "Delete the {count} selected items? This cannot be undone.").replace("{count}", String(selectedIds.length));
    const confirmed = await confirm(message, {
      title: Locale.label("plans.planItem.deleteSelected") || "Delete Selected",
      "data-testid": "confirm-delete-selected-dialog"
    });
    if (!confirmed) return;
    deletingSelected.current = true;
    try {
      const results = await Promise.allSettled(selectedIds.map((id) => ApiHelper.delete("/planItems/" + id, "DoingApi")));
      if (results.some((res) => res.status === "rejected")) setErrorMessage(Locale.label("common.saveError"));
      setSelected(new Set());
      props.onChange?.();
    } finally {
      deletingSelected.current = false;
    }
  };

  // One-step delete from the row (ChurchAppsSupport#1678); the server removes a section's items with it.
  const deletingItem = React.useRef(false);
  const handleDeleteItem = async () => {
    if (deletingItem.current || !props.planItem.id) return;
    const name = props.planItem.label || "";
    const message = isHeader
      ? (Locale.label("plans.planItem.deleteSectionConfirm") || "Delete the section \"{name}\" and the items in it? This cannot be undone.").replace("{name}", name)
      : (Locale.label("plans.planItem.deleteItemConfirm") || "Delete \"{name}\"? This cannot be undone.").replace("{name}", name);
    const confirmed = await confirm(message, {
      title: isHeader ? (Locale.label("plans.planItem.deleteSection") || "Delete Section") : (Locale.label("plans.planItem.deleteItem") || "Delete Item"),
      "data-testid": "confirm-delete-item-dialog"
    });
    if (!confirmed) return;
    deletingItem.current = true;
    try {
      await ApiHelper.delete("/planItems/" + props.planItem.id, "DoingApi");
      props.onChange?.();
    } catch {
      setErrorMessage(Locale.label("common.saveError"));
    } finally {
      deletingItem.current = false;
    }
  };

  const showCollapse = canCollapse && !props.readOnly;
  const handleCollapseClick = async () => {
    const confirmed = await confirm(Locale.label("plans.lessonDialog.restoreSectionConfirm"), {
      title: Locale.label("plans.lessonDialog.restoreSection"),
      confirmLabel: Locale.label("plans.lessonDialog.restoreSection"),
      "data-testid": "confirm-collapse-dialog"
    });
    if (confirmed) await handleCollapseToSection();
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const addSong = () => {
    handleClose();
    props.setEditPlanItem?.({
      itemType: "arrangementKey",
      planId: props.planItem.planId,
      sort: getNextChildSort(props.planItem.children),
      parentId: props.planItem.id
    });
  };

  const addItem = () => {
    handleClose();
    props.setEditPlanItem?.({
      itemType: "item",
      planId: props.planItem.planId,
      sort: getNextChildSort(props.planItem.children),
      parentId: props.planItem.id
    });
  };

  const addLessonAction = () => {
    handleClose();
    setShowActionSelector(true);
  };

  // Every item ticked in the picker lands under this section in one POST (ChurchAppsSupport#1061).
  const handleItemsImported = async (items: ProviderItemSelection[]) => {
    setShowActionSelector(false);
    if (items.length === 0) return;
    const firstSort = getNextChildSort(props.planItem.children);
    const newPlanItems: PlanItemInterface[] = items.map((item, index) => {
      // Use the picked provider if there is one (browse other providers), otherwise the plan's own provider.
      const itemProviderId = item.providerId || props.planItem.providerId || props.associatedProviderId;
      // Store the media URL in link for direct preview (non-Lessons.church providers); files fall back to their image.
      const linkValue = item.mediaUrl || (item.itemType === "providerFile" ? item.image : undefined);
      return {
        itemType: item.itemType || "providerPresentation",
        planId: props.planItem.planId,
        sort: firstSort + index,
        parentId: props.planItem.id,
        relatedId: item.actionId,
        label: item.actionName,
        seconds: item.seconds || 0,
        providerId: itemProviderId,
        providerPath: item.providerPath,
        providerContentPath: item.providerContentPath,
        link: linkValue,
        thumbnailUrl: item.image
      };
    });
    await ApiHelper.post("/planItems", newPlanItems, "DoingApi");
    // Items the user just picked one by one stay visible rather than folding under their section.
    newPlanItems.forEach((pi) => toggleFold(runKey(pi), true));
    if (props.onChange) props.onChange();
  };

  const handleDrop = async (data: PlanItemDragItem, sort: number) => {
    const pi = { ...data.data } as PlanItemInterface & { runItems?: PlanItemInterface[] };
    // A folded section moves as a block: park the rest of its rows just after the first, then renumber once.
    const rest = (pi.runItems || []).slice(1).map((r, i) => ({ ...r, parentId: props.planItem.id, sort: sort + (i + 1) * 0.001 }));
    delete pi.runItems;
    pi.sort = sort;
    pi.parentId = props.planItem.id;
    if (rest.length > 0) await ApiHelper.post("/planItems", rest, "DoingApi");
    await ApiHelper.post("/planItems/sort", pi, "DoingApi");
    if (props.onChange) props.onChange();
  };

  const [unfolded, setUnfolded] = React.useState<Set<string>>(new Set());
  const runKey = (pi: PlanItemInterface) => `${pi.providerPath}|${getExpandedSectionPath(pi)}`;
  const toggleFold = (key: string, forceOpen?: boolean) => {
    setUnfolded((prev) => {
      const next = new Set(prev);
      if (next.has(key) && !forceOpen) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const duplicating = React.useRef(false);
  const handleDuplicate = async () => {
    if (duplicating.current) return;
    duplicating.current = true;
    try {
      await duplicatePlanItem(props.planItem);
      if (props.onChange) props.onChange();
    } finally {
      duplicating.current = false;
    }
  };

  // A planItemTimes row may override which position this item shows for the service time
  // being viewed; fall back to the item's own position when there is no override.
  const effectivePositionId = React.useMemo(() => {
    if (!props.selectedServiceTimeId) return props.planItem.positionId;
    const override = (props.exclusions || []).find((ex) => ex.planItemId === props.planItem.id && ex.timeId === props.selectedServiceTimeId);
    return override?.positionId || props.planItem.positionId;
  }, [props.exclusions, props.selectedServiceTimeId, props.planItem.id, props.planItem.positionId]);

  const positionLabel = effectivePositionId ? props.positionLabels?.[effectivePositionId] : undefined;

  const isChildExcluded = (childId: string): boolean => {
    if (!props.selectedServiceTimeId) return false;
    return (props.exclusions || []).some((ex) => ex.planItemId === childId && ex.timeId === props.selectedServiceTimeId && ex.excluded);
  };

  const expandedRuns = React.useMemo(
    () => (props.readOnly ? new Map<string, PlanItemInterface[]>() : findExpandedRuns(props.planItem.children || [])),
    [props.planItem.children, props.readOnly]
  );

  const getChildren = () => {
    const result: JSX.Element[] = [];
    let cumulativeTime = props.startTime || 0;
    const hidden = new Set<string>();
    props.planItem.children?.forEach((c, index) => {
      const childStartTime = cumulativeTime;
      const childExcluded = Boolean(props.excluded || isChildExcluded(c.id || ""));
      if (hidden.has(c.id || "")) {
        if (!childExcluded) cumulativeTime += props.schedule?.seconds.get(c.id || "") ?? estimateSeconds(c, props.mediaLookup);
        return;
      }
      const run = expandedRuns.get(c.id || "");
      const folded = !!run && !selecting && !unfolded.has(runKey(run[0]));
      if (run && folded) run.slice(1).forEach((r) => hidden.add(r.id || ""));
      const childPlanItem = (
        <PlanItem key={c.id} planItem={c} schedule={props.schedule} setEditPlanItem={props.setEditPlanItem} readOnly={props.readOnly} showItemDrop={props.showItemDrop} onDragChange={props.onDragChange} onChange={props.onChange} startTime={childStartTime} associatedContentPath={props.associatedContentPath} associatedProviderId={props.associatedProviderId} ministryId={props.ministryId} serviceTime={props.serviceTime} exclusions={props.exclusions} selectedServiceTimeId={props.selectedServiceTimeId} excluded={childExcluded} mediaLookup={props.mediaLookup} sectionLabels={props.sectionLabels} collapseItems={run} folded={folded} onToggleFold={run ? () => toggleFold(runKey(run[0])) : undefined} onExpanded={(key) => toggleFold(key, true)} positionLabels={props.positionLabels} selectable={selecting && !!c.id && c.itemType !== "header"} selected={!!c.id && selected.has(c.id)} onToggleSelect={c.id ? () => toggleSelected(c.id as string) : undefined} />
      );
      result.push(
        <React.Fragment key={c.id || `child-${index}`}>
          {props.readOnly ? (
            childPlanItem
          ) : (
            <RowDropZone
              accept="planItem"
              onDrop={(item, position) => {
                handleDrop(item, index + (position === "before" ? 0.5 : 1.5));
              }}>
              <DraggableWrapper
                dndType="planItem"
                data={folded ? { ...c, runItems: run } : c}
                handleClassName="dragHandle"
                draggingCallback={(isDragging) => {
                  if (props.onDragChange) props.onDragChange(isDragging);
                }}>
                {childPlanItem}
              </DraggableWrapper>
            </RowDropZone>
          )}
        </React.Fragment>
      );
      if (!childExcluded) cumulativeTime += props.schedule?.seconds.get(c.id || "") ?? estimateSeconds(c, props.mediaLookup);
    });
    return result;
  };

  const getHeaderRow = () => (
    <PlanItemHeader
      duration={props.schedule?.seconds.get(props.planItem.id || "")}
      planItem={props.planItem}
      startTime={props.startTime}
      serviceStartTime={props.serviceTime?.startTime}
      readOnly={props.readOnly}
      excluded={props.excluded}
      positionLabel={positionLabel}
      onAddClick={(e) => setAnchorEl(e.currentTarget)}
      onEditClick={() => props.setEditPlanItem?.(props.planItem)}
      onDeleteClick={props.planItem.id ? handleDeleteItem : undefined}
      selectMode={selecting}
      onSelectModeChange={props.readOnly ? undefined : handleSelectModeChange}
      selectedCount={selectedIds.length}
      selectableCount={selectableIds.length}
      onSelectAll={handleSelectAll}
      onDeleteSelected={handleDeleteSelected}
      wrapRow={props.readOnly ? undefined : (row) => (
        <RowDropZone
          accept="planItem"
          mode="into"
          onDrop={(item) => {
            handleDrop(item, 0.5);
          }}>
          {row}
        </RowDropZone>
      )}
    >
      {getChildren()}
    </PlanItemHeader>
  );

  const runItems = props.collapseItems || [];
  const runSectionPath = runItems.length > 0 ? getExpandedSectionPath(runItems[0]) : null;
  const isFolded = !!props.folded && !!runSectionPath;
  // Sections that came from somewhere other than the plan's own lesson aren't in the plan-level
  // lookup; fetch their provider tree once (shared across rows by the query key) to name them.
  const knownSection = runSectionPath ? props.sectionLabels?.[runSectionPath] : undefined;
  const runProvider = { ministryId: props.ministryId, providerId: props.planItem.providerId, path: props.planItem.providerPath };
  const runInstructions = useQuery<Instructions | null>({
    queryKey: ["providerInstructions", runProvider.ministryId, runProvider.providerId, runProvider.path],
    queryFn: () => fetchServingProviderInstructions(runProvider.providerId!, runProvider.path!, runProvider.ministryId),
    enabled: isFolded && !knownSection && !!runProvider.ministryId && !!runProvider.providerId && !!runProvider.path,
    staleTime: 300_000
  });
  const runSection = knownSection || (runSectionPath && runInstructions.data?.items ? buildSectionLabels(runInstructions.data.items)[runSectionPath] : undefined);
  const runLabel = runSection?.label || `${props.planItem.label || ""}…`;
  const foldedItem: PlanItemInterface = {
    ...props.planItem,
    itemType: "providerSection",
    actionType: undefined,
    label: runLabel,
    description: "",
    thumbnailUrl: runItems.find((r) => r.thumbnailUrl)?.thumbnailUrl,
    seconds: runItems.reduce((sum, r) => sum + (props.schedule?.seconds.get(r.id || "") ?? estimateSeconds(r, props.mediaLookup)), 0)
  };

  // An untouched section offers the same chevron; opening it is what turns the section into rows.
  const isUntouchedSection = !props.readOnly && canExpand && ["providerSection", "lessonSection", "section"].includes(props.planItem.itemType || "");
  const handleShowRows = async () => {
    const first = await handleExpandToActions();
    if (first) props.onExpanded?.(`${first.providerPath}|${getExpandedSectionPath(first as PlanItemInterface)}`);
  };

  const getGenericRow = (onLabelClick?: () => void) => (
    <PlanItemRow
      planItem={isFolded ? foldedItem : props.planItem}
      fold={props.onToggleFold && runSectionPath
        ? { folded: isFolded, count: runItems.length, total: runSection?.count, onToggle: props.onToggleFold }
        : (isUntouchedSection ? { folded: true, onToggle: handleShowRows } : undefined)}
      startTime={props.startTime}
      serviceStartTime={props.serviceTime?.startTime}
      excluded={props.excluded}
      readOnly={props.readOnly}
      onLabelClick={onLabelClick}
      onEditClick={() => props.setEditPlanItem?.(props.planItem)}
      onQuickEdit={actions && !props.readOnly && !isFolded ? () => setQuick(!quick) : undefined}
      onDuplicateClick={handleDuplicate}
      onDeleteClick={props.planItem.id && !isFolded ? handleDeleteItem : undefined}
      onSaveDescription={handleSaveDescription}
      onRestoreOriginal={handleRestoreOriginal}
      mediaLookup={props.mediaLookup}
      positionLabel={positionLabel}
      selectable={props.selectable}
      selected={props.selected}
      onToggleSelect={props.onToggleSelect}
    />
  );

  const getPlanItem = () => {
    if (isFolded) return getGenericRow(() => setLessonSectionId("run"));
    switch (props.planItem.itemType) {
      case "header": return getHeaderRow();
      case "song":
      case "arrangementKey": return getGenericRow(props.planItem.relatedId ? () => setDialogKeyId(props.planItem.relatedId || null) : undefined);
      // Action types
      case "providerPresentation":
      case "lessonAction":
      case "action": return getGenericRow(props.planItem.relatedId ? () => setActionId(props.planItem.relatedId || null) : undefined);
      // File/add-on types (legacy items still in database need AddOnDialog for correct embed URLs)
      case "providerFile":
      case "lessonAddOn":
      case "addon":
      case "file": return getGenericRow(props.planItem.relatedId ? () => setActionId(props.planItem.relatedId || null) : undefined);
      case "providerSection":
      case "lessonSection":
      case "section":
        return getGenericRow(
          (props.planItem.relatedId || (props.planItem.providerId && props.planItem.providerPath && props.planItem.providerContentPath))
            ? () => setLessonSectionId(props.planItem.relatedId || props.planItem.providerContentPath || props.planItem.id || null)
            : undefined
        );
      case "item":
      default: return getGenericRow(props.planItem.relatedId ? () => setLessonSectionId(props.planItem.relatedId || null) : undefined);
    }
  };

  return (
    <>
      {getPlanItem()}
      {actions && quick && !props.readOnly && <QuickEdit item={props.planItem} actions={actions} close={() => setQuick(false)} />}
      {errorMessage && (
        <Snackbar open autoHideDuration={6000} onClose={() => setErrorMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
          <Alert severity="error" onClose={() => setErrorMessage(null)}>{errorMessage}</Alert>
        </Snackbar>
      )}
      {!props.readOnly && ConfirmDialogElement}
      {props.planItem?.itemType === "header" && !props.readOnly && (
        <Menu id="header-menu" anchorEl={anchorEl} open={open} onClose={handleClose}>
          <MenuItem onClick={addSong}>
            <MusicNoteIcon sx={{ mr: 1.25 }} /> {Locale.label("plans.planItem.song")}
          </MenuItem>
          <MenuItem onClick={addItem}>
            <FormatListBulletedIcon sx={{ mr: 1.25 }} /> {Locale.label("plans.planItem.item")}
          </MenuItem>
          <MenuItem onClick={addLessonAction}>
            <MenuBookIcon sx={{ mr: 1.25 }} /> {Locale.label("plans.planItem.externalItem") || "External Item"}
          </MenuItem>
          {actions && [-1, 1].map(step => <MenuItem key={step} disabled={actions.busy} onClick={() => { handleClose(); actions.move(props.planItem, step); }}>
            {step < 0 ? Locale.label("common.moveUp") : Locale.label("common.moveDown")}
          </MenuItem>)}
        </Menu>
      )}
      {dialogKeyId && <SongDialog arrangementKeyId={dialogKeyId} onClose={() => setDialogKeyId(null)} />}
      {lessonSectionId && isFolded && (
        <LessonDialog
          sectionId={lessonSectionId}
          sectionName={runLabel}
          onClose={() => setLessonSectionId(null)}
          providerId={props.planItem.providerId}
          providerPath={props.planItem.providerPath}
          providerContentPath={runSectionPath || undefined}
          ministryId={props.ministryId}
          rows={runItems}
          onSaveEdits={handleSaveSectionEdits}
          onRestoreSection={showCollapse ? () => { setLessonSectionId(null); handleCollapseClick(); } : undefined}
        />
      )}
      {lessonSectionId && !isFolded && (
        <LessonDialog
          sectionId={lessonSectionId}
          sectionName={props.planItem.label}
          onClose={() => setLessonSectionId(null)}
          onSaveEdits={isUntouchedSection ? handleSaveSectionEdits : undefined}
          providerId={props.planItem.providerId}
          downloadUrl={props.planItem.link}
          providerPath={props.planItem.providerPath}
          providerContentPath={props.planItem.providerContentPath}
          relatedId={props.planItem.relatedId}
          ministryId={props.ministryId}
        />
      )}
      {actionId && (
        <ActionDialog
          contentName={props.planItem.label}
          onClose={() => setActionId(null)}
          providerId={props.planItem.providerId || props.associatedProviderId}
          downloadUrl={props.planItem.link}
          providerPath={props.planItem.providerPath}
          providerContentPath={props.planItem.providerContentPath}
          relatedId={props.planItem.relatedId}
          ministryId={props.ministryId}
        />
      )}
      {showActionSelector && (
        <ActionSelector
          open={showActionSelector}
          onClose={() => setShowActionSelector(false)}
          onImport={handleItemsImported}
          contentPath={props.associatedContentPath}
          providerId={props.associatedProviderId}
          ministryId={props.ministryId}
        />
      )}
    </>
  );
});
