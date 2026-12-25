import { ScrollableTable } from "../../components/ui/ScrollableTable";
import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Box, Typography, Stack, FormControl, InputLabel,
  Select, MenuItem, TableHead, TableRow, TableCell, TableBody,
  Checkbox, LinearProgress, Alert
} from "@mui/material";
import { DateHelper, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { type ContentFolder } from "@churchapps/content-providers";
import { type PlanInterface } from "../../helpers";
import { browseServingProvider } from "../servingProviders";
import { ScheduledLessonField, type LessonSelection } from "./ScheduledLessonField";
import { AppDatePicker } from "../../components";
import { getLatestPlan } from "../plans/planNavigation";
import { nextServiceDate, saveLessonPlan, type CopyMode } from "../plans/lessonSchedule";
import { CopyModeSelect } from "./CopyModeSelect";

interface Props {
  ministryId: string;
  planTypeId?: string;
  plans: PlanInterface[];
  onSave: () => void;
  onCancel: () => void;
}

interface ScheduleEntry {
  lesson: ContentFolder;
  venue: ContentFolder | null;
  venueMismatch: boolean; // true when the lesson didn't have the user's chosen venue and we substituted another
  included: boolean;
}

export const BulkLessonSchedule: React.FC<Props> = (props) => {
  const [startDate, setStartDate] = useState(nextServiceDate);
  const [intervalDays, setIntervalDays] = useState<number>(7);
  const [copyMode, setCopyMode] = useState<CopyMode>("all");
  const [entries, setEntries] = useState<ScheduleEntry[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [lesson, setLesson] = useState<LessonSelection>();
  const { venueName = "", contentPath = "", providerId = "" } = lesson || {};
  const hasVenueLevel = providerId === "lessonschurch";

  const previousPlan = useMemo(() => getLatestPlan(props.plans?.filter((p) => p.providerPlanId && p.providerId)), [props.plans]);

  // Use the proxy for built-in providers and client-side execution for church custom providers.
  const browseAt = useCallback(async (path: string, provId: string): Promise<ContentFolder[]> => {
    const items = await browseServingProvider(provId, path || null, props.ministryId);
    return items.filter((item): item is ContentFolder => item.type === "folder");
  }, [props.ministryId]);

  useEffect(() => {
    if (!contentPath || !providerId) return;
    let cancelled = false;

    const loadSeries = async () => {
      setLoadingEntries(true);
      setEntries([]);
      setError(null);

      const segments = contentPath.replace(/^\//, "").split("/").filter(Boolean);
      // Lessons.church selects a venue under a lesson; every other provider's leaf is the lesson itself.
      const lessonDepth = hasVenueLevel ? segments.length - 1 : segments.length;
      if (lessonDepth < 2) {
        setError(Locale.label("plans.bulkLessonSchedule.pathNotSupported"));
        setLoadingEntries(false);
        return;
      }

      try {
        const studyLevelPath = "/" + segments.slice(0, lessonDepth - 1).join("/");
        const selectedLessonId = segments[lessonDepth - 1];

        const allLessons = await browseAt(studyLevelPath, providerId);
        if (cancelled) return;

        const selectedIndex = allLessons.findIndex(l => {
          const s = l.path.replace(/^\//, "").split("/").filter(Boolean);
          return s[s.length - 1] === selectedLessonId;
        });
        const remaining = selectedIndex >= 0 ? allLessons.slice(selectedIndex) : allLessons;

        if (remaining.length === 0) {
          setError(Locale.label("plans.bulkLessonSchedule.noLessonsInSeries"));
          setLoadingEntries(false);
          return;
        }

        const newEntries: ScheduleEntry[] = await Promise.all(
          remaining.map(async (lesson) => {
            if (!hasVenueLevel) return { lesson, venue: lesson, venueMismatch: false, included: true };
            const venues = await browseAt(lesson.path, providerId).catch(() => []);
            const exact = venues.find((v) => v.title === venueName);
            const venue = exact || venues[0] || null;
            return { lesson, venue, venueMismatch: !!venue && !exact && !!venueName, included: true };
          })
        );

        if (!cancelled) setEntries(newEntries);
      } catch (err) {
        if (cancelled) return;
        console.error("Error loading bulk schedule data:", err);
        setError(Locale.label("plans.bulkLessonSchedule.loadFailed"));
      } finally {
        if (!cancelled) setLoadingEntries(false);
      }
    };

    loadSeries();
    return () => { cancelled = true; };
  }, [contentPath, providerId, venueName, hasVenueLevel, browseAt]);

  const dateForEntry = (index: number) => {
    const date = new Date(startDate);
    date.setDate(date.getDate() + index * intervalDays);
    return date;
  };

  const toggleEntry = (index: number) => {
    setEntries(prev => prev.map((e, i) => i === index ? { ...e, included: !e.included } : e));
  };

  const toSchedule = entries.flatMap((entry, index) =>
    entry.included && entry.venue ? [{ entry, index, venue: entry.venue }] : []);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setSaveProgress(0);

    const created = new Set<ScheduleEntry>();
    try {
      // Chain each new plan from the prior one to keep diffs small.
      let copySourceId: string | undefined = previousPlan?.id;
      for (let i = 0; i < toSchedule.length; i++) {
        const { entry, index, venue } = toSchedule[i];
        const saved = await saveLessonPlan(props, dateForEntry(index), {
          title: entry.lesson.title,
          providerId,
          path: venue.path,
          venueId: venue.id
        }, copyMode, copySourceId);
        if (copySourceId && saved?.id) copySourceId = saved.id;
        created.add(entry);

        setSaveProgress(Math.round(((i + 1) / toSchedule.length) * 100));
      }
      props.onSave();
    } catch (err) {
      console.error("Error creating bulk plans:", err);
      setError(Locale.label("plans.bulkLessonSchedule.savingFailed"));
      setEntries(prev => prev.map(e => (created.has(e) ? { ...e, included: false } : e)));
      setSaving(false);
    }
  };

  return (
    <FormCard
      title={Locale.label("plans.bulkLessonSchedule.title") || "Bulk Schedule Lessons"}
      icon="calendar_month"
      onSave={handleSave}
      onCancel={props.onCancel}
      disabled={saving}
      saveText={saving ? `${Locale.label("plans.bulkLessonSchedule.schedulingProgress")} ${saveProgress}%` : undefined}
    >
      {saving && <LinearProgress variant="determinate" value={saveProgress} sx={{ mb: 2 }} />}
      {error && <Alert severity="info" sx={{ mb: 2 }}>{error}</Alert>}

      <Stack spacing={2}>
        <ScheduledLessonField
          label={Locale.label("plans.bulkLessonSchedule.startingLesson") || "Starting Lesson"}
          previousPlan={previousPlan}
          ministryId={props.ministryId}
          value={lesson}
          onChange={setLesson}
          disabled={saving}
        />

        <AppDatePicker
          fullWidth
          label={Locale.label("plans.bulkLessonSchedule.startDate") || "Start Date"}
          value={DateHelper.formatHtml5Date(startDate)}
          onChange={(e) => setStartDate(DateHelper.toDate(e.target.value))}
          disabled={saving}
        />

        <FormControl fullWidth>
          <InputLabel>{Locale.label("plans.bulkLessonSchedule.interval") || "Interval"}</InputLabel>
          <Select inputProps={{ "aria-label": Locale.label("plans.bulkLessonSchedule.interval") || "Interval" }}
            label={Locale.label("plans.bulkLessonSchedule.interval") || "Interval"}
            value={intervalDays}
            onChange={(e) => setIntervalDays(Number(e.target.value))}
            disabled={saving}
          >
            <MenuItem value={7}>{Locale.label("plans.bulkLessonSchedule.weekly") || "Weekly"}</MenuItem>
            <MenuItem value={14}>{Locale.label("plans.bulkLessonSchedule.biWeekly") || "Bi-Weekly"}</MenuItem>
          </Select>
        </FormControl>

        {previousPlan && (
          <CopyModeSelect value={copyMode} onChange={setCopyMode} disabled={saving} />
        )}

        {loadingEntries && (
          <Box sx={{ py: 2, textAlign: "center" }}>
            <LinearProgress />
            <Typography sx={{ mt: 1 }} variant="body2" color="text.secondary">{Locale.label("plans.bulkLessonSchedule.loadingSeries")}</Typography>
          </Box>
        )}

        {entries.length > 0 && (
          <>
            <Typography variant="subtitle2" color="text.secondary">
              {toSchedule.length} {Locale.label("plans.bulkLessonSchedule.lessonsToSchedule") || "lessons to schedule"}
            </Typography>
            {entries.some(e => e.venueMismatch) && (
              <Alert severity="warning">
                {Locale.label("plans.bulkLessonSchedule.venueMismatch")
                  || `Some lessons don't have a "${venueName}" venue — a substitute is shown below. Review before scheduling.`}
              </Alert>
            )}

            <ScrollableTable label={Locale.label("plans.bulkLessonSchedule.title")} size="small">
              <TableHead>
                <TableRow>
                  <TableCell padding="checkbox"><span className="sr-only">{Locale.label("common.select")}</span></TableCell>
                  <TableCell>{Locale.label("plans.bulkLessonSchedule.date") || "Date"}</TableCell>
                  <TableCell>{Locale.label("plans.bulkLessonSchedule.lesson") || "Lesson"}</TableCell>
                  {hasVenueLevel && <TableCell>{Locale.label("plans.bulkLessonSchedule.venue") || "Venue"}</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {entries.map((entry, i) => (
                  <TableRow key={i} sx={{ opacity: entry.included ? 1 : 0.5 }}>
                    <TableCell padding="checkbox">
                      <Checkbox
                        checked={entry.included}
                        onChange={() => toggleEntry(i)}
                        disabled={saving || !entry.venue}
                      />
                    </TableCell>
                    <TableCell>{DateHelper.prettyDate(dateForEntry(i))}</TableCell>
                    <TableCell>{entry.lesson.title}</TableCell>
                    {hasVenueLevel && <TableCell>
                      <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
                        {entry.venue?.title || "—"}
                        {entry.venueMismatch && (
                          <Typography variant="caption" color="warning.main" sx={{ fontWeight: 500 }}>
                            ({Locale.label("plans.bulkLessonSchedule.substituted") || "substituted"})
                          </Typography>
                        )}
                      </Box>
                    </TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </ScrollableTable>
          </>
        )}
      </Stack>
    </FormCard>
  );
};
