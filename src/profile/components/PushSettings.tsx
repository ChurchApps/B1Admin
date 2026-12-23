import React from "react";
import { Alert, Box, FormControlLabel, Switch, Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { RecordHeading } from "../../components/ui";
import { getPushStatus, turnOffPush, turnOnPush, type PushStatus } from "../../helpers/AdminPushHelper";

export const PushSettings: React.FC = () => {
  const [status, setStatus] = React.useState<PushStatus>("unsupported");
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => { getPushStatus().then(setStatus); }, []);

  if (status === "unsupported") return null;

  const handleChange = async (on: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      if (on) await turnOnPush();
      else await turnOffPush();
    } catch (error) {
      console.error("Push notifications could not be changed", error);
    }
    const next = await getPushStatus();
    setStatus(next);
    setFailed(next === (on ? "off" : "on"));
    setBusy(false);
  };

  return (
    <Box component="section" data-testid="push-settings">
      <RecordHeading label={Locale.label("profile.profilePage.pushTitle", "Notifications on this device")} />
      <Typography variant="body2" color="text.secondary">
        {Locale.label("profile.profilePage.pushHint", "Get an alert for tasks assigned to you, form submissions and event requests.")}
      </Typography>
      {status === "install" && <Alert severity="info" sx={{ mt: 2 }}>{Locale.label("profile.profilePage.pushInstall", "Install B1Admin on your Home Screen first, then turn on notifications from there.")}</Alert>}
      {status === "blocked" && <Alert severity="warning" sx={{ mt: 2 }}>{Locale.label("profile.profilePage.pushBlocked", "Notifications are blocked. Allow them for B1Admin in your browser or device settings, then reload.")}</Alert>}
      {(status === "on" || status === "off") && (
        <FormControlLabel
          sx={{ mt: 1 }}
          control={<Switch checked={status === "on"} disabled={busy} onChange={(e) => handleChange(e.target.checked)} />}
          label={Locale.label("profile.profilePage.pushToggle", "Push notifications")}
        />
      )}
      {failed && <Alert severity="error" sx={{ mt: 1 }}>{Locale.label("profile.profilePage.pushError", "That didn't work. Please try again.")}</Alert>}
    </Box>
  );
};
