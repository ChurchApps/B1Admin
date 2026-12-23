import { ApiHelper, UserHelper } from "@churchapps/apphelper";
import { EnvironmentHelper } from "./EnvironmentHelper";

// Sign-in link into the church's member app that carries the session across. The token goes in the hash so it
// never reaches a server log; build it on click rather than leaving it in a link's href.
export const memberAppUrl = (returnUrl = "/mobile/dashboard") => {
  const church = UserHelper.currentUserChurch?.church;
  const params = new URLSearchParams({ churchId: church?.id || "", returnUrl });
  return EnvironmentHelper.B1Url.replace("{subdomain}", church?.subDomain || "") + "/login?" + params + "#jwt=" + encodeURIComponent(ApiHelper.getConfig("MembershipApi")?.jwt || "");
};
