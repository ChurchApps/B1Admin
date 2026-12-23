import { Button } from "@mui/material";
import { PhoneIphone } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import { memberAppUrl } from "../helpers/memberAppUrl";

export const OpenMemberApp = () => (
  <Button startIcon={<PhoneIphone />} onClick={() => { window.location.href = memberAppUrl(); }} sx={{ minHeight: 44 }} data-testid="open-member-app">
    {Locale.label("profile.profilePage.openMemberApp", "Open member app")}
  </Button>
);
