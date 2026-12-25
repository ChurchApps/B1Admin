import { useState } from "react";
import { Box, Button, Typography } from "@mui/material";
import { MenuBook as MenuBookIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import type { PlanInterface } from "../../helpers";
import { LessonSelector } from "./LessonSelector";

export interface LessonSelection {
  venueId: string;
  venueName: string;
  lessonName: string;
  contentPath: string;
  providerId: string;
}

interface Props {
  label: string;
  ministryId: string;
  previousPlan: PlanInterface | null;
  value?: LessonSelection;
  onChange: (lesson: LessonSelection) => void;
  disabled?: boolean;
}

export function ScheduledLessonField({ label, ministryId, previousPlan, value, onChange, disabled }: Props) {
  const [open, setOpen] = useState(false);

  return (
    <Box>
      <Typography variant="body2" sx={{ mb: 1 }}>{label}</Typography>
      {value?.venueId ? (
        <Box sx={{ p: 2, border: 1, borderColor: "primary.main", borderRadius: 1, bgcolor: "action.hover", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <MenuBookIcon color="primary" />
            <Typography variant="subtitle1">{value.venueName || value.venueId}</Typography>
          </Box>
          <Button size="small" onClick={() => setOpen(true)} disabled={disabled}>
            {Locale.label("common.change") || "Change"}
          </Button>
        </Box>
      ) : (
        <Button variant="outlined" fullWidth onClick={() => setOpen(true)} startIcon={<MenuBookIcon />} disabled={disabled} sx={{ py: 2 }}>
          {Locale.label("plans.lessonScheduleEdit.selectLesson") || "Select Lesson"}
        </Button>
      )}
      <LessonSelector
        open={open}
        onClose={() => setOpen(false)}
        onSelect={(venueId, venueName = "", contentPath = "", providerId = "", lessonName = "") => {
          onChange({ venueId, venueName, contentPath, providerId, lessonName });
        }}
        returnVenueName
        ministryId={ministryId}
        initialNavigationPath={previousPlan?.providerPlanId}
        initialProviderId={previousPlan?.providerId}
        previousVenueName={previousPlan?.providerPlanName}
      />
    </Box>
  );
}
