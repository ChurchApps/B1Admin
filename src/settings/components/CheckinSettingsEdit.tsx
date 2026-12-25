import React from "react";
import { useSettingSave, type SettingEditorProps } from "./useSettingSave";
import { Locale } from "@churchapps/apphelper";
import { Alert, Box, FormControl, Grid, InputLabel, MenuItem, Select, Typography } from "@mui/material";

export const CheckinSettingsEdit: React.FC<SettingEditorProps> = (props) => {
  const [ratioEnforcement, setRatioEnforcement] = React.useState(props.setting.value === "block" ? "block" : "warn");
  const error = useSettingSave(props, ratioEnforcement);

  return (
    <Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2, lineHeight: 1.7 }}>
        {Locale.label("settings.checkinSettingsEdit.help")}
      </Typography>
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, sm: 6 }}>
          <FormControl fullWidth size="small">
            <InputLabel id="ratioEnforcement">{Locale.label("settings.checkinSettingsEdit.ratioEnforcement")}</InputLabel>
            <Select labelId="ratioEnforcement" label={Locale.label("settings.checkinSettingsEdit.ratioEnforcement")} value={ratioEnforcement} onChange={(e) => setRatioEnforcement(e.target.value)} data-testid="ratio-enforcement-select">
              <MenuItem value="warn">{Locale.label("settings.checkinSettingsEdit.warn")}</MenuItem>
              <MenuItem value="block">{Locale.label("settings.checkinSettingsEdit.block")}</MenuItem>
            </Select>
          </FormControl>
        </Grid>
      </Grid>
    </Box>
  );
};
