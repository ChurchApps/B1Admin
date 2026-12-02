import React, { useState, useCallback, useEffect } from "react";
import { Alert, Avatar, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, TextField, Typography } from "@mui/material";
import { ContentCopy as ContentCopyIcon, Check as CheckIcon } from "@mui/icons-material";
import { useTheme } from "@mui/material/styles";
import { Locale } from "@churchapps/apphelper";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { type ProviderInfo, type DeviceAuthorizationResponse } from "@churchapps/content-providers";

export type AuthStatus = "idle" | "loading" | "device_flow" | "pkce_waiting" | "form_login" | "success" | "error";

interface Props {
  open: boolean;
  onClose: () => void;
  provider: ProviderInfo | null;
  authStatus: AuthStatus;
  deviceFlowData: DeviceAuthorizationResponse | null;
  authError: string | null;
  onTryAgain: () => void;
  onFormLoginSubmit?: (username: string, password: string) => void;
}

export const AuthFlowDialog: React.FC<Props> = ({
  open,
  onClose,
  provider,
  authStatus,
  deviceFlowData,
  authError,
  onTryAgain,
  onFormLoginSubmit
}) => {
  const theme = useTheme();
  const isDark = theme.palette.mode === "dark";
  const [copied, setCopied] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");

  useEffect(() => {
    if (!open) {
      setUsername("");
      setPassword("");
    }
  }, [open]);

  const handleCopyCode = useCallback(() => {
    if (deviceFlowData?.user_code) {
      navigator.clipboard.writeText(deviceFlowData.user_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }, [deviceFlowData]);

  return (
    <Dialog
      open={open}
      onClose={authStatus === "loading" ? undefined : onClose}
      maxWidth="sm"
      fullWidth
    >
      <DialogTitle>
        <Stack direction="row" alignItems="center" spacing={2}>
          {provider?.logos && (
            <Avatar src={isDark ? provider.logos.dark : provider.logos.light} sx={{ width: 32, height: 32 }} />
          )}
          <span>
            {Locale.label("plans.contentProviderAuth.linkAccount") || "Link"} {provider?.name}
          </span>
        </Stack>
      </DialogTitle>
      <DialogContent>
        {authStatus === "loading" && (
          <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
            <CircularProgress />
          </Box>
        )}

        {authStatus === "device_flow" && deviceFlowData && (
          <Stack spacing={3} sx={{ py: 2 }}>
            <Typography>
              {Locale.label("plans.contentProviderAuth.deviceFlowInstructions") ||
                "To link your account, visit the URL below and enter the code:"}
            </Typography>

            <Box sx={{ textAlign: "center" }}>
              <Link
                href={deviceFlowData.verification_uri_complete || deviceFlowData.verification_uri}
                target="_blank"
                rel="noopener noreferrer"
                sx={{ fontSize: "1.1rem" }}
              >
                {deviceFlowData.verification_uri}
              </Link>
            </Box>

            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 1,
                p: 2,
                bgcolor: "var(--b1-canvas)",
                borderRadius: "var(--b1-radius-control)"
              }}
            >
              <Typography variant="h4" fontFamily="monospace" fontWeight={700}>
                {deviceFlowData.user_code}
              </Typography>
              <AppIconButton label={Locale.label("common.copy")} icon={copied ? <CheckIcon color="success" /> : <ContentCopyIcon />} onClick={handleCopyCode} />
            </Box>

            <Alert severity="info">
              {Locale.label("plans.contentProviderAuth.waitingForAuth") ||
                "Waiting for you to authorize... This page will update automatically."}
            </Alert>
          </Stack>
        )}

        {authStatus === "pkce_waiting" && (
          <Stack spacing={3} sx={{ py: 2 }}>
            <Typography>
              {Locale.label("plans.contentProviderAuth.pkceInstructions") ||
                "Complete the sign-in in the popup window."}
            </Typography>
            <Box sx={{ display: "flex", justifyContent: "center" }}>
              <CircularProgress />
            </Box>
            <Alert severity="info">
              {Locale.label("plans.contentProviderAuth.pkceWaiting") ||
                "Waiting for authorization... If the popup doesn't appear, please allow popups for this site."}
            </Alert>
          </Stack>
        )}

        {authStatus === "form_login" && (
          <Stack spacing={2} sx={{ py: 2 }}>
            {authError && <Alert severity="error">{authError}</Alert>}
            <TextField
              fullWidth
              size="small"
              label={Locale.label("login.email") || "Email"}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
            />
            <TextField
              fullWidth
              size="small"
              type="password"
              label={Locale.label("login.password") || "Password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              onKeyDown={(e) => {
                if (e.key === "Enter" && username.trim() && password && onFormLoginSubmit) {
                  onFormLoginSubmit(username.trim(), password);
                }
              }}
            />
          </Stack>
        )}

        {authStatus === "success" && (
          <Stack spacing={2} sx={{ py: 2, textAlign: "center" }}>
            <CheckIcon sx={{ fontSize: 64, color: "success.main", mx: "auto" }} />
            <Typography variant="h6" color="success.main">
              {Locale.label("plans.contentProviderAuth.success") || "Account linked successfully!"}
            </Typography>
          </Stack>
        )}

        {authStatus === "error" && (
          <Stack spacing={2} sx={{ py: 2 }}>
            <Alert severity="error">
              {authError || Locale.label("plans.contentProviderAuth.errorGeneric") || "An error occurred during authentication."}
            </Alert>
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {authStatus === "form_login" && (
          <Button
            variant="contained"
            disabled={!username.trim() || !password}
            onClick={() => onFormLoginSubmit?.(username.trim(), password)}
          >
            {Locale.label("plans.contentProviderAuth.link") || "Link"}
          </Button>
        )}
        {authStatus === "error" && (
          <Button onClick={onTryAgain} color="primary">
            {Locale.label("common.tryAgain") || "Try Again"}
          </Button>
        )}
        <Button
          onClick={onClose}
          disabled={authStatus === "loading"}
        >
          {authStatus === "success"
            ? Locale.label("common.close") || "Close"
            : Locale.label("common.cancel") || "Cancel"}
        </Button>
      </DialogActions>
    </Dialog>
  );
};
