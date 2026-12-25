import { Box } from "@mui/material";
import { useTheme } from "@mui/material/styles";

interface ZoneBoxProps {
  deviceType: string;
  children: React.ReactNode;
}

export function ZoneBox(props: ZoneBoxProps) {
  const { deviceType, children } = props;
  const theme = useTheme();

  return (
    <Box sx={{ minHeight: "100px", position: "relative" }}>
      <Box sx={{ minHeight: "100px" }}>
        {deviceType === "mobile" ? (
          <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
            <Box
              data-testid="mobile-device-frame"
              sx={{
                width: 424,
                maxWidth: "100%",
                minWidth: 0,
                borderRadius: "36px",
                border: "12px solid",
                borderColor: "grey.900",
                "@media (max-width: 480px)": { border: 0, borderRadius: 0, boxShadow: "none" },
                boxShadow: "0 16px 48px rgba(0, 0, 0, 0.25)",
                backgroundColor: "common.white",
                overflow: "hidden"
              }}
            >
              <div className="page" style={{ width: "100%" }} data-testid="preview-mobile">
                {children}
              </div>
            </Box>
          </Box>
        ) : (
          <div
            className="page"
            style={{ backgroundColor: "#fff", marginTop: 24, marginBottom: 24, boxShadow: "0 1px 2px rgba(0, 0, 0, 0.06), 0 12px 32px rgba(0, 0, 0, 0.08)" }}
            data-testid="preview-desktop"
          >
            {children}
          </div>
        )}
      </Box>
      <Box sx={{ height: theme.spacing(3.875) }}></Box>
    </Box>
  );
}
