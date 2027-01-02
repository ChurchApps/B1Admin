import React from "react";
import { getContrastRatio } from "@mui/material/styles";
import { Icon, TextField, Grid, Typography, Box, Stack, Button, Snackbar, Accordion, AccordionSummary, AccordionDetails } from "@mui/material";
import { ExpandMore } from "@mui/icons-material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { FormCard } from "../../components/ui";
import type { GenericSettingInterface } from "@churchapps/helpers";

export interface AppThemeModeColors {
  background: string;
  surface: string;
  primary: string;
  primaryContrast: string;
  secondary: string;
  textColor: string;
}

export interface AppThemeConfig {
  light: AppThemeModeColors;
  dark: AppThemeModeColors;
}

const DEFAULT_LIGHT: AppThemeModeColors = {
  background: "#F6F6F8",
  surface: "#FFFFFF",
  primary: "#0D47A1",
  primaryContrast: "#FFFFFF",
  secondary: "#346AB8",
  textColor: "#3c3c3c"
};

const DEFAULT_DARK: AppThemeModeColors = {
  background: "#121212",
  surface: "#1E1E1E",
  primary: "#0D47A1",
  primaryContrast: "#FFFFFF",
  secondary: "#568BDA",
  textColor: "#FFFFFF"
};

const DEFAULT_THEME: AppThemeConfig = { light: DEFAULT_LIGHT, dark: DEFAULT_DARK };

export const AppThemeEdit: React.FC = () => {
  const [themeConfig, setThemeConfig] = React.useState<AppThemeConfig>({ ...DEFAULT_THEME });
  const [setting, setSetting] = React.useState<GenericSettingInterface | null>(null);
  const [appCss, setAppCss] = React.useState("");
  const [cssSetting, setCssSetting] = React.useState<GenericSettingInterface | null>(null);
  const [appJs, setAppJs] = React.useState("");
  const [jsSetting, setJsSetting] = React.useState<GenericSettingInterface | null>(null);
  const [jsEdited, setJsEdited] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [showSaved, setShowSaved] = React.useState(false);
  const [hexDrafts, setHexDrafts] = React.useState<Record<string, string>>({});

  const loadData = React.useCallback(async () => {
    try {
      const allSettings: GenericSettingInterface[] = await ApiHelper.get("/settings", "MembershipApi");
      const themeSetting = allSettings.find(s => s.keyName === "appTheme");
      // App CSS is its own row, so a church with CSS and no saved colors still loads it.
      const savedCss = allSettings.find(s => s.keyName === "appCss");
      setCssSetting(savedCss || null);
      setAppCss(savedCss?.value || "");
      // Until App JavaScript is saved, the member app runs the website's Custom HTML, so show that as the starting point.
      const savedJs = allSettings.find(s => s.keyName === "appJs");
      setJsSetting(savedJs || null);
      setJsEdited(false);
      if (savedJs) setAppJs(savedJs.value || "");
      else {
        const website: { customJS?: string } | null = await ApiHelper.get("/globalStyles", "ContentApi").catch((): null => null);
        setAppJs(website?.customJS || "");
      }
      if (themeSetting?.value) {
        setSetting(themeSetting);
        const parsed = JSON.parse(themeSetting.value);
        setThemeConfig({
          light: { ...DEFAULT_LIGHT, ...(parsed.light || {}) },
          dark: { ...DEFAULT_DARK, ...(parsed.dark || {}) }
        });
      }
    } catch (error) {
      console.error("Error loading app theme:", error);
    } finally {
      setLoaded(true);
    }
  }, []);

  React.useEffect(() => { loadData(); }, [loadData]);

  const handleSave = async () => {
    setIsSubmitting(true);
    try {
      const s: GenericSettingInterface = setting || { keyName: "appTheme", public: 1 };
      s.value = JSON.stringify(themeConfig);
      const c: GenericSettingInterface = cssSetting || { keyName: "appCss", public: 1 };
      c.value = appCss;
      c.public = 1;
      const rows = [s, c];
      // Only an edited box becomes its own setting; an untouched one keeps following the website's Custom HTML.
      if (jsSetting || jsEdited) rows.push({ ...(jsSetting || { keyName: "appJs" }), value: appJs, public: 1 });
      await ApiHelper.post("/settings", rows, "MembershipApi");
      setShowSaved(true);
      await loadData();
    } catch (error) {
      console.error("Error saving app theme:", error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setThemeConfig({ ...DEFAULT_THEME });
    setHexDrafts({});
  };

  const updateColor = (mode: "light" | "dark", key: keyof AppThemeModeColors, value: string) => {
    setThemeConfig(prev => ({ ...prev, [mode]: { ...prev[mode], [key]: value } }));
  };

  // Keep the typed text as a draft so half-typed values aren't fought; the swatch follows once it is a full hex.
  const handleHexChange = (mode: "light" | "dark", key: keyof AppThemeModeColors, value: string) => {
    setHexDrafts(prev => ({ ...prev, [`${mode}.${key}`]: value }));
    const hex = value.trim();
    if (/^#?[0-9a-f]{6}$/i.test(hex)) updateColor(mode, key, "#" + hex.replace("#", "").toLowerCase());
  };

  const handleHexBlur = (mode: "light" | "dark", key: keyof AppThemeModeColors) => {
    setHexDrafts(prev => {
      const next = { ...prev };
      delete next[`${mode}.${key}`];
      return next;
    });
  };

  const colorField = (mode: "light" | "dark", label: string, key: keyof AppThemeModeColors) => (
    <Grid size={{ xs: 12, sm: 6, md: 4 }}>
      <Stack direction="row" spacing={1.5} alignItems="center" useFlexGap flexWrap="wrap">
        <TextField
          type="color"
          label={label}
          value={themeConfig[mode][key]}
          onChange={e => updateColor(mode, key, e.target.value)}
          sx={{ flex: "1 0 132px", maxWidth: "100%", "& .MuiInputBase-input": { height: 36 } }}
          size="small"
        />
        <TextField
          label={Locale.label("settings.appThemeEdit.hex")}
          value={hexDrafts[`${mode}.${key}`] ?? themeConfig[mode][key]}
          onChange={e => handleHexChange(mode, key, e.target.value)}
          onBlur={() => handleHexBlur(mode, key)}
          sx={{ flex: "1 0 108px", maxWidth: "100%", "& input": { fontFamily: "monospace" } }}
          size="small"
          slotProps={{ htmlInput: { "aria-label": label + " " + Locale.label("settings.appThemeEdit.hex"), maxLength: 7, "data-testid": `app-theme-hex-${mode}-${key}` } }}
        />
      </Stack>
    </Grid>
  );

  const modePreview = (mode: "light" | "dark") => {
    const colors = themeConfig[mode];
    const lowContrast = [
      [colors.primaryContrast, colors.primary, Locale.label("settings.appThemeEdit.primaryContrast")],
      [colors.textColor, colors.background, Locale.label("settings.appThemeEdit.background")],
      [colors.textColor, colors.surface, Locale.label("settings.appThemeEdit.textColor")],
      [colors.secondary, colors.surface, Locale.label("settings.appThemeEdit.secondary")]
    ].filter(([text, bg]) => /^#[0-9a-f]{6}$/i.test(text) && /^#[0-9a-f]{6}$/i.test(bg) && getContrastRatio(text, bg) < 4.5);
    return (
      <Box sx={{ border: "1px solid", borderColor: "divider", borderRadius: 2, overflow: "hidden", maxWidth: 360 }}>
        {lowContrast.length > 0 && (
          <Typography role="status" data-testid={`app-theme-contrast-${mode}`} variant="body2" sx={{ p: 1.5, color: "text.primary", bgcolor: "background.paper" }}>
            {Locale.label("settings.appThemeEdit.lowContrast").replace("{fields}", lowContrast.map(([, , label]) => label).join(", "))}
          </Typography>
        )}
        <Box sx={{ backgroundColor: colors.background, color: colors.textColor, p: 1.5, fontSize: "0.875rem", fontWeight: 500 }}>
          {Locale.label("settings.appThemeEdit.headerPreview")}
        </Box>
        <Box sx={{ backgroundColor: colors.background, p: 2 }}>
          <Box sx={{ backgroundColor: colors.surface, borderRadius: 1, p: 2, mb: 1 }}>
            <Typography variant="body2" sx={{ color: colors.textColor, fontWeight: 500 }}>{Locale.label("settings.appThemeEdit.cardContent")}</Typography>
            <Typography variant="caption" sx={{ color: colors.secondary }}>{Locale.label("settings.appThemeEdit.secondaryText")}</Typography>
          </Box>
          <Stack direction="row" spacing={1} sx={{ textAlign: "center", fontSize: 14 }}>
            <Box sx={{ flex: 1, backgroundColor: colors.primary, color: colors.primaryContrast, borderRadius: 1, p: 1 }}>
              {Locale.label("settings.appThemeEdit.button")}
            </Box>
            <Box sx={{ flex: 1, backgroundColor: colors.surface, color: colors.textColor, opacity: 0.5, borderRadius: 1, p: 1 }}>
              {Locale.label("settings.appThemeEdit.disabledAction")}
            </Box>
          </Stack>
          <Box sx={{ mt: 2, bgcolor: colors.surface, color: colors.textColor, textAlign: "center", py: 1, fontSize: 13, fontWeight: 600 }}>
            <Icon sx={{ display: "block", mx: "auto", mb: 0.5, width: 56, height: 30, lineHeight: "30px", borderRadius: 999, bgcolor: colors.primary, color: colors.primaryContrast }}>home</Icon>
            {Locale.label("settings.appThemeEdit.selectedTab")}
          </Box>
        </Box>
      </Box>
    );
  };

  const modeSection = (mode: "light" | "dark", title: string) => (
    <Accordion defaultExpanded={mode === "light"}>
      <AccordionSummary expandIcon={<ExpandMore />}>
        <Typography variant="h3" component="h3">{title}</Typography>
      </AccordionSummary>
      <AccordionDetails>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          {colorField(mode, Locale.label("settings.appThemeEdit.background"), "background")}
          {colorField(mode, Locale.label("settings.appThemeEdit.surface"), "surface")}
          {colorField(mode, Locale.label("settings.appThemeEdit.primary"), "primary")}
          {colorField(mode, Locale.label("settings.appThemeEdit.primaryContrast"), "primaryContrast")}
          {colorField(mode, Locale.label("settings.appThemeEdit.secondary"), "secondary")}
          {colorField(mode, Locale.label("settings.appThemeEdit.textColor"), "textColor")}
        </Grid>
        <Typography variant="subtitle2" component="h3" sx={{ mb: 1, color: "text.secondary" }}>{Locale.label("settings.appThemeEdit.preview")}</Typography>
        {modePreview(mode)}
      </AccordionDetails>
    </Accordion>
  );

  return (
    <>
      <FormCard title={Locale.label("common.appTheme")} icon="palette" onSave={handleSave} isSubmitting={isSubmitting} loading={!loaded}>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {Locale.label("mobile.appThemeEdit.description")}
        </Typography>
        <Box sx={{ mb: 2 }}>
          <Button variant="outlined" size="small" onClick={handleReset}>{Locale.label("mobile.appThemeEdit.resetDefaults")}</Button>
        </Box>
        {modeSection("light", Locale.label("mobile.appThemeEdit.lightMode"))}
        {modeSection("dark", Locale.label("mobile.appThemeEdit.darkMode"))}
        <Accordion>
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography variant="h3" component="h3">{Locale.label("mobile.appThemeEdit.appCss")}</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{Locale.label("mobile.appThemeEdit.appCssHelp")}</Typography>
            <TextField
              fullWidth
              multiline
              minRows={8}
              maxRows={24}
              value={appCss}
              onChange={e => setAppCss(e.target.value)}
              sx={{ "& textarea": { fontFamily: "monospace" } }}
              slotProps={{ htmlInput: { spellCheck: false, "aria-label": Locale.label("mobile.appThemeEdit.appCss"), "data-testid": "app-css-input" } }}
            />
          </AccordionDetails>
        </Accordion>
        <Accordion>
          <AccordionSummary expandIcon={<ExpandMore />}>
            <Typography variant="h3" component="h3">{Locale.label("mobile.appThemeEdit.appJs")}</Typography>
          </AccordionSummary>
          <AccordionDetails>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{Locale.label("mobile.appThemeEdit.appJsHelp")}</Typography>
            {!jsSetting && !jsEdited && appJs && (
              <Typography role="status" data-testid="app-js-inherited" variant="body2" sx={{ mb: 2 }}>{Locale.label("mobile.appThemeEdit.appJsInherited")}</Typography>
            )}
            <TextField
              fullWidth
              multiline
              minRows={8}
              maxRows={24}
              value={appJs}
              onChange={e => { setAppJs(e.target.value); setJsEdited(true); }}
              sx={{ "& textarea": { fontFamily: "monospace" } }}
              slotProps={{ htmlInput: { spellCheck: false, "aria-label": Locale.label("mobile.appThemeEdit.appJs"), "data-testid": "app-js-input" } }}
            />
          </AccordionDetails>
        </Accordion>
      </FormCard>
      <Snackbar open={showSaved} autoHideDuration={3000} onClose={() => setShowSaved(false)} message={Locale.label("common.saved")} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
    </>
  );
};
