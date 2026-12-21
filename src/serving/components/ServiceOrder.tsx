import { OrderActions, type QuickActions } from "./planItem/QuickEdit";
import { serviceSchedule } from "../plans/serviceSchedule";
import React, { memo, useCallback, useMemo } from "react";
import { Stack, Box, Menu, MenuItem, Snackbar, Alert, TextField, Typography } from "@mui/material";
import { Add as AddIcon, Album as AlbumIcon, MenuBook as MenuBookIcon, ArrowDropDown as ArrowDropDownIcon, FormatListBulleted as FormatListBulletedIcon, MusicNote as MusicNoteIcon } from "@mui/icons-material";
import { EmptyState, RecordHeading, TextAction, VerbRow } from "../../components/ui";
import { type GroupInterface, type TimeInterface, type PositionInterface, type AssignmentInterface } from "@churchapps/helpers";
import { type PlanInterface, type PlanItemInterface, type PlanItemTimeInterface, type PlanTypeInterface, hasPlansEditAccess } from "../../helpers";
import { ApiHelper, ArrayHelper, Locale, type PersonInterface, DateHelper } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { getProvider, type InstructionItem, type IProvider } from "@churchapps/content-providers";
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
import { findThumbnailRecursive, buildProviderMediaLookup, buildSectionLabels, matchProviderMedia, isVideoMedia, getVideoDuration, estimateSeconds, getProviderInstructions, buildPositionLabels, type ProviderMediaInfo, type SectionLabel } from "./planItemUtils";

interface Props {
  plan: PlanInterface;
  onPlanUpdate?: () => void;
}


// Helper to convert InstructionItem to PlanItemInterface
function instructionToPlanItem(item: InstructionItem, providerId?: string, providerPath?: string, pathIndices: number[] = []): PlanItemInterface {
  // Map provider item types to plan item types
  let itemType = item.itemType || "item";
  if (itemType === "section") itemType = "providerSection";
  else if (itemType === "action") itemType = "providerPresentation";
  else if (itemType === "file") itemType = "providerFile";

  // Generate dot-notation path from indices (e.g., [0, 2, 1] -> "0.2.1")
  const contentPath = pathIndices.length > 0 ? pathIndices.join(".") : undefined;

  // Get thumbnail, searching recursively through children if needed
  const thumbnail = findThumbnailRecursive(item);

  return {
    itemType,
    actionType: item.actionType,
    // Falls back to the item id so a TV paired to the plan type can match customized rows (GO! sets no relatedId).
    relatedId: item.relatedId || item.id,
    label: item.label || "",
    description: item.content,
    seconds: item.seconds ?? 0,
    providerId,
    providerPath,
    providerContentPath: contentPath,
    thumbnailUrl: thumbnail,
    children: item.children?.map((child, index) => instructionToPlanItem(child, providerId, providerPath, [...pathIndices, index]))
  };
}

export const ServiceOrder = memo((props: Props) => {
  const [planItems, setPlanItems] = React.useState<PlanItemInterface[]>([]);
  const [loaded, setLoaded] = React.useState(false);
  const hasPlansEdit = hasPlansEditAccess();

  const myMinistriesQuery = useQuery<GroupInterface[]>({
    queryKey: ["/groups/my/ministry", "MembershipApi"],
    enabled: !hasPlansEdit && !!props.plan?.ministryId,
    placeholderData: []
  });

  const isMinistryMember = !hasPlansEdit && !!props.plan?.ministryId && (myMinistriesQuery.data || []).some((g) => g.id === props.plan.ministryId);
  const canEdit = hasPlansEdit || isMinistryMember;
  const [editPlanItem, setEditPlanItem] = React.useState<PlanItemInterface | null>(null);
  const [showHeaderDrop, setShowHeaderDrop] = React.useState(false);
  const [showItemDrop, setShowItemDrop] = React.useState(false);
  const [showAssociateLessonSelector, setShowAssociateLessonSelector] = React.useState(false);
  const [showLessonHeaderSelector, setShowLessonHeaderSelector] = React.useState(false);
  const [addMenuAnchor, setAddMenuAnchor] = React.useState<null | HTMLElement>(null);
  const addMenuButtonRef = React.useRef<HTMLSpanElement>(null);
  const [contentName, setContentName] = React.useState<string>("");
  const [previewLessonItems, setPreviewLessonItems] = React.useState<PlanItemInterface[]>([]);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [serviceTimes, setServiceTimes] = React.useState<TimeInterface[]>([]);
  const [exclusions, setExclusions] = React.useState<PlanItemTimeInterface[]>([]);
  const [selectedServiceTimeId, setSelectedServiceTimeId] = React.useState<string>("");
  const [showSaveTemplate, setShowSaveTemplate] = React.useState(false);
  const [showCopyOrder, setShowCopyOrder] = React.useState(false);
  const [showLessonTrim, setShowLessonTrim] = React.useState(false);
  const [infoMessage, setInfoMessage] = React.useState<string | null>(null);
  const [mediaLookup, setMediaLookup] = React.useState<Record<string, ProviderMediaInfo>>({});
  const [sectionLabels, setSectionLabels] = React.useState<Record<string, SectionLabel>>({});
  const [settingTimes, setSettingTimes] = React.useState(false);
  const [positions, setPositions] = React.useState<PositionInterface[]>([]);
  const [positionLabels, setPositionLabels] = React.useState<Record<string, { text: string; assigned: boolean }>>({});

  // Get the provider dynamically based on plan's providerId
  const provider: IProvider | null = useMemo(() => {
    if (props.plan?.providerId) {
      return getProvider(props.plan.providerId);
    }
    return null;
  }, [props.plan?.providerId]);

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
      const [positionsData, assignmentsData]: [PositionInterface[], AssignmentInterface[]] = await Promise.all([
        ApiHelper.get("/positions/plan/" + props.plan.id, "DoingApi"),
        ApiHelper.get("/assignments/plan/" + props.plan.id, "DoingApi")
      ]);
      const peopleIds = ArrayHelper.getUniqueValues(assignmentsData || [], "personId");
      const people: PersonInterface[] = peopleIds.length > 0 ? await ApiHelper.get("/people/ids?ids=" + peopleIds.join(","), "MembershipApi") : [];
      setPositions(positionsData || []);
      setPositionLabels(buildPositionLabels(positionsData || [], assignmentsData || [], people));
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
      const services = ((times || []) as TimeInterface[]).filter((t) => (t.serviceTimeType ?? "service") === "service");
      services.sort((a, b) => new Date(a.startTime || 0).getTime() - new Date(b.startTime || 0).getTime());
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
      setContentName(selectedContentName || "");
      if (props.onPlanUpdate) props.onPlanUpdate();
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
      setContentName("");
      if (props.onPlanUpdate) props.onPlanUpdate();
    } catch (error) {
      console.error("Error disassociating content:", error);
      setErrorMessage(Locale.label("plans.serviceOrder.disassociateError") || "Failed to unlink lesson");
    }
  }, [props.plan, props.onPlanUpdate]);

  const hasAssociatedContent = !!(props.plan?.providerId && props.plan?.providerPlanId);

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
    loadData();
    loadTimesAndExclusions();
  }, [planItems, props.plan?.id, props.plan?.ministryId, loadData, loadTimesAndExclusions]);

  const planTypeQuery = useQuery<PlanTypeInterface>({
    queryKey: ["/planTypes/" + props.plan?.planTypeId, "DoingApi"],
    enabled: !!props.plan?.planTypeId && hasAssociatedContent && canEdit
  });
  const hasProviderRows = useMemo(() => {
    const walk = (items: PlanItemInterface[]): boolean => items.some((i) => !!i.providerId || walk(i.children || []));
    return walk(planItems);
  }, [planItems]);
  const showLessonTrimLink = canEdit && hasAssociatedContent && hasProviderRows && !!planTypeQuery.data?.id;

  const getContentPath = useCallback((): string | null => {
    if (!hasAssociatedContent) return null;
    return props.plan?.providerPlanId || null;
  }, [hasAssociatedContent, props.plan?.providerPlanId]);

  const showPreviewMode = hasAssociatedContent && planItems.length === 0 && previewLessonItems.length > 0;

  const saveHierarchicalItems = async (items: PlanItemInterface[], parentId?: string, startSort = 0): Promise<void> => {
    if (!items || items.length === 0) return;

    // Prepare top-level items for this batch
    const itemsToSave = items.map((item, index): PlanItemInterface => {
      const cleanItem = { ...item };
      delete cleanItem.id; // Completely remove the id property
      return {
        ...cleanItem,
        planId: props.plan.id,
        parentId,
        sort: startSort + index + 1,
        children: undefined // Remove children for the API call
      };
    });

    // Post the current level items
    const savedItems = await ApiHelper.post("/planItems", itemsToSave, "DoingApi");

    // Process children for each saved item
    for (let i = 0; i < items.length; i++) {
      const children = items[i].children;
      if (children && children.length > 0) {
        const newParentId = savedItems[i]?.id;
        if (newParentId) {
          await saveHierarchicalItems(children, newParentId);
        }
      }
    }
  };

  // Import only sections (not actions/presentations) as editable plan items
  const customizingRef = React.useRef(false);
  const handleCustomizeLesson = useCallback(async (): Promise<number> => {
    if (!hasAssociatedContent || !provider || customizingRef.current) return 0;
    customizingRef.current = true;
    try {
      const contentPath = getContentPath();
      if (!contentPath) return 0;

      const currentProviderId = props.plan?.providerId;
      const instructions = await getProviderInstructions(provider, contentPath, props.plan?.ministryId, currentProviderId);

      if (instructions?.items && instructions.items.length > 0) {
        // Convert InstructionItems to PlanItemInterface with providerId and providerPath
        const converted = instructions.items.map((item, index) => instructionToPlanItem(item, currentProviderId, contentPath, [index]));

        // File-based providers (GO!, Dropbox, ...) send a flat list with no header; wrap it in one
        // named after the lesson so the customized plan still has a section bar to add into.
        const planItemsFromInstructions = converted.some((item) => item.itemType === "header")
          ? converted
          : [{ itemType: "header", label: instructions.name || contentName || props.plan?.providerPlanName || "", children: converted }];

        // Keep top-level headers with their section children, but strip grandchildren (actions)
        const sectionsOnly = planItemsFromInstructions.map((item: PlanItemInterface): PlanItemInterface => ({
          ...item,
          // Keep children (sections) but strip their children (actions)
          children: item.children?.map((section: PlanItemInterface): PlanItemInterface => ({
            ...section,
            children: undefined // Remove actions from sections
          }))
        }));
        await saveHierarchicalItems(sectionsOnly);
        loadData();
        return sectionsOnly.length;
      }
    } catch (error) {
      console.error("Error customizing lesson:", error);
    } finally {
      customizingRef.current = false;
    }
    return 0;
  }, [
    hasAssociatedContent, getContentPath, provider, props.plan?.providerId, props.plan?.ministryId, props.plan?.providerPlanName, contentName, loadData
  ]);

  const addHeader = useCallback(async () => {
    // If in preview mode, first customize (import sections only), then add header
    const imported = showPreviewMode ? await handleCustomizeLesson() : 0;
    setEditPlanItem({ itemType: "header", planId: props.plan.id, sort: (planItems?.length || 0) + imported + 1 });
  }, [props.plan.id, planItems?.length, showPreviewMode, handleCustomizeLesson]);

  const addItem = useCallback(async () => {
    const imported = showPreviewMode ? await handleCustomizeLesson() : 0;
    setEditPlanItem({ itemType: "item", planId: props.plan.id, sort: (planItems?.length || 0) + imported + 1 });
  }, [props.plan.id, planItems?.length, showPreviewMode, handleCustomizeLesson]);

  const addSong = useCallback(async () => {
    const imported = showPreviewMode ? await handleCustomizeLesson() : 0;
    setEditPlanItem({ itemType: "arrangementKey", planId: props.plan.id, sort: (planItems?.length || 0) + imported + 1 });
  }, [props.plan.id, planItems?.length, showPreviewMode, handleCustomizeLesson]);

  const loadContentName = useCallback(async () => {
    if (!hasAssociatedContent) {
      setContentName("");
      return;
    }
    if (props.plan?.providerPlanName) {
      setContentName(props.plan.providerPlanName);
      return;
    }
    if (!provider) return;
    try {
      const contentPath = getContentPath();
      if (!contentPath) return;

      const instructions = await getProviderInstructions(provider, contentPath, props.plan?.ministryId, props.plan?.providerId);
      if (instructions?.name) setContentName(instructions.name);
    } catch (error) {
      console.error("Error loading content name:", error);
    }
  }, [hasAssociatedContent, getContentPath, provider, props.plan?.providerPlanName, props.plan?.ministryId, props.plan?.providerId]);

  // Fetches provider instructions once per load: builds the fresh media lookup (thumbnails)
  // for saved items, and doubles as the preview source when the plan has no items yet.
  const loadPreviewLessonItems = useCallback(async () => {
    if (hasAssociatedContent && provider) {
      try {
        const contentPath = getContentPath();
        if (!contentPath) {
          setPreviewLessonItems([]);
          setMediaLookup({});
          return;
        }

        const currentProviderId = props.plan?.providerId;
        const instructions = await getProviderInstructions(provider, contentPath, props.plan?.ministryId, currentProviderId);

        setMediaLookup(instructions?.items ? buildProviderMediaLookup(instructions.items) : {});
        setSectionLabels(instructions?.items ? buildSectionLabels(instructions.items) : {});

        if (instructions?.items) {
          // Convert InstructionItems to PlanItemInterface for preview with providerId and providerPath
          const planItemsFromInstructions = instructions.items.map((item, index) => instructionToPlanItem(item, currentProviderId, contentPath, [index]));
          setPreviewLessonItems(planItemsFromInstructions);
        } else {
          setPreviewLessonItems([]);
        }
        if (instructions?.name) setContentName(instructions.name);
      } catch (error) {
        console.error("Error loading preview lesson items:", error);
        setPreviewLessonItems([]);
      }
    } else {
      setPreviewLessonItems([]);
      setMediaLookup({});
    }
  }, [hasAssociatedContent, getContentPath, provider, props.plan?.providerId, props.plan?.ministryId]);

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

  const handleAddContent = useCallback(() => {
    // Always show the LessonHeaderSelector - it now supports provider browsing
    setShowLessonHeaderSelector(true);
  }, []);

  // Handle selection from LessonHeaderSelector
  const handleLessonHeaderSelect = useCallback(async (items: PlanItemInterface[]) => {
    if (items.length > 0) {
      await saveHierarchicalItems(items, undefined, planItems.length);
      loadData();
    }
  }, [loadData, planItems.length]);

  const editContent = useMemo(
    () => canEdit && (
      <>
        <VerbRow>
          <TextAction small onClick={addHeader}>{Locale.label("plans.serviceOrder.addSection")}</TextAction>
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
          <MenuItem onClick={() => { setAddMenuAnchor(null); addHeader(); }}>
            <AddIcon sx={{ mr: 1 }} /> {Locale.label("plans.serviceOrder.addSection")}
          </MenuItem>
          <MenuItem onClick={() => { setAddMenuAnchor(null); addItem(); }}>
            <FormatListBulletedIcon sx={{ mr: 1 }} /> {Locale.label("plans.planItem.item")}
          </MenuItem>
          <MenuItem onClick={() => { setAddMenuAnchor(null); addSong(); }}>
            <MusicNoteIcon sx={{ mr: 1 }} /> {Locale.label("plans.planItem.song")}
          </MenuItem>
          <MenuItem onClick={() => { setAddMenuAnchor(null); handleAddContent(); }}>
            <MenuBookIcon sx={{ mr: 1 }} /> {Locale.label("plans.serviceOrder.addFromLesson") || "Add from Lesson"}
          </MenuItem>
        </Menu>
      </>
    ),
    [
      addHeader, addItem, addSong, canEdit, addMenuAnchor, hasAssociatedContent, handleAddContent, earlierPlans.length
    ]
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
    const result: JSX.Element[] = [];
    let cumulativeTime = 0;

    planItems.forEach((pi, index) => {
      const sectionStartTime = cumulativeTime;
      const excluded = schedule.excluded.has(pi.id || "");

      result.push(
        <React.Fragment key={pi.id || `temp-${index}`}>
          {canEdit ? (
            <RowDropZone
              accept={["planItemHeader", "planItem"]}
              onDrop={(item, position) => {
                handleDrop(item, index + (position === "before" ? 0.5 : 1.5));
              }}>
              <DraggableWrapper
                dndType={pi.itemType === "header" ? "planItemHeader" : "planItem"}
                data={pi}
                handleClassName="dragHandle"
                draggingCallback={(isDragging) => {
                  setShowHeaderDrop(isDragging);
                }}>
                <PlanItem
                  planItem={pi} schedule={schedule}
                  setEditPlanItem={setEditPlanItem}
                  showItemDrop={showItemDrop}
                  onDragChange={(dragging) => {
                    setShowItemDrop(dragging);
                  }}
                  onChange={() => {
                    loadData();
                    loadTimesAndExclusions();
                  }}
                  startTime={sectionStartTime}
                  associatedContentPath={hasAssociatedContent ? (getContentPath() ?? undefined) : undefined}
                  associatedProviderId={props.plan?.providerId}
                  ministryId={props.plan?.ministryId}
                  serviceTime={selectedServiceTime}
                  exclusions={exclusions}
                  selectedServiceTimeId={selectedServiceTimeId}
                  excluded={excluded}
                  mediaLookup={mediaLookup}
                  sectionLabels={sectionLabels}
                  positionLabels={positionLabels}
                />
              </DraggableWrapper>
            </RowDropZone>
          ) : (
            <PlanItem
              planItem={pi} schedule={schedule}
              setEditPlanItem={() => { }}
              showItemDrop={false}
              onDragChange={() => { }}
              onChange={() => { }}
              readOnly={true}
              startTime={sectionStartTime}
              associatedContentPath={hasAssociatedContent ? (getContentPath() ?? undefined) : undefined}
              associatedProviderId={props.plan?.providerId}
              ministryId={props.plan?.ministryId}
              serviceTime={selectedServiceTime}
              exclusions={exclusions}
              selectedServiceTimeId={selectedServiceTimeId}
              excluded={excluded}
              mediaLookup={mediaLookup}
              sectionLabels={sectionLabels}
              positionLabels={positionLabels}
            />
          )}
        </React.Fragment>
      );

      cumulativeTime += schedule.seconds.get(pi.id || "") || 0;
    });

    return result;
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
    loadData();
  }, [loadData]);

  React.useEffect(() => {
    loadTimesAndExclusions();
  }, [loadTimesAndExclusions]);

  React.useEffect(() => {
    loadPositions();
  }, [loadPositions]);

  React.useEffect(() => {
    loadContentName();
  }, [loadContentName]);

  // Load preview lesson items when plan has associated lesson but no plan items
  React.useEffect(() => {
    loadPreviewLessonItems();
  }, [loadPreviewLessonItems]);

  return (
    <OrderActions.Provider value={canEdit ? actions : null}>
      <Box>
        {editPlanItem && canEdit && (
          <PlanItemEdit
            planItem={editPlanItem}
            positions={positions}
            onDone={() => {
              setEditPlanItem(null);
              loadData();
              loadTimesAndExclusions();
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
          providerPath={getContentPath() || undefined}
          ministryId={props.plan?.ministryId}
        />

        {showLessonTrim && planTypeQuery.data && (
          <LessonTrimConfirm
            plan={props.plan}
            planTypeName={planTypeQuery.data.name || ""}
            onClose={() => setShowLessonTrim(false)}
            onSaved={(message) => { setShowLessonTrim(false); setInfoMessage(message); planTypeQuery.refetch(); }}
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
            <Alert severity="error" action={<TextAction onClick={() => { loadData(); loadTimesAndExclusions(); }}>{Locale.label("common.retry")}</TextAction>}>{Locale.label("common.loadError")}</Alert>
          ) : !loaded ? (
            <Typography variant="body2" color="text.secondary" data-testid="service-order-loading">{Locale.label("common.loading")}</Typography>
          ) : planItems.length === 0 ? (
            showPreviewMode ? (
              <LessonPreview
                lessonItems={previewLessonItems}
                contentName={contentName}
                onCustomize={canEdit ? handleCustomizeLesson : undefined}
                associatedProviderId={props.plan?.providerId}
                associatedContentPath={getContentPath() || undefined}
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
                {fillLabel(Locale.label(planTypeQuery.data?.lessonTrim ? "plans.lessonTrim.replaceSaved" : "plans.lessonTrim.useForEvery"), planTypeQuery.data?.name || "")}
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
