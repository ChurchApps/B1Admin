import { UserHelper, WebPushHelper } from "@churchapps/apphelper";

const scope = import.meta.env.BASE_URL;

// The Api routes staff notifications to devices enrolled under this name.
WebPushHelper.configure({ scope, appName: "B1AdminPwa" });

// Resolves once this app's own worker is active, or null when there isn't one. On self-hosted installs the member app's
// worker covers "/", so asking the browser before ours is registered would hand back the wrong one.
let registered: Promise<ServiceWorkerRegistration | null> = Promise.resolve(null);

const register = async () => {
  try {
    const registration = await navigator.serviceWorker.register(scope + "sw.js", { scope, updateViaCache: "none" });
    // Some browsers and privacy tools stub register() so it resolves with nothing.
    if (!registration) return null;
    const worker = registration.active || registration.waiting || registration.installing;
    if (worker && worker.state !== "activated") {
      await new Promise<void>((resolve) => {
        worker.addEventListener("statechange", () => { if (worker.state === "activated" || worker.state === "redundant") resolve(); });
      });
    }
    return registration.active ? registration : null;
  } catch (error) {
    console.warn("Service worker registration failed", error);
    return null;
  }
};

export const registerServiceWorker = () => {
  if (import.meta.env.PROD && "serviceWorker" in navigator) registered = register();
};

const appleMobile = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export type PushStatus = "unsupported" | "install" | "blocked" | "off" | "on";

export const getPushStatus = async (): Promise<PushStatus> => {
  // Safari on iPhone and iPad only offers push to apps on the Home Screen.
  if (appleMobile() && !WebPushHelper.isStandalone()) return "install";
  if (!WebPushHelper.isSupported() || !(await registered)) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && (await WebPushHelper.getExistingSubscription()) ? "on" : "off";
};

// Enrollment is per person and church, so repeat it whenever either changes.
export const refreshPushEnrollment = async () => {
  if (await registered && UserHelper.currentUserChurch) await WebPushHelper.refreshEnrollment().catch(() => {});
};

export const turnOnPush = () => WebPushHelper.subscribe();
export const turnOffPush = async () => { if (await registered) await WebPushHelper.unsubscribe(); };
