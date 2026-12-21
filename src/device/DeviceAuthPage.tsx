import React from "react";
import { useSearchParams, Navigate, useLocation } from "react-router-dom";
import {
  Box,
  TextField,
  Button,
  Alert,
  CircularProgress,
  Grid,
  Icon,
  Typography,
  FormControl,
  InputLabel,
  MenuItem,
  Select
} from "@mui/material";
import { ApiHelper, UserHelper, Locale } from "@churchapps/apphelper";
import { type GroupInterface } from "@churchapps/helpers";
import { AuthShell } from "../components/AuthShell";
import { type PlanTypeInterface } from "../helpers";

interface DeviceInfo {
  userCode: string;
  clientId: string;
  scopes: string;
  expiresIn: number;
  error?: string;
}

interface ApproveResponse {
  success?: boolean;
  message?: string;
  error?: string;
}

export const DeviceAuthPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const initialCode = searchParams.get("code") || "";
  const [userCode, setUserCode] = React.useState(initialCode);
  const [deviceInfo, setDeviceInfo] = React.useState<DeviceInfo | null>(null);
  const [clientName, setClientName] = React.useState<string>("");
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [success, setSuccess] = React.useState(false);
  const [step, setStep] = React.useState<"code" | "confirm">("code");
  const [planTypes, setPlanTypes] = React.useState<PlanTypeInterface[]>([]);
  const [ministries, setMinistries] = React.useState<GroupInterface[]>([]);
  const [planTypeId, setPlanTypeId] = React.useState("");

  // Use the already-selected church from login
  const churchName = UserHelper.currentUserChurch?.church?.name;

  // Only FreePlay screens get bound to a plan type — FreeShow uses the same flow and plans scope
  const requestsPlans = deviceInfo?.clientId === "nsowldn58dk";

  React.useEffect(() => {
    if (!requestsPlans || !ApiHelper.isAuthenticated) return;
    ApiHelper.get("/planTypes", "DoingApi").then((data: PlanTypeInterface[]) => setPlanTypes(data || []));
    ApiHelper.get("/groups/tag/ministry", "MembershipApi").then((data: GroupInterface[]) => setMinistries(data || []));
  }, [requestsPlans]);

  const getPlanTypeLabel = (pt: PlanTypeInterface) => {
    const ministry = ministries.find(m => m.id === pt.ministryId);
    return ministry ? `${ministry.name} — ${pt.name}` : pt.name;
  };

  const verifyCode = async (code: string) => {
    setLoading(true);
    setError(null);

    try {
      // Normalize code (remove hyphens, uppercase)
      const normalizedCode = code.replace(/-/g, "").toUpperCase();

      const result = await ApiHelper.get(`/oauth/device/pending/${normalizedCode}`, "MembershipApi");

      if (result && !result.error) {
        setDeviceInfo(result);
        setStep("confirm");
      } else {
        setError(Locale.label("device.deviceAuthPage.invalidCode"));
      }
    } catch {
      setError(Locale.label("device.deviceAuthPage.verifyFailed"));
    } finally {
      setLoading(false);
    }
  };

  // Auto-submit code if passed via query string
  React.useEffect(() => {
    if (initialCode && initialCode.length >= 6 && !deviceInfo && !loading) {
      verifyCode(initialCode);
    }
  }, []);

  // Fetch client name when device info is available
  React.useEffect(() => {
    if (deviceInfo?.clientId) {
      ApiHelper.get(`/oauth/clients/clientId/${deviceInfo.clientId}`, "MembershipApi").then((client: { name?: string }) => {
        if (client?.name) setClientName(client.name);
      });
    }
  }, [deviceInfo?.clientId]);

  // If not authenticated, redirect to login with state for return
  if (!ApiHelper.isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await verifyCode(userCode);
  };

  const handleApprove = async () => {
    const churchId = UserHelper.currentUserChurch?.church?.id;
    if (!churchId) {
      setError(Locale.label("device.deviceAuthPage.noChurchSelected"));
      return;
    }

    setLoading(true);
    setError(null);

    // Normalize code to match what was sent during verification
    const normalizedCode = userCode.replace(/-/g, "").toUpperCase();

    try {
      const result: ApproveResponse = await ApiHelper.post("/oauth/device/approve", {
        user_code: normalizedCode,
        church_id: churchId,
        plan_type_id: planTypeId || undefined
      }, "MembershipApi");

      if (result.success) {
        setSuccess(true);
      } else {
        setError(result.message || Locale.label("device.deviceAuthPage.failedAuthorize"));
      }
    } catch (err) {
      console.error("Device approval error:", err);
      setError(Locale.label("device.deviceAuthPage.authorizationFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleDeny = async () => {
    setLoading(true);
    try {
      await ApiHelper.post("/oauth/device/deny", { user_code: userCode.replace(/-/g, "").toUpperCase() }, "MembershipApi");
      setError(Locale.label("device.deviceAuthPage.denied"));
      setStep("code");
      setDeviceInfo(null);
      setUserCode("");
    } catch (err) {
      console.error("Device deny error:", err);
      setError(Locale.label("device.deviceAuthPage.authorizationFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleCodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const clean = e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 6);
    setUserCode(clean);
    setError(null);
  };

  const renderContent = () => {
    if (success) {
      return (
        <>
          <div style={{ textAlign: "center" }}>
            <Icon sx={{ fontSize: 56, mt: 3, color: "success.main" }}>check_circle</Icon>
            <h2>{Locale.label("device.deviceAuthPage.deviceAuthorizedHeading")}</h2>
            <p>{Locale.label("device.deviceAuthPage.deviceAuthorizedMessage")}</p>
          </div>
        </>
      );
    }

    if (step === "code") {
      return (
        <>
          <div style={{ textAlign: "center" }}>
            <Icon sx={{ fontSize: 56, mt: 3, color: "text.secondary" }}>tv</Icon>
            <h2>{Locale.label("device.deviceAuthPage.title")}</h2>
            <p>{Locale.label("device.deviceAuthPage.enterCodePrompt")}</p>
          </div>
          <div style={{ marginLeft: 50, marginRight: 50 }}>
            <Box component="form" onSubmit={handleCodeSubmit}>
              <TextField
                fullWidth
                value={userCode}
                onChange={handleCodeChange}
                placeholder={Locale.label("device.deviceAuthPage.codePlaceholder")}
                inputProps={{
                  maxLength: 6,
                  style: {
                    fontSize: "1.5rem",
                    letterSpacing: "0.2em",
                    textAlign: "center",
                    fontFamily: "monospace"
                  }
                }}
                autoFocus
                sx={{ mb: 2 }}
              />
              {error && (
                <Alert severity="error" sx={{ mb: 2 }}>
                  {error}
                </Alert>
              )}
            </Box>
          </div>
          <Box sx={{ backgroundColor: "var(--b1-canvas)", p: 2 }}>
            <Button
              fullWidth
              variant="contained"
              color="primary"
              onClick={handleCodeSubmit}
              disabled={loading || userCode.length < 6}
            >
              {loading ? <CircularProgress size={24} /> : Locale.label("device.deviceAuthPage.continue")}
            </Button>
          </Box>
        </>
      );
    }

    if (step === "confirm" && deviceInfo) {
      return (
        <>
          <div style={{ textAlign: "center" }}>
            <Icon sx={{ fontSize: 56, mt: 3, color: "text.secondary" }}>lock</Icon>
            <h2>{clientName || Locale.label("device.deviceAuthPage.loading")}</h2>
            <p>
              {Locale.label("device.deviceAuthPage.confirmPrompt").split("<b>{churchName}</b>").map((part, i, arr) => (
                <React.Fragment key={i}>{part}{i < arr.length - 1 && <b>{churchName || ""}</b>}</React.Fragment>
              ))}
            </p>
          </div>
          <div style={{ marginLeft: 50, marginRight: 50 }}>
            <Typography component="p" sx={{ color: "text.secondary", fontSize: "0.9em" }}>
              {Locale.label("device.deviceAuthPage.deviceCodeLabel")} <strong>{deviceInfo.userCode}</strong>
              <br />
              <span style={{ fontSize: "0.85em" }}>{Locale.label("device.deviceAuthPage.expiresInMinutes").replace("{minutes}", Math.floor(deviceInfo.expiresIn / 60).toString())}</span>
            </Typography>
            <p><strong>{Locale.label("device.deviceAuthPage.requestedPermissions")}</strong></p>
            <ul>
              {deviceInfo.scopes.split(" ").map((scope) => (
                <li key={scope}>{scope}</li>
              ))}
            </ul>
            {requestsPlans && planTypes.length > 0 && (
              <FormControl fullWidth sx={{ mb: 2 }}>
                <InputLabel>{Locale.label("device.deviceAuthPage.planType") || "Show Plans For"}</InputLabel>
                <Select inputProps={{ "aria-label": Locale.label("device.deviceAuthPage.planType") || "Show Plans For" }}
                  label={Locale.label("device.deviceAuthPage.planType") || "Show Plans For"}
                  value={planTypeId}
                  onChange={(event) => setPlanTypeId(event.target.value)}
                  data-testid="device-plan-type-select"
                >
                  <MenuItem value="">{Locale.label("device.deviceAuthPage.planTypeNone") || "None (browse only)"}</MenuItem>
                  {planTypes.map(pt => <MenuItem key={pt.id} value={pt.id}>{getPlanTypeLabel(pt)}</MenuItem>)}
                </Select>
              </FormControl>
            )}
            {error && (
              <Alert severity="error" sx={{ mb: 2 }}>
                {error}
              </Alert>
            )}
          </div>
          <Box sx={{ backgroundColor: "var(--b1-canvas)", p: 2 }}>
            <Grid container spacing={2}>
              <Grid size={{ xs: 6 }} style={{ textAlign: "center" }}>
                <Button
                  fullWidth
                  variant="outlined"
                  onClick={handleDeny}
                  disabled={loading}
                >
                  {Locale.label("device.deviceAuthPage.deny")}
                </Button>
              </Grid>
              <Grid size={{ xs: 6 }} style={{ textAlign: "center" }}>
                <Button
                  fullWidth
                  variant="contained"
                  color="primary"
                  onClick={handleApprove}
                  disabled={loading}
                >
                  {loading ? <CircularProgress size={24} /> : Locale.label("device.deviceAuthPage.allow")}
                </Button>
              </Grid>
            </Grid>
          </Box>
        </>
      );
    }

    return null;
  };

  return (
    <AuthShell logoAlt={Locale.label("device.deviceAuthPage.altLogo")}>
      <Alert severity="info">
        {success ? Locale.label("device.deviceAuthPage.deviceAuthorizedAlert") : Locale.label("device.deviceAuthPage.authorizationRequired")}
      </Alert>
      {renderContent()}
    </AuthShell>
  );
};

export default DeviceAuthPage;
