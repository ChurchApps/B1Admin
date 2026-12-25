import { FormControl, InputLabel, MenuItem, Select } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import type { CopyMode } from "../plans/lessonSchedule";

interface Props {
  value: CopyMode;
  onChange: (mode: CopyMode) => void;
  disabled?: boolean;
  testId?: string;
  name?: string;
}

export function CopyModeSelect({ value, onChange, disabled, testId, name }: Props) {
  const label = Locale.label("plans.planEdit.copyPrevious") || "Copy from previous plan";
  return (
    <FormControl fullWidth>
      <InputLabel id={name}>{label}{name && ":"}</InputLabel>
      <Select
        name={name}
        labelId={name}
        inputProps={name ? undefined : { "aria-label": label }}
        label={label}
        value={value}
        onChange={(event) => onChange(event.target.value as CopyMode)}
        disabled={disabled}
        data-testid={testId}
      >
        <MenuItem value="none">{Locale.label("plans.planEdit.copyNothing") || "Nothing"}</MenuItem>
        <MenuItem value="positions">{Locale.label("plans.planEdit.copyPositions") || "Positions Only"}</MenuItem>
        <MenuItem value="all">{Locale.label("plans.planEdit.copyAll") || "Positions and Assignments"}</MenuItem>
      </Select>
    </FormControl>
  );
}
