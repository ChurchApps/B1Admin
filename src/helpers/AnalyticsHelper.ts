import ReactGA4 from "react-ga4";
import { CommonEnvironmentHelper, UserHelper } from "@churchapps/helpers";

export class AnalyticsHelper {

  // Invite and sign-in links carry a token in the address, and Google Analytics records the address on its own.
  private static hasTokenInUrl = () => /[?#&](jwt|auth)=[^&#]/.test(window.location.search + window.location.hash);

  static init = () => {
    if (CommonEnvironmentHelper.GoogleAnalyticsTag !== "" && typeof(window) !== "undefined" && !ReactGA4.isInitialized && !this.hasTokenInUrl()) {
      ReactGA4.initialize(CommonEnvironmentHelper.GoogleAnalyticsTag);
    }
  };

  static logPageView = () => {
    if (CommonEnvironmentHelper.GoogleAnalyticsTag !== "" && typeof(window) !== "undefined" && !this.hasTokenInUrl()) {
      this.setChurchKey();
      ReactGA4.send({ hitType: "pageview", page: window.location.pathname + window.location.search });
    }
  };

  static logEvent = (category: string, action: string, label?:string) => {
    if (CommonEnvironmentHelper.GoogleAnalyticsTag !== "" && typeof(window) !== "undefined") {
      this.setChurchKey();
      ReactGA4.event({ category, action, label });
    }
  };

  private static setChurchKey = () => {
    const churchKey = UserHelper?.currentUserChurch?.church?.subDomain;
    if (churchKey) ReactGA4.set({ church_key: churchKey });
  };

}
