import React, { useCallback, memo } from "react";
import { Box, Typography, Stack, Link, Menu, MenuItem, ListItemIcon, ListItemText, Table, TableBody, TableCell, TableHead, TableRow, TableSortLabel } from "@mui/material";
import { PillTabs, Surface, TextAction, VerbRow, srOnlySx, tableScrollSx } from "../../components/ui";
import { CalendarMonth as CalendarIcon, ContentCopyOutlined as TemplatesIcon, MenuBook as MenuBookIcon, DateRange as DateRangeIcon, WarningAmber as WarningIcon } from "@mui/icons-material";
import { Link as RouterLink } from "react-router-dom";
import { type GroupInterface } from "@churchapps/helpers";
import { type PlanInterface, hasPlansEditAccess } from "../../helpers";
import { ArrayHelper, DateHelper, Locale, Loading } from "@churchapps/apphelper";
import { PlanEdit } from "./PlanEdit";
import { PlanTemplateManager } from "./PlanTemplateManager";
import { LessonScheduleEdit } from "./LessonScheduleEdit";
import { BulkLessonSchedule } from "./BulkLessonSchedule";
import { ApplyYearPlan } from "./ApplyYearPlan";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "../../queryClient";
import { useSortableData } from "../../hooks/useSortableData";
import { CustomCell, TableColumnsButton, useTableCustomization } from "../../customizations";

const toolLinkSx = { display: "inline-flex", alignItems: "center", gap: 0.5, "& .MuiSvgIcon-root": { fontSize: 18 } };
const planId = (p: PlanInterface) => p.id;

interface Props {
  ministry: GroupInterface;
  planTypeId?: string;
  addRequest?: number;
}

export const PlanList = memo((props: Props) => {
  const [plan, setPlan] = React.useState<PlanInterface | null>(null);
  const [showPast, setShowPast] = React.useState(false);
  const [showLessonSchedule, setShowLessonSchedule] = React.useState(false);
  const [showBulkSchedule, setShowBulkSchedule] = React.useState(false);
  const [showApplyYearPlan, setShowApplyYearPlan] = React.useState(false);
  const [showTemplates, setShowTemplates] = React.useState(false);
  const [lessonMenuAnchor, setLessonMenuAnchor] = React.useState<null | HTMLElement>(null);
  const lessonAnchorRef = React.useRef<HTMLSpanElement>(null);
  const hasPlansEdit = hasPlansEditAccess();

  const myMinistriesQuery = useQuery<GroupInterface[]>({
    queryKey: ["/groups/my/ministry", "MembershipApi"],
    enabled: !hasPlansEdit,
    placeholderData: []
  });

  const isMinistryMember = !hasPlansEdit && (myMinistriesQuery.data || []).some((g) => g.id === props.ministry.id);
  const canEdit = hasPlansEdit || isMinistryMember;

  const plansQuery = useQuery<PlanInterface[]>({
    queryKey: props.planTypeId ? [`/plans/types/${props.planTypeId}`, "DoingApi"] : ["/plans", "DoingApi"],
    placeholderData: []
  });

  const allPlans = React.useMemo(() => {
    // When planTypeId is provided, the API already returns filtered data
    if (props.planTypeId) return plansQuery.data || [];
    // When no planTypeId, filter by ministry only
    return ArrayHelper.getAll(plansQuery.data || [], "ministryId", props.ministry.id);
  }, [plansQuery.data, props.ministry.id, props.planTypeId]);

  const upcomingPlans = React.useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const isUpcoming = (p: PlanInterface) => {
      if (!p.serviceDate) return true;
      const d = DateHelper.toDate(p.serviceDate);
      d.setHours(0, 0, 0, 0);
      return d >= today;
    };
    // The API returns newest first; upcoming weeks read soonest first, undated plans last.
    const time = (p: PlanInterface) => p.serviceDate ? DateHelper.toDate(p.serviceDate).getTime() : Number.MAX_SAFE_INTEGER;
    return allPlans.filter(isUpcoming).sort((a, b) => time(a) - time(b));
  }, [allPlans]);

  // Past keeps the API order (newest first).
  const plans = React.useMemo(() => (showPast ? allPlans.filter((p) => !upcomingPlans.includes(p)) : upcomingPlans), [allPlans, upcomingPlans, showPast]);

  // Church column customization ("plans.list"); with none, the columns are exactly these built-ins in this order.
  const tc = useTableCustomization({
    tableId: "plans.list",
    builtInColumns: [
      { id: "name", label: Locale.label("common.name"), bind: "plan.name" },
      { id: "serviceDate", label: Locale.label("plans.planList.serviceDate", "Service date"), bind: "plan.serviceDate" },
      { id: "serviceOrder", label: Locale.label("plans.planList.serviceOrder"), bind: "plan.serviceOrder" },
      ...(canEdit ? [{ id: "actions", label: "" }] : [])
    ],
    rows: plans,
    getRowId: planId
  });
  // Only custom columns sort; built-in order stays upcoming soonest first / past newest first.
  const { sorted, sortBy, sortDirection, handleSort } = useSortableData<PlanInterface>(plans, tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", tc.comparators);

  const addPlan = useCallback(() => {
    const lastSunday = DateHelper.getLastSunday();
    // Create a new date using local year/month/day to avoid timezone issues
    const date = new Date(lastSunday.getFullYear(), lastSunday.getMonth(), lastSunday.getDate() + 7, 12, 0, 0);
    const name = DateHelper.prettyDate(date);
    setPlan({
      ministryId: props.ministry.id,
      planTypeId: props.planTypeId,
      serviceDate: date,
      name,
      serviceOrder: true
    });
  }, [props.ministry.id, props.planTypeId]);

  React.useEffect(() => { if (props.addRequest && canEdit) addPlan(); }, [props.addRequest]);

  const handleUpdated = useCallback(() => {
    setPlan(null);
    setShowLessonSchedule(false);
    setShowBulkSchedule(false);
    setShowApplyYearPlan(false);
    plansQuery.refetch();
    // Invalidate both the specific plan type query and the general plans query
    if (props.planTypeId) {
      queryClient.invalidateQueries({ queryKey: [`/plans/types/${props.planTypeId}`, "DoingApi"] });
    }
    queryClient.invalidateQueries({ queryKey: ["/plans", "DoingApi"] });
  }, [plansQuery, props.planTypeId]);

  const handleScheduleLesson = useCallback(() => {
    setShowLessonSchedule(true);
  }, []);


  if (showBulkSchedule && canEdit) {
    return (
      <BulkLessonSchedule
        ministryId={props.ministry.id || ""}
        planTypeId={props.planTypeId}
        plans={allPlans}
        onSave={handleUpdated}
        onCancel={() => setShowBulkSchedule(false)}
      />
    );
  }

  if (showApplyYearPlan && canEdit) {
    return (
      <ApplyYearPlan
        ministryId={props.ministry.id || ""}
        planTypeId={props.planTypeId}
        plans={allPlans}
        onSave={handleUpdated}
        onCancel={() => setShowApplyYearPlan(false)}
      />
    );
  }

  if (showLessonSchedule && canEdit) {
    return (
      <LessonScheduleEdit
        ministryId={props.ministry.id || ""}
        planTypeId={props.planTypeId}
        plans={allPlans}
        onSave={handleUpdated}
        onCancel={() => setShowLessonSchedule(false)}
      />
    );
  }

  if (plan && canEdit) {
    return <PlanEdit plan={plan} plans={allPlans} updatedFunction={handleUpdated} />;
  }

  if (plansQuery.isLoading) {
    return <Loading />;
  }

  const lessonMenu = (
    <Menu anchorEl={lessonMenuAnchor} open={Boolean(lessonMenuAnchor)} onClose={() => setLessonMenuAnchor(null)}>
      <MenuItem onClick={() => { setLessonMenuAnchor(null); handleScheduleLesson(); }}>
        <ListItemIcon><MenuBookIcon fontSize="small" /></ListItemIcon>
        <ListItemText>{Locale.label("plans.planList.scheduleLesson", "Schedule Lesson")}</ListItemText>
      </MenuItem>
      <MenuItem onClick={() => { setLessonMenuAnchor(null); setShowBulkSchedule(true); }}>
        <ListItemIcon><DateRangeIcon fontSize="small" /></ListItemIcon>
        <ListItemText>{Locale.label("plans.planList.bulkSchedule", "Bulk Schedule")}</ListItemText>
      </MenuItem>
      <MenuItem onClick={() => { setLessonMenuAnchor(null); setShowApplyYearPlan(true); }} data-testid="apply-year-plan-menu">
        <ListItemIcon><CalendarIcon fontSize="small" /></ListItemIcon>
        <ListItemText>{Locale.label("plans.planList.applyYearPlan", "Apply Year Plan")}</ListItemText>
      </MenuItem>
    </Menu>
  );

  const scheduleLessonVerb = (
    <Box component="span" ref={lessonAnchorRef}>
      <TextAction onClick={() => setLessonMenuAnchor(lessonAnchorRef.current)} data-testid="schedule-lesson-button">
        <Box component="span" sx={toolLinkSx}><MenuBookIcon />{Locale.label("plans.planList.scheduleLesson", "Schedule Lesson")}</Box>
      </TextAction>
    </Box>
  );

  const builtInCell = (id: string, p: PlanInterface): React.ReactNode => {
    switch (id) {
      case "name":
        return (
          <TableCell>
            <Link component={RouterLink} to={`/serving/plans/${p.id}`} underline="hover" sx={{ fontWeight: 600 }}>
              {p.name}
            </Link>
            {p.lessonTrimWarning && (
              <Box sx={{ display: "flex", alignItems: "flex-start", gap: 0.5, mt: 0.5, color: "warning.dark" }} data-testid="plan-lesson-trim-warning">
                <WarningIcon aria-label={Locale.label("plans.planList.lessonTrimWarning")} sx={{ fontSize: 16, mt: "2px" }} />
                <Typography variant="body2">{p.lessonTrimWarning}</Typography>
              </Box>
            )}
          </TableCell>
        );
      case "serviceDate":
        return <TableCell sx={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{p.serviceDate ? DateHelper.prettyDate(DateHelper.toDate(p.serviceDate)) : ""}</TableCell>;
      case "serviceOrder":
        return <TableCell sx={{ color: "text.secondary" }}>{p.serviceOrder ? Locale.label("common.yes", "Yes") : Locale.label("common.no", "No")}</TableCell>;
      case "actions":
        return (
          <TableCell align="right">
            <TextAction small onClick={() => setPlan(p)} aria-label={Locale.label("common.edit")}>{Locale.label("common.edit")}</TextAction>
          </TableCell>
        );
      default:
        return <TableCell />;
    }
  };

  const columnsButton = tc.active && (
    <TableColumnsButton tableId="plans.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} />
  );

  if (allPlans.length === 0) {
    return (
      <Surface>
        <Stack direction="row" spacing={2} alignItems="center" justifyContent="space-between" useFlexGap flexWrap="wrap" sx={{ mb: 1 }}>
          <Typography variant="h3" component="h2">{Locale.label("plans.planList.plans")}</Typography>
        </Stack>
        <Typography color="text.secondary">{Locale.label("plans.planList.noPlans")}</Typography>
        {canEdit && <VerbRow sx={{ mt: 1 }}>{scheduleLessonVerb}</VerbRow>}
        {lessonMenu}
      </Surface>
    );
  }

  const verbs = (
    <VerbRow plain>
      {scheduleLessonVerb}
      <TextAction onClick={() => setShowTemplates(true)} data-testid="plan-templates-button">
        <Box component="span" sx={toolLinkSx}><TemplatesIcon />{Locale.label("plans.templates.button", "Templates")}</Box>
      </TextAction>
    </VerbRow>
  );

  return (
    <Surface>
      <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems={{ xs: "flex-start", sm: "center" }} justifyContent="space-between" sx={{ mb: 2 }}>
        <Typography variant="h3" component="h2">{Locale.label("plans.planList.plans")}</Typography>
        {columnsButton
          ? <Stack direction="row" spacing={1} alignItems="center">{canEdit && verbs}{columnsButton}</Stack>
          : canEdit && verbs}
      </Stack>
      <PillTabs
        aria-label={Locale.label("plans.planList.plans")}
        value={showPast ? "past" : "upcoming"}
        onChange={(v) => setShowPast(v === "past")}
        options={[
          { value: "upcoming", label: Locale.label("plans.planList.upcoming", "Upcoming"), "data-testid": "plans-upcoming-pill" },
          { value: "past", label: Locale.label("plans.planList.past", "Past"), "data-testid": "plans-past-pill" }
        ]}
        sx={{ mb: 2 }}
      />

      {plans.length === 0 ? (
        <Typography color="text.secondary">
          {showPast
            ? Locale.label("plans.planList.noPastPlans", "No past plans yet.")
            : Locale.label("plans.planList.noUpcomingHint", "Nothing is scheduled from today on. Choose \"Past\" to see earlier plans.")}
        </Typography>
      ) : (
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("plans.planList.plans")} tabIndex={0}>
          <Table>
            <TableHead>
              <TableRow>
                {tc.columns.map((c) => {
                  if (c.builtIn) {
                    const label = tc.relabeledIds.has(c.id) ? c.label : undefined;
                    switch (c.id) {
                      case "name": return <TableCell key={c.id}>{label ?? Locale.label("common.name")}</TableCell>;
                      case "serviceDate": return <TableCell key={c.id}>{label ?? Locale.label("plans.planList.serviceDate", "Service date")}</TableCell>;
                      case "serviceOrder": return <TableCell key={c.id}>{label ?? Locale.label("plans.planList.serviceOrder")}</TableCell>;
                      case "actions": return <TableCell key={c.id} align="right"><Box component="span" sx={srOnlySx}>{Locale.label("plans.servingPage.actions", "Actions")}</Box></TableCell>;
                      default: return <TableCell key={c.id}>{c.label}</TableCell>;
                    }
                  }
                  return (
                    <TableCell key={c.id} align={c.align} sx={{ minWidth: c.width }} sortDirection={sortBy === c.id ? sortDirection : false}>
                      {c.sortable !== false
                        ? <TableSortLabel active={sortBy === c.id} direction={sortBy === c.id ? sortDirection : "asc"} onClick={() => handleSort(c.id)}>{c.label}</TableSortLabel>
                        : c.label}
                    </TableCell>
                  );
                })}
                {tc.rowActions.length > 0 && <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {sorted.map((p) => (
                <TableRow key={p.id}>
                  {tc.columns.map((c) => (c.builtIn
                    ? <React.Fragment key={c.id}>{builtInCell(c.id, p)}</React.Fragment>
                    : <CustomCell key={c.id} tc={tc} row={p} col={c} />))}
                  {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(p)}</TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}

      {lessonMenu}

      {showTemplates && canEdit && (
        <PlanTemplateManager ministryId={props.ministry.id || ""} plans={allPlans} upcomingPlans={upcomingPlans} onClose={() => setShowTemplates(false)} />
      )}
    </Surface>
  );
});
