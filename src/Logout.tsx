import React from "react";
import UserContext from "./UserContext";
import { turnOffPush } from "./helpers/AdminPushHelper";
import { LogoutPage } from "@churchapps/apphelper/login";

export const Logout = () => {
  const context = React.useContext(UserContext);
  // An expired session isn't a sign-out: the person signs back in and keeps their alerts on this device.
  const expired = new URLSearchParams(window.location.search).has("expired");
  React.useEffect(() => { if (!expired) void turnOffPush(); }, [expired]);
  return <LogoutPage context={context} />;
};
