import React from "react";

interface Features { youtube: boolean; vimeo: boolean; photos: boolean; mail: boolean; ai: boolean }
const local = process.env.REACT_APP_STAGE === "selfhost";
const defaults = { youtube: !local, vimeo: !local, photos: !local, mail: !local, ai: !local };

export function useHostFeatures() {
  const [features, setFeatures] = React.useState<Features | null>(null);
  React.useEffect(() => {
    if (!local) return;
    const controller = new AbortController();
    fetch("/api/membership/users/selfHostFeatures", { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (typeof data?.mail === "boolean") setFeatures(data); })
      .catch(() => { /* Leave external integrations disabled until their availability is known. */ });
    return () => controller.abort();
  }, []);
  return { ...defaults, ...features, noMail: local && features?.mail === false };
}
