import React from "react";
import { Alert, Link } from "@mui/material";
import { Locale } from "@churchapps/apphelper";

// Pages that grant an app access must be seen to be approved, so they never draw inside another site's frame.
export const NotFramed: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  if (window.self === window.top) return <>{children}</>;
  return (
    <Alert severity="warning" data-testid="framed-notice">
      <Link href={window.location.href} target="_blank" rel="noopener">{Locale.label("site.elements.openInNewTab")}</Link>
    </Alert>
  );
};
