import { createRoot } from "react-dom/client";
import App from "./App";
import { EnvironmentHelper } from "./helpers";
import { DateHelper } from "@churchapps/helpers";

import * as Sentry from "@sentry/react";
import { sentryEnabled } from "./helpers/sentryEnabled";

// Keep the installer secret out of HTTP URLs, redirects and analytics.
// Only the same-origin registration request needs it.
if (process.env.REACT_APP_STAGE === "selfhost") {
  const setup = /^#setup=([a-f0-9]{64})$/.exec(window.location.hash);
  if (setup) {
    window.history.replaceState(null, "", window.location.pathname);
    const secure = window.location.protocol === "https:";
    if (secure || window.location.hostname === "localhost") {
      document.cookie = `b1setup=${setup[1]}; Path=/api/membership/users/register; Max-Age=1800; SameSite=Strict${secure ? "; Secure" : ""}`;
    }
  }
}

const originalGetDisplayDuration = DateHelper.getDisplayDuration;

DateHelper.getDisplayDuration = (d: Date) => {
  if (!d || isNaN(d.getTime())) {
    return "0s";
  }
  const seconds = Math.round((new Date().getTime() - d.getTime()) / 1000);
  if (isNaN(seconds) || seconds < 0) {
    return "0s";
  }
  return originalGetDisplayDuration(d);
};

// Stale chunk hashes after a deploy; reload once to pick up the new build.
window.addEventListener("vite:preloadError", (e) => {
  let reloaded = false;
  try {
    reloaded = sessionStorage.getItem("preload-error-reloaded") === "1";
    if (!reloaded) sessionStorage.setItem("preload-error-reloaded", "1");
  } catch { /* storage unavailable */ }
  if (!reloaded) {
    e.preventDefault();
    window.location.reload();
  }
});
setTimeout(() => {
  try { sessionStorage.removeItem("preload-error-reloaded"); } catch { /* storage unavailable */ }
}, 10000);

Sentry.init({
  dsn: "https://0fa8dbad4eea6ffc6b2ffc157c43cff2@o4510432524107776.ingest.us.sentry.io/4510432531251200",
  enabled: sentryEnabled(process.env.REACT_APP_STAGE, window.location.hostname),
  sendDefaultPii: true,
  integrations: [
    Sentry.browserTracingIntegration(),
    Sentry.replayIntegration()
  ],
  replaysSessionSampleRate: 0.1,
  replaysOnErrorSampleRate: 1.0,
  enableLogs: true
});


EnvironmentHelper.init().then(() => {
  const root = createRoot(document.getElementById("root")!);
  //root.render(<React.StrictMode><App /></React.StrictMode>);
  root.render(<App />);
});
