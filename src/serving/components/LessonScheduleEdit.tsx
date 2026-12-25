import React, { useState } from "react";
import { Box } from "@mui/material";
import { DateHelper, ErrorMessages, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import { type PlanInterface } from "../../helpers";
import { ScheduledLessonField, type LessonSelection } from "./ScheduledLessonField";
import { AppDatePicker } from "../../components";
import { getLatestPlan } from "../plans/planNavigation";
import { nextServiceDate, saveLessonPlan, type CopyMode } from "../plans/lessonSchedule";
import { CopyModeSelect } from "./CopyModeSelect";

interface Props {
  ministryId: string;
  planTypeId?: string;
  plans?: PlanInterface[];
  onSave: (plan: PlanInterface) => void;
  onCancel: () => void;
}

export const LessonScheduleEdit: React.FC<Props> = (props) => {
  const [scheduledDate, setScheduledDate] = useState(nextServiceDate);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [copyMode, setCopyMode] = useState<CopyMode>("all");

  const [lesson, setLesson] = useState<LessonSelection>();
  const previousPlan = React.useMemo(() => getLatestPlan(props.plans, { serviceDate: scheduledDate }), [props.plans, scheduledDate]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrors([]);
    setScheduledDate(DateHelper.toDate(e.target.value));
  };

  const handleSave = async () => {
    if (saving) return;
    const errors: string[] = [];
    if (!scheduledDate) errors.push(Locale.label("plans.lessonScheduleEdit.dateRequired") || "Please select a date");
    if (!lesson?.venueId) errors.push(Locale.label("plans.lessonScheduleEdit.venueRequired") || "Please select a lesson venue");
    setErrors(errors);
    if (!scheduledDate || !lesson?.venueId) return;

    setSaving(true);
    try {
      const saved = await saveLessonPlan(props, scheduledDate, {
        title: lesson.lessonName || lesson.venueName || Locale.label("plans.lessonScheduleEdit.fallbackLesson"),
        providerId: lesson.providerId,
        path: lesson.contentPath || lesson.venueId,
        venueId: lesson.venueId
      }, copyMode, previousPlan?.id);
      if (saved) props.onSave(saved);
    } catch {
      setErrors([Locale.label("common.saveError")]);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ErrorMessages errors={errors} />
      <FormCard
        title={Locale.label("plans.lessonScheduleEdit.scheduleLesson") || "Schedule Lesson"}
        icon="menu_book"
        onSave={handleSave}
        onCancel={props.onCancel}
        isSubmitting={saving}
        disabled={saving}
      >
        <AppDatePicker
          fullWidth
          label={Locale.label("plans.lessonScheduleEdit.scheduledDate") || "Scheduled Date"}
          value={DateHelper.formatHtml5Date(scheduledDate)}
          onChange={handleDateChange}
          data-testid="scheduled-date-input"
          aria-label={Locale.label("plans.lessonScheduleEdit.scheduledDateAria")}
        />

        <Box sx={{ mt: 2 }}>
          <ScheduledLessonField
            label={Locale.label("plans.lessonSelector.lesson") || "Lesson"}
            previousPlan={previousPlan}
            ministryId={props.ministryId}
            value={lesson}
            onChange={setLesson}
          />
        </Box>
        {previousPlan && (
          <Box sx={{ mt: 2 }}>
            <CopyModeSelect value={copyMode} onChange={setCopyMode} testId="copy-mode-select" />
          </Box>
        )}
      </FormCard>
    </>
  );
};
