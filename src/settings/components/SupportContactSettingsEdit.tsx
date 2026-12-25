import React, { useState } from "react";
import { Alert, Box, Icon, Stack, TextField, Tooltip, Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { useSettingSave, type SettingEditorProps } from "./useSettingSave";

export const SupportContactSettingsEdit: React.FC<SettingEditorProps> = (props) => {
  const [value, setValue] = useState(props.setting.value || "");
  const error = useSettingSave(props, value);

  return (
    <Box sx={{ mb: 2.5, pb: 2.5, borderBottom: "1px solid", borderColor: "divider", "&:last-child": { borderBottom: "none", mb: 0, pb: 0 } }}>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Stack direction="row" alignItems="center" sx={{ mb: 1.5 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 600 }}>{Locale.label("settings.supportContactSettingsEdit.supportContact")}</Typography>
        <Tooltip arrow title={Locale.label("settings.supportContactSettingsEdit.forceMsg")}>
          <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>
            help_outline
          </Icon>
        </Tooltip>
      </Stack>
      <TextField
        fullWidth
        size="small"
        name="supportContact"
        label={Locale.label("settings.supportContactSettingsEdit.link")}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        helperText={Locale.label("settings.supportContactSettingsEdit.linkHelperText")}
      />
    </Box>
  );
};
