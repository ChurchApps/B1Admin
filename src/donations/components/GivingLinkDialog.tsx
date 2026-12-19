import React from "react";
import { Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, FormHelperText, Icon, IconButton, TextField, Typography } from "@mui/material";
import { ContentCopy as CopyIcon, Check as CheckIcon } from "@mui/icons-material";
import { QRCodeCanvas } from "qrcode.react";
import { Locale, UserHelper } from "@churchapps/apphelper";
import { type FundInterface } from "@churchapps/helpers";
import { EnvironmentHelper } from "../../helpers";

interface Props {
  // Without a fund the dialog gives the plain giving-page link (/donate).
  fund?: FundInterface | null;
  onClose: () => void;
}

export const buildGivingLink = (base: string, opts: { fundId?: string; amount?: string; recurring?: boolean }) => {
  const params: string[] = [];
  if (opts.fundId) params.push(`fundId=${encodeURIComponent(opts.fundId)}`);
  if (opts.fundId && opts.amount) params.push(`amount=${encodeURIComponent(opts.amount)}`);
  // The donation forms start on Recurring for ?recurring=1; donors can still switch to one-time.
  if (opts.recurring) params.push("recurring=1");
  return `${base}/donate${params.length ? "?" + params.join("&") : ""}`;
};

export const GivingLinkDialog: React.FC<Props> = ({ fund, onClose }) => {
  const [amount, setAmount] = React.useState("");
  const [recurring, setRecurring] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const subDomain = UserHelper.currentUserChurch?.church?.subDomain || "";
  const base = subDomain ? EnvironmentHelper.B1Url.replace("{subdomain}", subDomain) : "";
  const url = buildGivingLink(base, { fundId: fund?.id, amount, recurring });

  const handleCopy = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const slug = fund ? ((fund.name || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "fund") : "donate";
    const link = document.createElement("a");
    link.href = canvas.toDataURL("image/png");
    link.download = `giving-qr-${slug}.png`;
    link.click();
  };

  return (
    <Dialog open={true} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>{Locale.label(fund ? "donations.givingLink.title" : "donations.givingLink.pageTitle")}</DialogTitle>
      <DialogContent>
        <Typography variant="body2" sx={{ mb: 2 }}>{Locale.label(fund ? "donations.givingLink.description" : "donations.givingLink.pageDescription")}</Typography>
        {fund && (
          <TextField
            fullWidth
            type="number"
            label={Locale.label("donations.givingLink.amount")}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            sx={{ mb: 2 }}
            slotProps={{ htmlInput: { "data-testid": "giving-link-amount" } }}
          />
        )}
        <Box sx={{ mb: 2 }}>
          <FormControlLabel
            control={<Checkbox checked={recurring} onChange={(e) => setRecurring(e.target.checked)} data-testid="giving-link-recurring" />}
            label={Locale.label("donations.givingLink.recurring")}
          />
          <FormHelperText sx={{ mt: 0 }}>{Locale.label("donations.givingLink.recurringHelp")}</FormHelperText>
        </Box>
        <TextField
          fullWidth
          label={Locale.label("donations.givingLink.url")}
          value={url}
          slotProps={{
            input: {
              readOnly: true,
              endAdornment: (
                <IconButton onClick={handleCopy} title={Locale.label("common.copy")} data-testid="copy-giving-link">
                  {copied ? <CheckIcon color="success" /> : <CopyIcon />}
                </IconButton>
              )
            },
            htmlInput: { "data-testid": "giving-link-url" }
          }}
        />
        <Box sx={{ mt: 2, mx: "auto", p: 1.5, maxWidth: "100%", width: "fit-content", backgroundColor: "common.white", border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-control)" }}>
          <QRCodeCanvas aria-label={Locale.label("donations.givingLink.downloadQr")} ref={canvasRef} value={url} size={1024} marginSize={2} style={{ width: 220, maxWidth: "100%", height: "auto", aspectRatio: "1", display: "block" }} data-testid="giving-link-qr" />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button startIcon={<Icon>download</Icon>} onClick={handleDownload} data-testid="giving-link-download">{Locale.label("donations.givingLink.downloadQr")}</Button>
        <Button variant="contained" onClick={onClose} data-testid="close-giving-link">{Locale.label("common.done")}</Button>
      </DialogActions>
    </Dialog>
  );
};
