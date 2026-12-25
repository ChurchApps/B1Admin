import { type ReactNode } from "react";
import { Locale, SmallButton } from "@churchapps/apphelper";
import { Box } from "@mui/material";

export function DonationPrintToolbar({ children }: { children?: ReactNode }) {
  return (
    <Box className="print-toolbar" sx={{ display: "flex", displayPrint: "none", justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", gap: 1, p: 2 }}>
      {children}
      <SmallButton icon="print" ariaLabel={Locale.label("common.print")} text={Locale.label("common.print")} onClick={() => window.print()} />
      <SmallButton icon="close" ariaLabel={Locale.label("common.close")} text={Locale.label("common.close")} onClick={() => window.history.back()} />
    </Box>
  );
}
