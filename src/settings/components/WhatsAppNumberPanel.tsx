import React from "react";
import { Alert, Box, Button, Chip, Stack, TextField, Typography } from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { whatsAppErrorText } from "../../helpers/WhatsAppTemplates";

interface WhatsAppNumber { displayNumber?: string; verifiedName?: string; status?: string; error?: string }

const label = (key: string) => Locale.label("settings.whatsAppNumber." + key);

// Meta only sends from a number that was registered through its API, so the church can't do this step in WhatsApp Manager.
export const WhatsAppNumberPanel: React.FC = () => {
  const { data, isLoading, isError, refetch } = useQuery<WhatsAppNumber>({ queryKey: ["/texting/whatsapp/number", "MessagingApi"] });
  const [pin, setPin] = React.useState("");
  const [again, setAgain] = React.useState(false);
  const [registering, setRegistering] = React.useState(false);
  const [registered, setRegistered] = React.useState(false);
  const [error, setError] = React.useState("");

  const register = async () => {
    setRegistering(true);
    setRegistered(false);
    setError("");
    try {
      await ApiHelper.post("/texting/whatsapp/number/register", { pin }, "MessagingApi");
      setRegistered(true);
      setAgain(false);
      setPin("");
      await refetch();
    } catch (e) {
      setError(whatsAppErrorText(e, label("registerError")));
    }
    setRegistering(false);
  };

  if (isLoading) return <Typography variant="body2" color="text.secondary">{label("loading")}</Typography>;
  if (isError || !data || data.error) return <Alert severity="error" data-testid="whatsapp-number-error">{label("loadError")}</Alert>;

  const connected = data.status === "CONNECTED";
  // Meta can take a moment to report a new registration; asking for the PIN again would waste one of its few tries.
  const showForm = again || (!connected && !registered);

  return (
    <Box data-testid="whatsapp-number">
      <Typography variant="subtitle1">{label("title")}</Typography>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap sx={{ mb: 1 }}>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>{data.displayNumber}</Typography>
        {data.verifiedName && <Typography variant="body2">{data.verifiedName}</Typography>}
        <Chip size="small" color={connected ? "success" : "warning"} label={connected ? label("connected") : label("notConnected")} />
      </Stack>
      {registered && <Alert severity="success" sx={{ mb: 1 }}>{label("registered")}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert>}
      {showForm && (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{label(connected ? "againHelper" : "description")}</Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1} alignItems="flex-start">
            <TextField size="small" label={label("pin")} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} helperText={label("pinHelper")} autoComplete="off" inputProps={{ inputMode: "numeric" }} sx={{ maxWidth: 480 }} />
            <Button variant="outlined" disabled={pin.length !== 6 || registering} onClick={register}>{registering ? label("registering") : label("register")}</Button>
          </Stack>
        </>
      )}
      {!showForm && <Button size="small" onClick={() => setAgain(true)}>{label("again")}</Button>}
    </Box>
  );
};
