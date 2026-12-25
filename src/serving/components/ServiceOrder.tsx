import { OrderActions, type QuickActions } from "./planItem/QuickEdit";
import { positionRoster, serviceSchedule, serviceTimesOnly, type PositionLabel } from "../plans/serviceSchedule";
import { loadAssignedPeople, loadPlanAssignments } from "../plans/planTeam";
import { usePlanLesson } from "../hooks/usePlanLesson";
import React, { memo, useCallback, useMemo } from "react";
import { Stack, Box, Menu, MenuItem, Snackbar, Alert, TextField, Typography } from "@mui/material";
import { Add as AddIcon, Album as AlbumIcon, MenuBook as MenuBookIcon, ArrowDropDown as ArrowDropDownIcon, FormatListBulleted as FormatListBulletedIcon, MusicNote as MusicNoteIcon } from "@mui/icons-material";
import { EmptyState, RecordHeading, TextAction, VerbRow } from "../../components/ui";
import type { TimeInterface, PositionInterface } from "@churchapps/helpers";
import type { PlanInterface, PlanItemInterface, PlanItemTimeInterface, PlanTypeInterface } from "../../helpers";
import { ApiHelper, Locale, DateHelper } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { PlanItemEdit } from "./PlanItemEdit";
import { LessonSelector } from "./LessonSelector";
import { LessonHeaderSelector } from "./LessonHeaderSelector";
import { PlanItem } from "./PlanItem";
import { SaveTemplateDialog } from "./SaveTemplateDialog";
import { CopyServiceOrderDialog } from "./CopyServiceOrderDialog";
import { LessonTrimConfirm, fillLabel } from "./LessonTrimConfirm";
import { LessonPreview } from "./LessonPreview";
import { DraggableWrapper } from "../../components/DraggableWrapper";
import { RowDropZone, type PlanItemDragItem } from "./RowDropZone";
import { formatClockTime, formatTime } from "./PlanUtils";
import { matchProviderMedia, isVideoMedia, getVideoDuration, estimateSeconds, type ProviderMediaInfo } from "./planItemUtils";

interface Props {
  plan: PlanInterface;
  canEdit: boolean;
  planType?: PlanTypeInterface;
  onPlanUpdate: () => void;
  onPlanTypeUpdate: () => void;
}

async function appendLessonItems(planId: string, items: PlanItemInterface[], startSort = 0, parentId?: string): Promise<void> {
  if (!items.length) return;
  const rows = items.map(({ id: _id, children: _children, ...item }, index) => ({ ...item, planId, parentId, sort: startSort + index + 1 }));
  const saved: PlanItemInterface[] = await ApiHelper.post("/planItems", rows, "DoingApi");
  for (const [index, item] of items.entries()) {
    const id = saved[index]?.id;
    if (id && item.children?.length) await appendLessonItems(planId, item.children, 0, id);
  }
}

export const ServiceOrder = memo((props: Props) => {
  const [planItems, setPlanItems] = React.useState<PlanItemInterface[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const { canEdit, planType } = props;
  const { contentPath, contentName, previewLessonItems, mediaLookup, sectionLabels, loadSections } = usePlanLesson(props.plan);
  const hasAssociatedContent = !!contentPath;
  const [editPlanItem, setEditPlanItem] = React.useState<PlanItemInterface | null>(null);
  const [showHeaderDrop, setShowHeaderDrop] = React.useState(false);
  const [showItemDrop, setShowItemDrop] = React.useState(false);
  const [showAssociateLessonSelector, setShowAssociateLessonSelector] = React.useState(false);
  const [showLessonHeaderSelector, setShowLessonHeaderSelector] = React.useState(false);
  const [addMenuAnchor, setAddMenuAnchor] = React.useState<null | HTMLElement>(null);
  const addMenuButtonRef = React.useRef<HTMLSpanElement>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [serviceTimes, setServiceTimes] = React.useState<TimeInterface[]>([]);
  const [exclusions, setExclusions] = React.useState<PlanItemTimeInterface[]>([]);
  const [selectedServiceTimeId, setSelectedServiceTimeId] = React.useState<string>("");
  const [showSaveTemplate, setShowSaveTemplate] = React.useState(false);
  const [showCopyOrder, setShowCopyOrder] = React.useState(false);
  const [showLessonTrim, setShowLessonTrim] = React.useState(false);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [settingTimes, setSettingTimes] = React.useState(false);
  const [positions, setPositions] = React.useState<PositionInterface[]>([]);
  const [positionLabels, setPositionLabels] = React.useState<Record<string, PositionLabel>>({});

  const [scheduleError, setScheduleError] = React.useState(false);
  const [itemsError, setItemsError] = React.useState(false);
  const schedule = useMemo(() => serviceSchedule(planItems, exclusions, selectedServiceTimeId, item => estimateSeconds(item, mediaLookup)),
    [planItems, exclusions, selectedServiceTimeId, mediaLookup]);
  const totalDuration = schedule.total;
  const exceptions = useMemo(() => serviceTimes.map(time => ({
    label: formatClockTime(time.startTime, 0) || time.displayName,
    schedule: serviceSchedule(planItems, exclusions, time.id)
  })), [planItems, serviceTimes, exclusions]);

  const loadData = useCallback(async () => {
    if (props.plan?.id) {
      try {
        const data = await ApiHelper.get("/planItems/plan/" + props.plan.id.toString(), "DoingApi");
        setItemsError(false);
        setPlanItems(data || []);
      } catch (error) {
        console.error("Error loading plan items:", error);
        setErrorMessage(Locale.label("plans.serviceOrder.loadError") || "Failed to load plan items");
        setItemsError(true);
        setPlanItems([]);
      } finally {
        setLoaded(true);
      }
    }
  }, [props.plan?.id]);

  const loadPositions = useCallback(async () => {
    if (!props.plan?.id) return;
    try {
      const { positions, assignments } = await loadPlanAssignments(props.plan.id);
      const people = await loadAssignedPeople(assignments);
      setPositions(positions);
      setPositionLabels(positionRoster(positions, assignments, people).labels);
    } catch (error) {
      console.error("Error loading positions:", error);
    }
  }, [props.plan?.id]);

  const loadTimesAndExclusions = useCallback(async () => {
    if (!props.plan?.id) return;
    try {
      const [times, ex] = await Promise.all([
        ApiHelper.get("/times/plan/" + props.plan.id, "DoingApi"),
        ApiHelper.get("/planItemTimes/plan/" + props.plan.id, "DoingApi")
      ]);
      const services = serviceTimesOnly(times || []);
      setScheduleError(false);
      setServiceTimes(services);
      setExclusions(ex || []);
      setSelectedServiceTimeId((prev) => {
        if (prev === "elapsed") return prev;
        if (prev && services.some((s) => s.id === prev)) return prev;
        return services[0]?.id || "";
      });
    } catch (error) {
      setScheduleError(true);
      console.error("Error loading service times:", error);
    }
  }, [props.plan?.id]);

  const reloadOrder = useCallback(() => {
    loadData();
    loadTimesAndExclusions();
  }, [loadData, loadTimesAndExclusions]);

  const selectedServiceTime = useMemo(() => serviceTimes.find((s) => s.id === selectedServiceTimeId) || null, [serviceTimes, selectedServiceTimeId]);


  const finish = formatClockTime(selectedServiceTime?.startTime, totalDuration);
  const available = selectedServiceTime?.startTime && selectedServiceTime.endTime
    ? (new Date(selectedServiceTime.endTime).getTime() - new Date(selectedServiceTime.startTime).getTime()) / 1000 : 0;
  const difference = available - totalDuration;

  const handleAssociateContent = useCallback(async (contentId: string, selectedContentName?: string, contentPath?: string, providerId?: string) => {
    try {
      setShowAssociateLessonSelector(false);
      const updatedPlan = {
        ...props.plan,
        providerId: providerId,
        providerPlanId: contentPath || contentId,
        providerPlanName: selectedContentName || "",
        // Backward compat
        contentType: "provider",
        contentId: contentId
      };
      await ApiHelper.post("/plans", [updatedPlan], "DoingApi");
      props.onPlanUpdate();
    } catch (error) {
      console.error("Error associating content:", error);
      setErrorMessage(Locale.label("plans.serviceOrder.associateError") || "Failed to associate lesson");
    }
  }, [props.plan, props.onPlanUpdate]);

  const handleDisassociateContent = useCallback(async () => {
    try {
      const updatedPlan = {
        ...props.plan,
        contentType: null,
        contentId: null,
        providerId: null,
        providerPlanId: null,
        providerPlanName: null
      };
      await ApiHelper.post("/plans", [updatedPlan], "DoingApi");
      props.onPlanUpdate();
    } catch (error) {
      console.error("Error disassociating content:", error);
      setErrorMessage(Locale.label("plans.serviceOrder.disassociateError") || "Failed to unlink lesson");
    }
  }, [props.plan, props.onPlanUpdate]);

  // Earlier plans of the same ministry whose order of service can be pulled into this one (ChurchAppsSupport#1678).
  const ministryPlansQuery = useQuery<PlanInterface[]>({
    queryKey: ["/plans", "DoingApi"],
    enabled: canEdit && !!props.plan?.ministryId,
    placeholderData: []
  });
  const earlierPlans = useMemo(() => {
    if (!props.plan?.serviceDate) return [];
    const current = new Date(props.plan.serviceDate).getTime();
    return (ministryPlansQuery.data || [])
      .filter((p) => p.id !== props.plan.id && p.ministryId === props.plan.ministryId && p.serviceDate && new Date(p.serviceDate).getTime() < current)
      .sort((a, b) => new Date(b.serviceDate as Date).getTime() - new Date(a.serviceDate as Date).getTime())
      .slice(0, 50);
  }, [ministryPlansQuery.data, props.plan?.id, props.plan?.ministryId, props.plan?.serviceDate]);

  const handleCopyServiceOrder = useCallback(async (sourcePlanId: string) => {
    const existingIds = new Set(planItems.map((pi) => pi.id));
    const lastSort = planItems.reduce((max, pi) => Math.max(max, pi.sort || 0), 0);
    try {
      await ApiHelper.post("/plans/copy/" + sourcePlanId, { targetPlanId: props.plan.id, ministryId: props.plan.ministryId, copyMode: "none", copyServiceOrder: true }, "DoingApi");
      // Copied sections keep the source plan's sort, so move them after what this plan already has.
      if (existingIds.size > 0) {
        const items: PlanItemInterface[] = await ApiHelper.get("/planItems/plan/" + props.plan.id, "DoingApi");
        const added = (items || []).filter((pi) => !existingIds.has(pi.id)).sort((a, b) => (a.sort || 0) - (b.sort || 0));
        if (added.length > 0) await ApiHelper.post("/planItems", added.map((pi, i) => ({ ...pi, children: undefined, sort: lastSort + i + 1 })), "DoingApi");
      }
    } catch (error) {
      console.error("Error copying order of service:", error);
      setErrorMessage(Locale.label("common.saveError"));
    }
    reloadOrder();
  }, [planItems, props.plan?.id, props.plan?.ministryId, reloadOrder]);

  const hasProviderRows = useMemo(() => {
    const walk = (items: PlanItemInterface[]): boolean => items.some((i) => !!i.providerId || walk(i.children || []));
    return walk(planItems);
  }, [planItems]);
  const showLessonTrimLink = canEdit && hasAssociatedContent && hasProviderRows && !!planType?.id;

  const showPreviewMode = hasAssociatedContent && planItems.length === 0 && previewLessonItems.length > 0;
  const customizingRef = React.useRef(false);

  const handleCustomizeLesson = useCallback(async (): Promise<number> => {
    if (!props.plan.id || customizingRef.current) return 0;
    customizingRef.current = true;
    try {
      const sections = await loadSections();
      if (!sections.length) return 0;
      await appendLessonItems(props.plan.id, sections);
      loadData();
      return sections.length;
    } catch (error) {
      console.error("Error customizing lesson:", error);
      return 0;
    } finally {
      customizingRef.current = false;
    }
  }, [props.plan.id, loadSections, loadData]);

  const addPlanItem = useCallback(async (itemType: "header" | "item" | "arrangementKey") => {
    setAddMenuAnchor(null);
    const imported = showPreviewMode ? await handleCustomizeLesson() : 0;
    setEditPlanItem({ itemType, planId: props.plan.id, sort: planItems.length + imported + 1 });
  }, [props.plan.id, planItems.length, showPreviewMode, handleCustomizeLesson]);

  // Videos still at 0:00 get their real length saved; images intentionally stay at 0
  // (playback leaves the volunteer in control — the plan shows a ~5:00 estimate instead).
  const timeSyncTargets = useMemo(() => {
    const targets: { item: PlanItemInterface; media: ProviderMediaInfo }[] = [];
    const walk = (list: PlanItemInterface[]) => {
      list.forEach((pi) => {
        if (pi.id && pi.itemType !== "header" && (pi.seconds || 0) === 0) {
          const media = matchProviderMedia(pi, mediaLookup);
          if (media && isVideoMedia(pi.label, media)) targets.push({ item: pi, media });
        }
        if (pi.children) walk(pi.children);
      });
    };
    walk(planItems);
    return targets;
  }, [planItems, mediaLookup]);

  const handleSyncTimes = useCallback(async (targets: { item: PlanItemInterface; media: ProviderMediaInfo }[]) => {
    if (targets.length === 0 || settingTimes) return;
    setSettingTimes(true);
    try {
      const updates: PlanItemInterface[] = [];
      // Sequential on purpose: each video loads its metadata over the network.
      for (const { item, media } of targets) {
        const seconds = media.seconds || await getVideoDuration(media.url);
        if (seconds && seconds > 0) updates.push({ ...item, children: undefined, seconds: Math.round(seconds) });
      }
      if (updates.length > 0) {
        await ApiHelper.post("/planItems", updates, "DoingApi");
        loadData();
      }
    } catch (error) {
      console.error("Error syncing times:", error);
      setErrorMessage(Locale.label("plans.serviceOrder.autoSetTimesError") || "Failed to set times");
    } finally {
      setSettingTimes(false);
    }
  }, [settingTimes, loadData]);

  // Auto-sync on load: fill in real video lengths without user action.
  // Each item is only attempted once per session so unmeasurable videos can't loop.
  const attemptedSyncIds = React.useRef<Set<string>>(new Set());
  React.useEffect(() => {
    if (!canEdit || settingTimes) return;
    const pending = timeSyncTargets.filter((t) => t.item.id && !attemptedSyncIds.current.has(t.item.id));
    if (pending.length === 0) return;
    pending.forEach((t) => attemptedSyncIds.current.add(t.item.id!));
    handleSyncTimes(pending);
  }, [timeSyncTargets, canEdit, settingTimes, handleSyncTimes]);

  const handleLessonHeaderSelect = useCallback(async (items: PlanItemInterface[]) => {
    if (!props.plan.id || !items.length) return;
    await appendLessonItems(props.plan.id, items, planItems.length);
    loadData();
  }, [props.plan.id, loadData, planItems.length]);

  const editContent = useMemo(
    () => canEdit && (
      <>
        <VerbRow>
          <TextAction small onClick={() => addPlanItem("header")}>{Locale.label("plans.serviceOrder.addSection")}</TextAction>
          <TextAction small onClick={() => addMenuButtonRef.current && setAddMenuAnchor(addMenuButtonRef.current)} aria-label={Locale.label("serving.planPage.addMenu", "More ways to add")}>
            <Box component="span" ref={addMenuButtonRef} sx={{ display: "inline-flex", alignItems: "center" }}>
              {Locale.label("common.add")}
              <ArrowDropDownIcon sx={{ fontSize: 18 }} />
            </Box>
          </TextAction>
          {!hasAssociatedContent && (
            <TextAction small onClick={() => setShowAssociateLessonSelector(true)}>{Locale.label("plans.serviceOrder.associateLesson") || "Link Lesson"}</TextAction>
          )}
          {earlierPlans.length > 0 && (
            <TextAction small onClick={() => setShowCopyOrder(true)} data-testid="copy-service-order-button">{Locale.label("plans.planEdit.copyPrevious") || "Copy from Previous Plan"}</TextAction>
          )}
          <TextAction small onClick={() => setShowSaveTemplate(true)}>{Locale.label("plans.templates.saveTitle") || "Save as Template"}</TextAction>
        </VerbRow>
        <Menu
          anchorEl={addMenuAnchor}
          open={Boolean(addMenuAnchor)}
          onClose={() => setAddMenuAnchor(null)}
        >
          <MenuItem onClick={() => addPlanItem("header")}>
            <AddIcon sx={{ mr: 1 }} /> {Locale.label("plans.serviceOrder.addSection")}
          </MenuItem>
          <MenuItem onClick={() => addPlanItem("item")}>
            <FormatListBulletedIcon sx={{ mr: 1 }} /> {Locale.label("plans.planItem.item")}
          </MenuItem>
          <MenuItem onClick={() => addPlanItem("arrangementKey")}>
            <MusicNoteIcon sx={{ mr: 1 }} /> {Locale.label("plans.planItem.song")}
          </MenuItem>
          <MenuItem onClick={() => { setAddMenuAnchor(null); setShowLessonHeaderSelector(true); }}>
            <MenuBookIcon sx={{ mr: 1 }} /> {Locale.label("plans.serviceOrder.addFromLesson") || "Add from Lesson"}
          </MenuItem>
        </Menu>
      </>
    ),
    [addPlanItem, canEdit, addMenuAnchor, hasAssociatedContent, earlierPlans.length]
  );

  const [busy, setBusy] = React.useState(false);
  const [undo, setUndo] = React.useState<{ planId: string; before: PlanItemInterface[]; after: PlanItemInterface[] }>();
  const saveRows = async (before: PlanItemInterface[], after: PlanItemInterface[], restoring = false) => {
    if (busy || !props.plan.id) return false;
    setBusy(true);
    try {
      if (restoring) {
        const fresh: PlanItemInterface[] = await ApiHelper.get("/planItems/ids?ids=" + before.map(i => i.id).join(","), "DoingApi");
        const fields = [
          "sort", "parentId", "seconds", "positionId", "relatedId", "description", "label", "planId"
        ] as const;
        if (before.some(i => {
          const current = fresh.find(row => row.id === i.id);
          return !current || fields.some(key => (current[key] ?? null) !== (i[key] ?? null));
        })) {
          setUndo(undefined);
          setErrorMessage(Locale.label("plans.serviceOrder.changed"));
          await loadData();
          return false;
        }
      }
      await ApiHelper.post("/planItems", after.map(row => ({ ...row, children: undefined })), "DoingApi");
      setUndo(restoring ? undefined : { planId: props.plan.id, before, after });
      await loadData();
      return true;
    } catch {
      setErrorMessage(Locale.label("common.saveError"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const actions: QuickActions = {
    positions,
    exceptions,
    busy,
    save: (item, patch) => saveRows([item], [{ ...item, ...patch }]),
    insert: item => setEditPlanItem({ planId: props.plan.id, itemType: "item", parentId: item.parentId, sort: (item.sort || 0) + 0.5 }),
    move: (item, step) => {
      const find = (rows: PlanItemInterface[]): PlanItemInterface[] | undefined => {
        if (rows.some(row => row.id === item.id)) return rows;
        for (const row of rows) {
          const nested = row.children && find(row.children);
          if (nested) return nested;
        }
      };
      const rows = find(planItems);
      if (!rows) return;
      const other = rows[rows.findIndex(row => row.id === item.id) + step];
      if (other) void saveRows([item, other], [{ ...item, sort: other.sort }, { ...other, sort: item.sort }]);
    }
  };

  const handleDrop = useCallback(
    (data: PlanItemDragItem, sort: number) => {
      const pi = { ...(data.data as PlanItemInterface), sort, parentId: null };
      ApiHelper.post("/planItems/sort", pi, "DoingApi").then(() => {
        loadData();
      }).catch(() => setErrorMessage(Locale.label("common.saveError")));
    },
    [loadData]
  );

  const renderPlanItems = () => {
    let cumulativeTime = 0;
    return planItems.map((item, index) => {
      const startTime = cumulativeTime;
      cumulativeTime += schedule.seconds.get(item.id || "") || 0;
      const key = item.id || `temp-${index}`;
      const row = (
        <PlanItem
          key={key}
          planItem={item}
          schedule={schedule}
          readOnly={!canEdit}
          setEditPlanItem={canEdit ? setEditPlanItem : null}
          showItemDrop={canEdit && showItemDrop}
          onDragChange={canEdit ? setShowItemDrop : undefined}
          onChange={canEdit ? reloadOrder : undefined}
          startTime={startTime}
          associatedContentPath={contentPath}
          associatedProviderId={props.plan.providerId}
          ministryId={props.plan.ministryId}
          serviceTime={selectedServiceTime}
          exclusions={exclusions}
          selectedServiceTimeId={selectedServiceTimeId}
          excluded={schedule.excluded.has(item.id || "")}
          mediaLookup={mediaLookup}
          sectionLabels={sectionLabels}
          positionLabels={positionLabels}
        />
      );
      if (!canEdit) return row;
      return (
        <RowDropZone
          key={key}
          accept={["planItemHeader", "planItem"]}
          onDrop={(dragged, position) => handleDrop(dragged, index + (position === "before" ? 0.5 : 1.5))}>
          <DraggableWrapper
            dndType={item.itemType === "header" ? "planItemHeader" : "planItem"}
            data={item}
            handleClassName="dragHandle"
            draggingCallback={setShowHeaderDrop}>
            {row}
          </DraggableWrapper>
        </RowDropZone>
      );
    });
  };

  // While dragging, scroll the page when the cursor nears the top/bottom edge.
  React.useEffect(() => {
    if (!showHeaderDrop && !showItemDrop) return;
    const EDGE = 130;
    const MAX_SPEED = 24;
    let lastY = -1;
    let raf = 0;
    const onDragOver = (e: DragEvent) => { lastY = e.clientY; };
    const tick = () => {
      if (lastY >= 0) {
        if (lastY < EDGE) {
          window.scrollBy(0, -MAX_SPEED * (1 - lastY / EDGE));
        } else if (lastY > window.innerHeight - EDGE) {
          window.scrollBy(0, MAX_SPEED * (1 - (window.innerHeight - lastY) / EDGE));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("dragover", onDragOver);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      cancelAnimationFrame(raf);
    };
  }, [showHeaderDrop, showItemDrop]);

  React.useEffect(() => {
    reloadOrder();
    loadPositions();
  }, [reloadOrder, loadPositions]);

  return (
    <OrderActions.Provider value={canEdit ? actions : null}>
      <Box>
        {editPlanItem && canEdit && (
          <PlanItemEdit
            planItem={editPlanItem}
            positions={positions}
            onDone={() => {
              setEditPlanItem(null);
              reloadOrder();
            }}
          />
        )}

        <LessonSelector
          open={showAssociateLessonSelector}
          onClose={() => setShowAssociateLessonSelector(false)}
          onSelect={handleAssociateContent}
          returnVenueName={true}
          ministryId={props.plan?.ministryId}
          defaultProviderId={props.plan?.providerId}
        />

        <LessonHeaderSelector
          open={showLessonHeaderSelector}
          onClose={() => setShowLessonHeaderSelector(false)}
          onSelect={handleLessonHeaderSelect}
          providerId={props.plan?.providerId}
          providerPath={contentPath}
          ministryId={props.plan?.ministryId}
        />

        {showLessonTrim && planType && (
          <LessonTrimConfirm
            plan={props.plan}
            planTypeName={planType.name || ""}
            onClose={() => setShowLessonTrim(false)}
            onSaved={(message) => { setShowLessonTrim(false); setInfoMessage(message); props.onPlanTypeUpdate(); }}
          />
        )}

        {showCopyOrder && canEdit && (
          <CopyServiceOrderDialog positions={positions} times={serviceTimes} plans={earlierPlans} onCopy={handleCopyServiceOrder} onClose={() => setShowCopyOrder(false)} />
        )}
        {showSaveTemplate && canEdit && (
          <SaveTemplateDialog plan={props.plan} onClose={() => setShowSaveTemplate(false)} />
        )}

        <Box component="section" aria-labelledby="service-order-heading" data-testid="service-order">
          <RecordHeading id="service-order-heading" label={Locale.label("plans.serviceOrder.orderOfService")}>
            {!scheduleError && totalDuration > 0 && <>
              <Typography variant="body2" color="text.secondary">{schedule.estimated && "~"}{formatTime(totalDuration)}</Typography>
              {finish && <Typography variant="body2">{Locale.label("plans.serviceOrder.endsAt").replace("{time}", finish)}</Typography>}
              {available > 0 && difference !== 0 && <Typography variant="body2" color={difference < 0 ? "error" : "text.secondary"}>
                {(difference < 0 ? Locale.label("plans.serviceOrder.over") : Locale.label("plans.serviceOrder.remaining")).replace("{duration}", formatTime(Math.abs(difference)))}
              </Typography>}
            </>}
            {settingTimes && <Typography variant="body2" color="text.secondary">{Locale.label("plans.serviceOrder.settingTimes") || "Detecting video times..."}</Typography>}
          </RecordHeading>
          {hasAssociatedContent && (
            <VerbRow sx={{ mb: 1 }}>
              <Box component="span" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, color: "text.primary" }} data-testid="linked-lesson">
                <MenuBookIcon aria-hidden sx={{ fontSize: 18, color: "text.secondary" }} />
                {contentName || Locale.label("common.loading", "Loading...")}
              </Box>
              {canEdit && <TextAction small onClick={handleDisassociateContent} data-testid="unlink-lesson-button">{Locale.label("plans.contentProviderAuth.unlink")}</TextAction>}
            </VerbRow>
          )}
          <Stack direction="row" alignItems="center" spacing={2} useFlexGap flexWrap="wrap" sx={{ mb: 2 }}>
            {editContent}
            {canEdit && undo && undo.planId === props.plan.id && <TextAction small disabled={busy} onClick={() => { void saveRows(undo.after, undo.before, true); }}>{Locale.label("plans.serviceOrder.undo")}</TextAction>}
            {serviceTimes.length > 0 && (
              <TextField
                select
                size="small"
                label={Locale.label("plans.serviceOrder.viewingAs")}
                value={selectedServiceTimeId}
                onChange={(e) => setSelectedServiceTimeId(e.target.value)}
                sx={{ minWidth: 180, ml: { sm: "auto" } }}
              >
                {serviceTimes.map((st) => (
                  <MenuItem key={st.id} value={st.id}>
                    {st.displayName} {st.startTime ? `· ${new Date(st.startTime).toLocaleTimeString(DateHelper.locale, { hour: "numeric", minute: "2-digit" })}` : ""}
                  </MenuItem>
                ))}
                <MenuItem value="elapsed">{Locale.label("plans.serviceOrder.runTimes")}</MenuItem>
              </TextField>
            )}
          </Stack>

          {itemsError || scheduleError ? (
            <Alert severity="error" action={<TextAction onClick={reloadOrder}>{Locale.label("common.retry")}</TextAction>}>{Locale.label("common.loadError")}</Alert>
          ) : !loaded ? (
            <Typography variant="body2" color="text.secondary" data-testid="service-order-loading">{Locale.label("common.loading")}</Typography>
          ) : planItems.length === 0 ? (
            showPreviewMode ? (
              <LessonPreview
                lessonItems={previewLessonItems}
                contentName={contentName}
                onCustomize={canEdit ? handleCustomizeLesson : undefined}
                associatedProviderId={props.plan?.providerId}
                associatedContentPath={contentPath}
                ministryId={props.plan?.ministryId}
                mediaLookup={mediaLookup}
              />
            ) : (
              <EmptyState variant="plain" icon={<AlbumIcon />} title={Locale.label("plans.serviceOrder.noItems")} />
            )
          ) : (
            renderPlanItems()
          )}
          {showLessonTrimLink && (
            <VerbRow sx={{ mt: 1 }}>
              <TextAction small onClick={() => setShowLessonTrim(true)} data-testid="lesson-trim-link">
                {fillLabel(Locale.label(planType?.lessonTrim ? "plans.lessonTrim.replaceSaved" : "plans.lessonTrim.useForEvery"), planType?.name || "")}
              </TextAction>
            </VerbRow>
          )}
        </Box>
        <Snackbar open={!!infoMessage} autoHideDuration={8000} onClose={() => setInfoMessage(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
          <Alert severity="success" onClose={() => setInfoMessage(null)} data-testid="lesson-trim-saved">{infoMessage}</Alert>
        </Snackbar>
        <Snackbar
          open={!!errorMessage}
          autoHideDuration={6000}
          onClose={() => setErrorMessage(null)}
          anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        >
          <Alert severity="error" onClose={() => setErrorMessage(null)}>
            {errorMessage}
          </Alert>
        </Snackbar>
      </Box>
    </OrderActions.Provider>
  );
});
