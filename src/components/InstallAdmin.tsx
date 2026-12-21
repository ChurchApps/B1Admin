import { useState, useSyncExternalStore } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle } from "@mui/material";
import { InstallMobile } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}

const standalone = window.matchMedia("(display-mode: standalone)");
const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
let installed = false;
let pending: InstallPrompt | undefined;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

// The browser can offer installation before the account menu is mounted.
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  pending = event as InstallPrompt;
  notify();
});
window.addEventListener("appinstalled", () => {
  installed = true;
  pending = undefined;
  notify();
});
standalone.addEventListener("change", notify);

function getMode() {
  if (installed || standalone.matches || ("standalone" in navigator && navigator.standalone)) return "hidden";
  if (pending) return "prompt";
  return appleMobile ? "instructions" : "hidden";
}

export function InstallAdmin() {
  const mode = useSyncExternalStore(subscribe, getMode);
  const [help, setHelp] = useState(false);
  if (mode === "hidden" && !help) return null;

  const install = async () => {
    if (!pending) return setHelp(true);
    const offer = pending;
    pending = undefined;
    try {
      await offer.prompt();
    } catch {
      setHelp(true);
    } finally {
      notify();
    }
  };
  const title = Locale.label("profile.profilePage.installAdmin", "Install B1Admin");
  return (
    <>
      <Button startIcon={<InstallMobile />} onClick={install} sx={{ minHeight: 44 }}>{title}</Button>
      <Dialog open={help} onClose={() => setHelp(false)} aria-labelledby="install-title" aria-describedby="install-help">
        <DialogTitle id="install-title">{title}</DialogTitle>
        <DialogContent>
          <DialogContentText id="install-help">
            {appleMobile ? Locale.label("profile.profilePage.installApple") : Locale.label("profile.profilePage.installBrowser")}
          </DialogContentText>
        </DialogContent>
        <DialogActions><Button onClick={() => setHelp(false)}>{Locale.label("common.close")}</Button></DialogActions>
      </Dialog>
    </>
  );
}
