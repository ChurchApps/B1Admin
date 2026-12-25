import { useState } from "react";
import { Alert, Box, Stack, Switch, Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { useSettingSave, type SettingEditorProps } from "./useSettingSave";

interface Props extends SettingEditorProps {
  help: string;
  label: string;
  testId: string;
}

const BooleanSettingEdit = (props: Props) => {
  const [enabled, setEnabled] = useState(props.setting.value === "true");
  const error = useSettingSave(props, enabled ? "true" : null);

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.7 }}>
        {props.help}
      </Typography>
      <Stack direction="row" alignItems="center">
        <Switch checked={enabled} onChange={(e) => setEnabled(e.target.checked)} data-testid={props.testId} />
        <Typography variant="body2" sx={{ ml: 1, color: "text.secondary" }}>{props.label}</Typography>
      </Stack>
    </Box>
  );
};

export const GivingPrivacySettingsEdit = (props: SettingEditorProps) => (
  <BooleanSettingEdit
    {...props}
    help={Locale.label("settings.givingPrivacySettingsEdit.help")}
    label={Locale.label("settings.givingPrivacySettingsEdit.hide")}
    testId="giving-privacy-hide-switch"
  />
);

export const VolunteerSignupSettingsEdit = (props: SettingEditorProps) => (
  <BooleanSettingEdit
    {...props}
    help={Locale.label("settings.volunteerSignupSettingsEdit.help")}
    label={Locale.label("settings.volunteerSignupSettingsEdit.nextOnly")}
    testId="volunteer-signup-next-only-switch"
  />
);
