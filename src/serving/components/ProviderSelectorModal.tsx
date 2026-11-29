import React from "react";
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { Extension as ExtensionIcon, Link as LinkIcon } from "@mui/icons-material";
import { useTheme } from "@mui/material/styles";
import { Link as RouterLink } from "react-router-dom";
import { Locale } from "@churchapps/apphelper";
import { type ProviderInfo } from "@churchapps/content-providers";
import { CustomProvidersHelper } from "../../helpers/CustomProvidersHelper";

interface Props {
  open: boolean;
  onClose: () => void;
  providers: ProviderInfo[];
  onSelectProvider: (providerId: string) => void;
  showCustomProvidersLink?: boolean;
}

export const ProviderSelectorModal: React.FC<Props> = ({ open, onClose, providers, onSelectProvider, showCustomProvidersLink }) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";

  return (
    <Dialog
      open={open}
      onClose={onClose}
      maxWidth="md"
      fullWidth
    >
      <DialogTitle>
        {Locale.label("plans.contentProviderAuth.selectProvider") || "Link Content Provider"}
      </DialogTitle>
      <DialogContent>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))",
            gap: 2,
            py: 2
          }}
        >
          {providers.map((providerInfo) => {
            const logoUrl = isDark ? (providerInfo.logos?.dark || providerInfo.logos?.light) : (providerInfo.logos?.light || providerInfo.logos?.dark);
            const isCustom = CustomProvidersHelper.isCustomProvider(providerInfo.id);
            return (
              <Card
                key={providerInfo.id}
                variant="outlined"
                data-testid={`provider-option-${providerInfo.id}`}
                sx={{
                  textAlign: "center",
                  p: 2,
                  cursor: "pointer",
                  "&:hover": { bgcolor: "action.hover", borderColor: "var(--b1-control-border)" }
                }}
                onClick={() => onSelectProvider(providerInfo.id)}
              >
                <Box sx={{ height: 80, display: "flex", alignItems: "center", justifyContent: "center", mb: 2 }}>
                  {logoUrl ? (
                    <img
                      src={logoUrl}
                      alt={providerInfo.name}
                      style={{ maxHeight: 80, maxWidth: "100%", objectFit: "contain" }}
                      onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                    />
                  ) : (
                    <ExtensionIcon sx={{ fontSize: 48, color: "text.secondary" }} />
                  )}
                </Box>
                <Stack direction="row" spacing={0.75} alignItems="center" justifyContent="center">
                  <Typography variant="subtitle1" fontWeight={600}>
                    {providerInfo.name}
                  </Typography>
                  {isCustom && <Chip size="small" label={Locale.label("settings.customProviders.badge") || "Custom"} variant="outlined" />}
                </Stack>
                <Button
                  variant="contained"
                  size="small"
                  startIcon={<LinkIcon />}
                  sx={{ mt: 2 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectProvider(providerInfo.id);
                  }}
                >
                  {Locale.label("plans.contentProviderAuth.link") || "Link"}
                </Button>
              </Card>
            );
          })}
        </Box>
      </DialogContent>
      <DialogActions>
        {showCustomProvidersLink && (
          <Button
            component={RouterLink}
            to="/settings#content-providers"
            startIcon={<ExtensionIcon />}
            onClick={onClose}
            sx={{ mr: "auto" }}
            data-testid="manage-custom-providers-link"
          >
            {Locale.label("plans.contentProviderAuth.manageCustom") || "Custom Providers"}
          </Button>
        )}
        <Button onClick={onClose}>
          {Locale.label("common.close") || "Close"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
