import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Chip,
  Grid,
  Link as MuiLink,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography
} from "@mui/material";
import {
  Delete as DeleteIcon,
  Extension as ExtensionIcon,
  Refresh as RefreshIcon
} from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import { getProvider } from "@churchapps/content-providers";
import { FormCard, SectionListCard, tableScrollSx } from "../../components/ui";
import { AppIconButton } from "../../components/ui/AppIconButton";
import {
  CustomProvidersHelper,
  parseCustomProvidersSetting,
  type CustomContentProviderEntry
} from "../../helpers/CustomProvidersHelper";

const DOCS_URL = "https://github.com/ChurchApps/Packages/blob/main/content-providers/CUSTOM_PROVIDERS.md";

// The provider store is locale-free, so its fixed messages are translated here.
const providerErrorText = (message: string) => {
  switch (message) {
    case "Please enter a provider JSON URL.": return Locale.label("settings.customProviders.urlRequired");
    case "Provider URL must start with https://": return Locale.label("settings.customProviders.urlHttps");
    case "Please enter a valid HTTPS URL.": return Locale.label("settings.customProviders.urlInvalid");
    case "Custom provider not found.": return Locale.label("settings.customProviders.notFound");
    default: return message;
  }
};

interface Props {
  churchId: string;
  rawSetting?: string;
  onUpdated?: () => void;
}

export const CustomProvidersSection: React.FC<Props> = ({ churchId, rawSetting, onUpdated }) => {
  const [providers, setProviders] = useState<CustomContentProviderEntry[]>(() => parseCustomProvidersSetting(rawSetting));
  const [showAdd, setShowAdd] = useState(false);
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [snackbarMessage, setSnackbarMessage] = useState("");

  useEffect(() => {
    setProviders(parseCustomProvidersSetting(rawSetting));
  }, [rawSetting]);

  const handleAdd = async () => {
    setError("");
    setSaving(true);
    try {
      const { entry } = await CustomProvidersHelper.addChurchCustomProvider(churchId, url);
      setProviders(CustomProvidersHelper.getChurchCustomProviders());
      setUrl("");
      setShowAdd(false);
      setSnackbarMessage((Locale.label("settings.customProviders.added") || "Added {name}").replace("{name}", entry.name));
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? providerErrorText(err.message) : Locale.label("settings.customProviders.loadFailed") || "Failed to load provider config.");
    } finally {
      setSaving(false);
    }
  };

  const handleRefresh = async (entry: CustomContentProviderEntry) => {
    setError("");
    setRefreshingId(entry.id);
    try {
      const updated = await CustomProvidersHelper.refreshChurchCustomProvider(churchId, entry.id);
      setProviders(CustomProvidersHelper.getChurchCustomProviders());
      setSnackbarMessage((Locale.label("settings.customProviders.refreshed") || "Updated {name}").replace("{name}", updated.name));
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? providerErrorText(err.message) : Locale.label("settings.customProviders.refreshFailed") || "Failed to refresh provider config.");
    } finally {
      setRefreshingId(null);
    }
  };

  const handleRemove = async (entry: CustomContentProviderEntry) => {
    setError("");
    setRemovingId(entry.id);
    try {
      const remaining = await CustomProvidersHelper.removeChurchCustomProvider(churchId, entry.id);
      setProviders(remaining);
      setSnackbarMessage((Locale.label("settings.customProviders.removed") || "Removed {name}").replace("{name}", entry.name));
      onUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? providerErrorText(err.message) : Locale.label("common.saveError") || "Could not remove custom provider.");
    } finally {
      setRemovingId(null);
    }
  };

  const rows = providers.map((entry) => {
    const liveProvider = getProvider(entry.id);
    const loadError = CustomProvidersHelper.getLoadError(entry.url);
    return (
      <TableRow key={entry.id} data-testid={`custom-provider-row-${entry.id}`}>
        <TableCell>
          <Stack direction="row" spacing={1} alignItems="center">
            <ExtensionIcon sx={{ color: "text.secondary", fontSize: 20 }} />
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 500 }}>{liveProvider?.name || entry.name}</Typography>
              <Typography variant="caption" color="text.secondary">{entry.id}</Typography>
            </Box>
          </Stack>
        </TableCell>
        <TableCell>
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ wordBreak: "break-all", maxWidth: 420 }}
          >
            {entry.url}
          </Typography>
          {loadError && (
            <Chip
              size="small"
              color="warning"
              variant="outlined"
              label={Locale.label("settings.customProviders.unreachable") || "Could not reach URL"}
              sx={{ mt: 0.5 }}
            />
          )}
        </TableCell>
        <TableCell align="right">
          <Stack direction="row" spacing={0.5} justifyContent="flex-end">
            <AppIconButton
              label={Locale.label("settings.customProviders.refresh") || "Refresh config"}
              icon={<RefreshIcon fontSize="small" />}
              disabled={refreshingId === entry.id || removingId === entry.id}
              onClick={() => handleRefresh(entry)}
              data-testid={`refresh-custom-provider-${entry.id}`}
            />
            <AppIconButton
              label={Locale.label("common.delete") || "Delete"}
              icon={<DeleteIcon fontSize="small" />}
              disabled={removingId === entry.id || refreshingId === entry.id}
              onClick={() => handleRemove(entry)}
              data-testid={`remove-custom-provider-${entry.id}`}
            />
          </Stack>
        </TableCell>
      </TableRow>
    );
  });

  return (
    <>
      <Grid container spacing={3}>
        <Grid size={{ xs: 12, md: showAdd ? 7 : 12 }}>
          <SectionListCard
            icon={<ExtensionIcon />}
            title={Locale.label("settings.customProviders.title") || "Content Providers"}
            count={providers.length}
            onAdd={() => { setError(""); setShowAdd(true); }}
            addLabel={Locale.label("settings.customProviders.add") || "Add Provider"}
            addButtonTestId="add-custom-provider-button"
            data-testid="settings-content-providers"
            empty={{
              icon: <ExtensionIcon />,
              title: Locale.label("settings.customProviders.none") || "No custom content providers yet",
              description: Locale.label("settings.customProviders.emptyDescription") || "Add a custom provider JSON URL to make its library available in your church's service plans."
            }}>
            {error && !showAdd && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
            <Box sx={tableScrollSx} role="region" aria-label={Locale.label("settings.customProviders.title") || "Content Providers"} tabIndex={0}>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>{Locale.label("common.name") || "Name"}</TableCell>
                    <TableCell>{Locale.label("settings.customProviders.configUrl") || "Config URL"}</TableCell>
                    <TableCell align="right">{Locale.label("common.actions") || "Actions"}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>{rows}</TableBody>
              </Table>
            </Box>
          </SectionListCard>
        </Grid>

        {showAdd && (
          <Grid size={{ xs: 12, md: 5 }}>
            <FormCard
              title={Locale.label("settings.customProviders.addTitle") || "Add Custom Provider"}
              icon="extension"
              onSave={handleAdd}
              onCancel={() => { setShowAdd(false); setError(""); setUrl(""); }}
              isSubmitting={saving}
              saveText={Locale.label("settings.customProviders.add") || "Add Provider"}
              saveTestId="custom-provider-save-button"
              data-testid="custom-provider-add-form">
              {error && <Alert severity="error" sx={{ mb: 2 }} data-testid="custom-provider-error">{error}</Alert>}
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                {Locale.label("settings.customProviders.help") || "Enter the HTTPS URL of a provider .json manifest. It will be validated and made available across your church's plans."}{" "}
                <MuiLink href={DOCS_URL} target="_blank" rel="noopener noreferrer">
                  {Locale.label("settings.customProviders.learnMore") || "Learn how to create one"}
                </MuiLink>
              </Typography>
              <TextField
                fullWidth
                size="small"
                label={Locale.label("settings.customProviders.configUrl") || "Provider Config JSON URL"}
                placeholder="https://example.com/my-provider.json"
                value={url}
                onChange={(e) => { setUrl(e.target.value); if (error) setError(""); }}
                disabled={saving}
                slotProps={{ htmlInput: { "data-testid": "custom-provider-url-input" } }}
              />
            </FormCard>
          </Grid>
        )}
      </Grid>

      <Snackbar
        open={!!snackbarMessage}
        autoHideDuration={3000}
        onClose={() => setSnackbarMessage("")}
        message={snackbarMessage}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </>
  );
};
