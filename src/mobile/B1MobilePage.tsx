import React from "react";
import { Checkbox, FormControl, FormControlLabel, FormHelperText, Grid, Icon, InputLabel, ListItemText, MenuItem, Select, Snackbar, Stack, Switch, TextField, Tooltip, Typography } from "@mui/material";
import { ApiHelper, Locale, UniqueIdHelper, UserHelper, Permissions } from "@churchapps/apphelper";
import type { GenericSettingInterface, GroupInterface } from "@churchapps/helpers";
import { FormCard } from "../components/ui/FormCard";
import { useRequirePermission } from "../hooks";
import { MobileChrome } from "./components/MobileChrome";
import { AppInstallLink } from "./components/AppInstallLink";
import { clearSiteCache } from "../site/siteCache";

// mobileHomeNewsCategory holds "" (all posts), one category name, or a JSON array of two or more names.
const ALL_NEWS = "__all__";
const parseNewsCategories = (value?: string): string[] => {
  const trimmed = (value || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return [...new Set(parsed.filter((c): c is string => typeof c === "string").map(c => c.trim()).filter(Boolean))];
    } catch { /* not JSON: a single category name */ }
  }
  return [trimmed];
};
const serializeNewsCategories = (list: string[]) => (list.length === 0 ? "" : list.length === 1 ? list[0] : JSON.stringify(list));

// The church-wide defaults always hold a value for every field (the Api falls back to "members").
interface DefaultVisibility { address: string; phoneNumber: string; email: string }

export const B1MobilePage: React.FC = () => {
  const [groups, setGroups] = React.useState<GroupInterface[] | null>(null);
  const [selectedGroupId, setSelectedGroupId] = React.useState("");
  const [approvalSetting, setApprovalSetting] = React.useState<GenericSettingInterface | null>(null);
  const [directoryVisibility, setDirectoryVisibility] = React.useState("Members");
  const [visibilitySetting, setVisibilitySetting] = React.useState<GenericSettingInterface | null>(null);
  const [directoryView, setDirectoryView] = React.useState("people");
  const [directoryViewSetting, setDirectoryViewSetting] = React.useState<GenericSettingInterface | null>(null);
  const [addressSetting, setAddressSetting] = React.useState<GenericSettingInterface | null>(null);
  const [phoneSetting, setPhoneSetting] = React.useState<GenericSettingInterface | null>(null);
  const [emailSetting, setEmailSetting] = React.useState<GenericSettingInterface | null>(null);
  const [pref, setPref] = React.useState<DefaultVisibility>({ address: "", phoneNumber: "", email: "" });
  const [messagingMinimumAge, setMessagingMinimumAge] = React.useState("18");
  const [msgAgeSetting, setMsgAgeSetting] = React.useState<GenericSettingInterface | null>(null);
  const [hideSignInPrompt, setHideSignInPrompt] = React.useState(false);
  const [hideSignInSetting, setHideSignInSetting] = React.useState<GenericSettingInterface | null>(null);
  const [signInPromptText, setSignInPromptText] = React.useState("");
  const [signInPromptTextSetting, setSignInPromptTextSetting] = React.useState<GenericSettingInterface | null>(null);
  const [requestEventText, setRequestEventText] = React.useState("");
  const [requestEventTextSetting, setRequestEventTextSetting] = React.useState<GenericSettingInterface | null>(null);
  const [tileLayout, setTileLayout] = React.useState("grid");
  const [tileLayoutSetting, setTileLayoutSetting] = React.useState<GenericSettingInterface | null>(null);
  const [homeAttendance, setHomeAttendance] = React.useState(false);
  const [homeAttendanceSetting, setHomeAttendanceSetting] = React.useState<GenericSettingInterface | null>(null);
  const [homeForms, setHomeForms] = React.useState(false);
  const [homeFormsSetting, setHomeFormsSetting] = React.useState<GenericSettingInterface | null>(null);
  const [homeNews, setHomeNews] = React.useState(false);
  const [homeNewsSetting, setHomeNewsSetting] = React.useState<GenericSettingInterface | null>(null);
  const [votdChurchName, setVotdChurchName] = React.useState(false);
  const [votdChurchNameSetting, setVotdChurchNameSetting] = React.useState<GenericSettingInterface | null>(null);
  const [homeVotdImage, setHomeVotdImage] = React.useState(false);
  const [homeVotdImageSetting, setHomeVotdImageSetting] = React.useState<GenericSettingInterface | null>(null);
  const [newsCategories, setNewsCategories] = React.useState<string[]>([]);
  const [newsCategorySetting, setNewsCategorySetting] = React.useState<GenericSettingInterface | null>(null);
  const [postCategories, setPostCategories] = React.useState<string[]>([]);
  const [saving, setSaving] = React.useState(false);
  const [showSaved, setShowSaved] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  const churchId = UserHelper.currentUserChurch?.church?.id;

  const loadData = React.useCallback(async () => {
    if (!churchId || UniqueIdHelper.isMissing(churchId)) return;
    const [groupsData, allSettings] = await Promise.all([
      ApiHelper.get("/groups/tag/standard", "MembershipApi"),
      ApiHelper.get("/settings", "MembershipApi") as Promise<GenericSettingInterface[]>
    ]);
    setGroups(groupsData);
    ApiHelper.get("/posts/public/" + churchId + "/categories", "ContentApi")
      .then((c: string[]) => setPostCategories(Array.isArray(c) ? c : []))
      .catch(() => setPostCategories([]));

    const approvalGroupSetting = allSettings.find(s => s.keyName === "directoryApprovalGroupId");
    if (approvalGroupSetting) {
      setApprovalSetting(approvalGroupSetting);
      setSelectedGroupId(approvalGroupSetting.value || "");
    }

    const dirSetting = allSettings.find(s => s.keyName === "directoryVisibility");
    if (dirSetting) {
      setVisibilitySetting(dirSetting);
      setDirectoryVisibility(dirSetting.value || "Members");
    }

    const viewSetting = allSettings.find(s => s.keyName === "directoryDefaultView");
    if (viewSetting) {
      setDirectoryViewSetting(viewSetting);
      setDirectoryView(viewSetting.value === "households" ? "households" : "people");
    }

    // With no saved default the Api treats each field as "members", so show that instead of a blank box.
    const p: DefaultVisibility = { address: "members", phoneNumber: "members", email: "members" };
    const addr = allSettings.find(s => s.keyName === "addressVisibility");
    if (addr) { setAddressSetting(addr); p.address = addr.value || "members"; }
    const phone = allSettings.find(s => s.keyName === "phoneVisibility");
    if (phone) { setPhoneSetting(phone); p.phoneNumber = phone.value || "members"; }
    const email = allSettings.find(s => s.keyName === "emailVisibility");
    if (email) { setEmailSetting(email); p.email = email.value || "members"; }
    setPref(p);

    const msgAge = allSettings.find(s => s.keyName === "messagingMinimumAge");
    if (msgAge) { setMsgAgeSetting(msgAge); setMessagingMinimumAge(msgAge.value || "18"); }

    const hideSignIn = allSettings.find(s => s.keyName === "mobileHideSignInPrompt");
    if (hideSignIn) { setHideSignInSetting(hideSignIn); setHideSignInPrompt(hideSignIn.value === "true"); }
    const promptText = allSettings.find(s => s.keyName === "mobileSignInPromptText");
    if (promptText) { setSignInPromptTextSetting(promptText); setSignInPromptText(promptText.value || ""); }
    const reqText = allSettings.find(s => s.keyName === "mobileRequestEventText");
    if (reqText) { setRequestEventTextSetting(reqText); setRequestEventText(reqText.value || ""); }
    const tiles = allSettings.find(s => s.keyName === "mobileTileLayout");
    if (tiles) { setTileLayoutSetting(tiles); setTileLayout(tiles.value || "grid"); }
    const attendanceHome = allSettings.find(s => s.keyName === "mobileHomeAttendance");
    if (attendanceHome) { setHomeAttendanceSetting(attendanceHome); setHomeAttendance(attendanceHome.value === "true"); }
    const formsHome = allSettings.find(s => s.keyName === "mobileHomeForms");
    if (formsHome) { setHomeFormsSetting(formsHome); setHomeForms(formsHome.value === "true"); }
    const newsHome = allSettings.find(s => s.keyName === "mobileHomeNews");
    if (newsHome) { setHomeNewsSetting(newsHome); setHomeNews(newsHome.value === "true"); }
    const votdName = allSettings.find(s => s.keyName === "mobileVotdChurchName");
    if (votdName) { setVotdChurchNameSetting(votdName); setVotdChurchName(votdName.value === "true"); }
    const votdImage = allSettings.find(s => s.keyName === "mobileHomeVotdImage");
    if (votdImage) { setHomeVotdImageSetting(votdImage); setHomeVotdImage(votdImage.value === "true"); }
    const newsCat = allSettings.find(s => s.keyName === "mobileHomeNewsCategory");
    if (newsCat) { setNewsCategorySetting(newsCat); setNewsCategories(parseNewsCategories(newsCat.value)); }
    setLoaded(true);
  }, [churchId]);

  React.useEffect(() => { loadData(); }, [loadData]);

  const denied = useRequirePermission(Permissions.membershipApi.settings.edit);
  if (denied) return denied;

  const handlePrefChange = (name: string, value: string) => {
    setPref(prev => ({ ...prev, [name]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // These are all read through the public settings endpoint, so an existing row must be saved public too.
      const toSave = (existing: GenericSettingInterface | null, keyName: string, value: string): GenericSettingInterface => ({ ...(existing || { churchId, keyName }), public: 1, value });
      const approval = toSave(approvalSetting, "directoryApprovalGroupId", selectedGroupId);
      const visibility = toSave(visibilitySetting, "directoryVisibility", directoryVisibility);
      const defaultView = toSave(directoryViewSetting, "directoryDefaultView", directoryView);
      const addrSett = toSave(addressSetting, "addressVisibility", pref.address);
      const phoneSett = toSave(phoneSetting, "phoneVisibility", pref.phoneNumber);
      const emailSett = toSave(emailSetting, "emailVisibility", pref.email);
      const msgAge = toSave(msgAgeSetting, "messagingMinimumAge", messagingMinimumAge);
      const hideSignIn = toSave(hideSignInSetting, "mobileHideSignInPrompt", hideSignInPrompt ? "true" : "false");
      const promptText = toSave(signInPromptTextSetting, "mobileSignInPromptText", signInPromptText.trim());
      const requestText = toSave(requestEventTextSetting, "mobileRequestEventText", requestEventText.trim());
      const tiles = toSave(tileLayoutSetting, "mobileTileLayout", tileLayout);
      const attendanceHome = toSave(homeAttendanceSetting, "mobileHomeAttendance", homeAttendance ? "true" : "false");
      const formsHome = toSave(homeFormsSetting, "mobileHomeForms", homeForms ? "true" : "false");
      const newsHome = toSave(homeNewsSetting, "mobileHomeNews", homeNews ? "true" : "false");
      const newsCat = toSave(newsCategorySetting, "mobileHomeNewsCategory", serializeNewsCategories(newsCategories));
      const votdName = toSave(votdChurchNameSetting, "mobileVotdChurchName", votdChurchName ? "true" : "false");
      const votdImage = toSave(homeVotdImageSetting, "mobileHomeVotdImage", homeVotdImage ? "true" : "false");

      await ApiHelper.post("/settings", [
        approval, visibility, defaultView, addrSett, phoneSett, emailSett, msgAge, hideSignIn, promptText, requestText, tiles, attendanceHome, formsHome, newsHome, newsCat, votdName, votdImage
      ], "MembershipApi");
      // The app caches these settings, so refresh it for the home-screen prompt to update right away.
      clearSiteCache();
      setShowSaved(true);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  return (
    <MobileChrome title={Locale.label("mobile.b1MobilePage.title")} subtitle={Locale.label("mobile.b1MobilePage.subtitle")}>
      <AppInstallLink />
      <FormCard title={Locale.label("mobile.b1MobilePage.title")} icon="phone_iphone" onSave={handleSave} isSubmitting={saving} disabled={!loaded}>
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h3">{Locale.label("settings.directoryApprovalSettingsEdit.directoryApprovalGroup")}</Typography>
          <Tooltip title={Locale.label("settings.directoryApprovalSettingsEdit.forceMsg")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="groups">{Locale.label("settings.directoryApprovalSettingsEdit.groups")}</InputLabel>
              <Select labelId="groups" name="groups" label={Locale.label("settings.directoryApprovalSettingsEdit.groups")} value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
                <MenuItem value="">{Locale.label("settings.directoryApprovalSettingsEdit.none")}</MenuItem>
                {groups && groups.length > 0 ? (
                  groups.map(g => <MenuItem key={g.id} value={g.id}>{g.name}</MenuItem>)
                ) : (
                  <MenuItem value="" disabled>{Locale.label("settings.directoryApprovalSettingsEdit.noGroups")}</MenuItem>
                )}
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="directoryVisibility">{Locale.label("settings.directoryVisibility.label")}</InputLabel>
              <Select
                fullWidth
                labelId="directoryVisibility"
                label={Locale.label("settings.directoryVisibility.label")}
                name="directoryVisibility"
                value={directoryVisibility}
                onChange={(e) => setDirectoryVisibility(e.target.value)}>
                <MenuItem value="Staff">{Locale.label("settings.directoryVisibility.staff")}</MenuItem>
                <MenuItem value="Members">{Locale.label("settings.directoryVisibility.members")}</MenuItem>
                <MenuItem value="Regular Attendees">{Locale.label("settings.directoryVisibility.regularAttendees")}</MenuItem>
                <MenuItem value="Everyone">{Locale.label("settings.directoryVisibility.everyone")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="directoryDefaultView">{Locale.label("settings.directoryDefaultView.label")}</InputLabel>
              <Select
                fullWidth
                labelId="directoryDefaultView"
                label={Locale.label("settings.directoryDefaultView.label")}
                name="directoryDefaultView"
                value={directoryView}
                onChange={(e) => setDirectoryView(e.target.value)}>
                <MenuItem value="people">{Locale.label("settings.directoryDefaultView.people")}</MenuItem>
                <MenuItem value="households">{Locale.label("settings.directoryDefaultView.households")}</MenuItem>
              </Select>
              <FormHelperText>{Locale.label("settings.directoryDefaultView.hint")}</FormHelperText>
            </FormControl>
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h3">{Locale.label("settings.visibilityPrefSettingsEdit.visibilityPreference")}</Typography>
          <Tooltip title={Locale.label("settings.visibilityPrefSettingsEdit.forceMsg")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="address">{Locale.label("settings.visibilityPrefSettingsEdit.address")}</InputLabel>
              <Select fullWidth labelId="address" label={Locale.label("settings.visibilityPrefSettingsEdit.address")} name="address" value={pref.address} defaultValue="" onChange={(e) => handlePrefChange("address", e.target.value)}>
                <MenuItem value="everyone">{Locale.label("settings.visibilityPrefSettingsEdit.everyone")}</MenuItem>
                <MenuItem value="members">{Locale.label("settings.visibilityPrefSettingsEdit.members")}</MenuItem>
                <MenuItem value="groups">{Locale.label("settings.visibilityPrefSettingsEdit.groups")}</MenuItem>
                <MenuItem value="leaders">{Locale.label("settings.visibilityPrefSettingsEdit.leaders")}</MenuItem>
                <MenuItem value="staff">{Locale.label("settings.visibilityPrefSettingsEdit.staff")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="phone">{Locale.label("settings.visibilityPrefSettingsEdit.phoneNum")}</InputLabel>
              <Select fullWidth labelId="phone" label={Locale.label("settings.visibilityPrefSettingsEdit.phoneNum")} name="phoneNumber" value={pref.phoneNumber} defaultValue="" onChange={(e) => handlePrefChange("phoneNumber", e.target.value)}>
                <MenuItem value="everyone">{Locale.label("settings.visibilityPrefSettingsEdit.everyone")}</MenuItem>
                <MenuItem value="members">{Locale.label("settings.visibilityPrefSettingsEdit.members")}</MenuItem>
                <MenuItem value="groups">{Locale.label("settings.visibilityPrefSettingsEdit.groups")}</MenuItem>
                <MenuItem value="leaders">{Locale.label("settings.visibilityPrefSettingsEdit.leaders")}</MenuItem>
                <MenuItem value="staff">{Locale.label("settings.visibilityPrefSettingsEdit.staff")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid size={{ xs: 12, sm: 4 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="email">{Locale.label("settings.visibilityPrefSettingsEdit.email")}</InputLabel>
              <Select fullWidth labelId="email" label={Locale.label("settings.visibilityPrefSettingsEdit.email")} name="email" value={pref.email} defaultValue="" onChange={(e) => handlePrefChange("email", e.target.value)}>
                <MenuItem value="everyone">{Locale.label("settings.visibilityPrefSettingsEdit.everyone")}</MenuItem>
                <MenuItem value="members">{Locale.label("settings.visibilityPrefSettingsEdit.members")}</MenuItem>
                <MenuItem value="groups">{Locale.label("settings.visibilityPrefSettingsEdit.groups")}</MenuItem>
                <MenuItem value="leaders">{Locale.label("settings.visibilityPrefSettingsEdit.leaders")}</MenuItem>
                <MenuItem value="staff">{Locale.label("settings.visibilityPrefSettingsEdit.staff")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h3">{Locale.label("settings.messagingMinimumAge.label")}</Typography>
          <Tooltip title={Locale.label("settings.messagingMinimumAge.helpText")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="messagingMinimumAge">{Locale.label("settings.messagingMinimumAge.label")}</InputLabel>
              <Select
                fullWidth
                labelId="messagingMinimumAge"
                label={Locale.label("settings.messagingMinimumAge.label")}
                name="messagingMinimumAge"
                value={messagingMinimumAge}
                onChange={(e) => setMessagingMinimumAge(e.target.value)}>
                <MenuItem value="0">{Locale.label("settings.messagingMinimumAge.off")}</MenuItem>
                <MenuItem value="13">{Locale.label("settings.messagingMinimumAge.age13")}</MenuItem>
                <MenuItem value="16">{Locale.label("settings.messagingMinimumAge.age16")}</MenuItem>
                <MenuItem value="18">{Locale.label("settings.messagingMinimumAge.age18")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="h3">{Locale.label("mobile.b1MobilePage.signInPromptTitle")}</Typography>
          <Tooltip title={Locale.label("mobile.b1MobilePage.signInPromptHelp")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <FormControlLabel
          control={<Switch checked={!hideSignInPrompt} onChange={(e) => setHideSignInPrompt(!e.target.checked)} />}
          label={Locale.label("mobile.b1MobilePage.showSignInPrompt")}
          sx={{ mb: 2 }}
        />
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <TextField
              fullWidth
              size="small"
              label={Locale.label("mobile.b1MobilePage.signInPromptText")}
              placeholder={Locale.label("mobile.b1MobilePage.signInPromptPlaceholder")}
              value={signInPromptText}
              onChange={(e) => setSignInPromptText(e.target.value)}
              disabled={hideSignInPrompt}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 150 } }}
            />
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h3">{Locale.label("mobile.b1MobilePage.requestEventTitle")}</Typography>
          <Tooltip title={Locale.label("mobile.b1MobilePage.requestEventHelp")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12 }}>
            <TextField
              fullWidth
              size="small"
              multiline
              minRows={3}
              label={Locale.label("mobile.b1MobilePage.requestEventText")}
              placeholder={Locale.label("mobile.b1MobilePage.requestEventPlaceholder")}
              value={requestEventText}
              onChange={(e) => setRequestEventText(e.target.value)}
              slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 1000 } }}
            />
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 2 }}>
          <Typography variant="h3">{Locale.label("mobile.b1MobilePage.tileLayoutTitle")}</Typography>
          <Tooltip title={Locale.label("mobile.b1MobilePage.tileLayoutHelp")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Grid container spacing={2} sx={{ mb: 3 }}>
          <Grid size={{ xs: 12, sm: 6 }}>
            <FormControl fullWidth size="small">
              <InputLabel id="mobileTileLayout">{Locale.label("mobile.b1MobilePage.tileLayout")}</InputLabel>
              <Select
                fullWidth
                labelId="mobileTileLayout"
                label={Locale.label("mobile.b1MobilePage.tileLayout")}
                name="mobileTileLayout"
                value={tileLayout}
                onChange={(e) => setTileLayout(e.target.value)}>
                <MenuItem value="grid">{Locale.label("mobile.b1MobilePage.tileLayoutGrid")}</MenuItem>
                <MenuItem value="scroll">{Locale.label("mobile.b1MobilePage.tileLayoutScroll")}</MenuItem>
                <MenuItem value="autoscroll">{Locale.label("mobile.b1MobilePage.tileLayoutAutoScroll")}</MenuItem>
                <MenuItem value="list">{Locale.label("mobile.b1MobilePage.tileLayoutList")}</MenuItem>
                <MenuItem value="gridlist">{Locale.label("mobile.b1MobilePage.tileLayoutGridList")}</MenuItem>
                <MenuItem value="autoscrolllist">{Locale.label("mobile.b1MobilePage.tileLayoutAutoScrollList")}</MenuItem>
              </Select>
            </FormControl>
          </Grid>
        </Grid>
        <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
          <Typography variant="h3">{Locale.label("mobile.b1MobilePage.homeScreen")}</Typography>
          <Tooltip title={Locale.label("mobile.b1MobilePage.homeScreenHelp")} arrow>
            <Icon fontSize="small" sx={{ cursor: "pointer", color: "text.disabled", ml: 0.5 }}>help_outline</Icon>
          </Tooltip>
        </Stack>
        <Stack sx={{ mb: 1 }}>
          <FormControlLabel
            control={<Switch checked={homeAttendance} onChange={(e) => setHomeAttendance(e.target.checked)} data-testid="mobile-home-attendance-switch" />}
            label={Locale.label("mobile.b1MobilePage.showAttendanceOnHome")}
          />
          <FormControlLabel
            control={<Switch checked={homeForms} onChange={(e) => setHomeForms(e.target.checked)} data-testid="mobile-home-forms-switch" />}
            label={Locale.label("mobile.b1MobilePage.showFormsOnHome")}
          />
          <FormControlLabel
            control={<Switch checked={homeNews} onChange={(e) => setHomeNews(e.target.checked)} data-testid="mobile-home-news-switch" />}
            label={Locale.label("mobile.b1MobilePage.showNewsOnHome")}
          />
          <Typography variant="body2" color="text.secondary" sx={{ ml: 6 }}>{Locale.label("mobile.b1MobilePage.showNewsOnHomeHelp")}</Typography>
        </Stack>
        {homeNews && (
          <Grid container spacing={2} sx={{ mt: 1, mb: 1 }}>
            <Grid size={{ xs: 12, sm: 6 }}>
              <FormControl fullWidth size="small">
                <InputLabel id="mobileHomeNewsCategory" shrink>{Locale.label("mobile.b1MobilePage.newsCategories")}</InputLabel>
                <Select<string[]>
                  fullWidth
                  multiple
                  labelId="mobileHomeNewsCategory"
                  label={Locale.label("mobile.b1MobilePage.newsCategories")}
                  name="mobileHomeNewsCategory"
                  value={newsCategories}
                  displayEmpty
                  notched
                  renderValue={(selected) => (selected.length === 0 ? Locale.label("mobile.b1MobilePage.newsCategoryAll") : selected.join(", "))}
                  onChange={(e) => {
                    const next = Array.isArray(e.target.value) ? e.target.value : [e.target.value];
                    setNewsCategories(next.includes(ALL_NEWS) ? [] : next);
                  }}
                  data-testid="mobile-home-news-category">
                  <MenuItem value={ALL_NEWS}>{Locale.label("mobile.b1MobilePage.newsCategoryAll")}</MenuItem>
                  {/* Keep saved categories that have no published posts right now. */}
                  {[...newsCategories.filter(c => !postCategories.includes(c)), ...postCategories].map(c => (
                    <MenuItem key={c} value={c}>
                      <Checkbox size="small" checked={newsCategories.includes(c)} sx={{ p: 0, mr: 1 }} />
                      <ListItemText primary={c} />
                    </MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
          </Grid>
        )}
        <Typography variant="h3" sx={{ mt: 2, mb: 1 }}>{Locale.label("mobile.b1MobilePage.votdTitle")}</Typography>
        <Stack sx={{ mb: 1 }}>
          <FormControlLabel
            control={<Switch checked={homeVotdImage} onChange={(e) => setHomeVotdImage(e.target.checked)} data-testid="mobile-home-votd-image-switch" />}
            label={Locale.label("mobile.b1MobilePage.votdImageOnHome")}
          />
          <Typography variant="body2" color="text.secondary" sx={{ ml: 6, mb: 1 }}>{Locale.label("mobile.b1MobilePage.votdImageOnHomeHelp")}</Typography>
          <FormControlLabel
            control={<Switch checked={votdChurchName} onChange={(e) => setVotdChurchName(e.target.checked)} data-testid="mobile-votd-church-name-switch" />}
            label={Locale.label("mobile.b1MobilePage.votdChurchName")}
          />
          <Typography variant="body2" color="text.secondary" sx={{ ml: 6 }}>{Locale.label("mobile.b1MobilePage.votdChurchNameHelp")}</Typography>
        </Stack>
      </FormCard>
      <Snackbar open={showSaved} autoHideDuration={3000} onClose={() => setShowSaved(false)} message={Locale.label("common.saved")} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
    </MobileChrome>
  );
};
