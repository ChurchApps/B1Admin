import { clientLinks } from "./clientLinks";
import { useCallback, useEffect, useState } from "react";
import { type CampusInterface, type ChurchInterface, type DomainInterface, type GenericSettingInterface, type TextingProviderInterface } from "@churchapps/helpers";
import { type PaymentGatewaysInterface } from "../helpers/Interfaces";
import { type StorageProviderInterface } from "./components/StorageSettingsEdit";
import { UserHelper, Permissions, Locale, ApiHelper, Loading, DateHelper } from "@churchapps/apphelper";
import { useLocation, Link as RouterLink } from "react-router-dom";
import { PermissionDenied } from "../components";
import { Box, Link as MuiLink, Typography } from "@mui/material";
import { VerbRow } from "../components/ui";
import { Business as BusinessIcon, Tune as TuneIcon, VolunteerActivism as VolunteerActivismIcon, Sms as SmsIcon, Language as LanguageIcon, Code as CodeIcon, School as SchoolIcon, HowToReg as HowToRegIcon, Cloud as CloudIcon, Public as PublicIcon, ImportExport as ImportExportIcon, EventAvailable as EventAvailableIcon, VisibilityOff as VisibilityOffIcon, Extension as ExtensionIcon, DashboardCustomize as DashboardCustomizeIcon } from "@mui/icons-material";
import { useQuery } from "@tanstack/react-query";
import { SettingsLayout, SettingsRow, eyebrowSx } from "./components/SettingsPage";
import { type ConfigSection } from "./components/SettingsConfigList";
import { SectionNav } from "./components/SectionNav";
import { ChurchInfoSection } from "./components/ChurchInfoSection";
import { SettingsToggleSection } from "./components/SettingsToggleSection";
import { CampusesSection } from "./components/CampusesSection";
import { CustomProvidersSection } from "./components/CustomProvidersSection";
import { CustomizationsSection } from "./components/CustomizationsSection";
import { DeveloperSection } from "./components/DeveloperSection";
import { SupportContactSettingsEdit } from "./components/SupportContactSettingsEdit";
import { GivingSettingsEdit } from "./components/GivingSettingsEdit";
import { TextingSettingsEdit } from "./components/TextingSettingsEdit";
import { StorageSettingsEdit } from "./components/StorageSettingsEdit";
import { DomainSettingsEdit } from "./components/DomainSettingsEdit";
import { GradePromotionSettingsEdit } from "./components/GradePromotionSettingsEdit";
import { CheckinSettingsEdit } from "./components/CheckinSettingsEdit";
import { VolunteerSignupSettingsEdit } from "./components/VolunteerSignupSettingsEdit";
import { GivingPrivacySettingsEdit } from "./components/GivingPrivacySettingsEdit";
import { RegionSettingsEdit, regionName, regionSample } from "./components/RegionSettingsEdit";
import { WorshipDayHelper, weekdayName } from "../helpers/WorshipDayHelper";
import { CUSTOM_CONTENT_PROVIDERS_SETTING_KEY, parseCustomProvidersSetting } from "../helpers/CustomProvidersHelper";
import { useCustomizations, type CustomizationPackRow } from "../customizations";

const SECTION_KEYS = [
  "church-info", "general", "region", "giving", "texting", "storage", "content-providers", "domains", "grade-promotion", "check-ins", "volunteer-signup", "giving-privacy", "campuses", "customizations", "developer"
];

export const ManageChurch = () => {
  const location = useLocation();
  const rawHash = location.hash?.replace("#", "");
  // #webhooks (from the old /settings/webhooks route) opens the Developer section on its Webhooks tab.
  // #custom-fields (the retired Custom Fields section) lands on Customizations, which now owns custom fields and titles.
  const hash = rawHash === "webhooks" ? "developer" : rawHash === "custom-fields" ? "customizations" : rawHash;

  const jwt = ApiHelper.getConfig("MembershipApi").jwt;
  const churchId = UserHelper.currentUserChurch.church.id || "";

  const hasAccess = UserHelper.checkAccess(Permissions.membershipApi.settings.edit);
  const hasGiving = UserHelper.checkAccess(Permissions.givingApi.settings.edit);

  const [selected, setSelected] = useState(SECTION_KEYS.includes(hash) ? hash : "church-info");

  const church = useQuery<ChurchInterface>({
    queryKey: [`/churches/${churchId}?include=permissions`, "MembershipApi"],
    enabled: !!churchId
  });
  const settingsQ = useQuery<GenericSettingInterface[]>({ queryKey: ["/settings", "MembershipApi"], placeholderData: [], enabled: hasAccess });
  const gateways = useQuery<PaymentGatewaysInterface[]>({ queryKey: ["/gateways", "GivingApi"], placeholderData: [], enabled: hasGiving });
  const texting = useQuery<TextingProviderInterface[]>({ queryKey: ["/texting/providers", "MessagingApi"], placeholderData: [], enabled: hasAccess });
  const storage = useQuery<StorageProviderInterface[]>({ queryKey: ["/storage/providers", "ContentApi"], placeholderData: [], enabled: hasAccess });
  const domains = useQuery<DomainInterface[]>({ queryKey: ["/domains", "MembershipApi"], placeholderData: [], enabled: hasAccess });
  const campuses = useQuery<CampusInterface[]>({ queryKey: ["/campuses", "MembershipApi"], placeholderData: [], enabled: hasAccess });
  // Same key as CustomizationsSection's list; retry: false so an API without customizations just shows "none".
  const customizationPacks = useQuery<CustomizationPackRow[]>({ queryKey: ["/customizations", "MembershipApi"], enabled: hasAccess, retry: false });
  const { safeMode } = useCustomizations();

  useEffect(() => {
    if (!hash || church.isLoading) return;
    document.getElementById(`section-${hash}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [hash, church.isLoading]);

  // Router navigation remounts the whole Authenticated layout (it re-renders on every location change), wiping open editors, so the hash is written directly.
  const selectSection = (key: string) => {
    setSelected(key);
    window.history.replaceState(window.history.state, "", `#${key}`);
    document.getElementById(`section-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const handleSaved = useCallback(() => {
    church.refetch();
    settingsQ.refetch();
    gateways.refetch();
    texting.refetch();
    storage.refetch();
    domains.refetch();
  }, [church, settingsQ, gateways, texting, storage, domains]);

  if (!hasAccess) return <PermissionDenied permissions={[Permissions.membershipApi.settings.edit]} />;
  if (church.isLoading) return <Loading />;
  if (!church.data) return <div>{Locale.label("settings.manageChurch.noData")}</div>;

  const supportContact = (settingsQ.data || []).find((s) => s.keyName === "supportContact")?.value;
  const region = DateHelper.normalizeLocale((settingsQ.data || []).find((s) => s.keyName === "region")?.value);
  const localPhones = (settingsQ.data || []).find((s) => s.keyName === "phoneFormat")?.value === "local";
  const worshipDay = WorshipDayHelper.parse((settingsQ.data || []).find((s) => s.keyName === "worshipDay")?.value);
  const regionSubtitle = regionName(region) + (localPhones ? " · " + Locale.label("settings.landing.phoneLocalSubtitle") : "") + (worshipDay !== 0 ? " · " + weekdayName(worshipDay) : "");
  const gateway = (gateways.data || [])[0];
  const textingProvider = (texting.data || [])[0]?.provider;
  const domainList = domains.data || [];
  const campusCount = (campuses.data || []).length;
  const gradePromotionDate = (settingsQ.data || []).find((s) => s.keyName === "gradePromotionDate")?.value;
  const ratioEnforcement = (settingsQ.data || []).find((s) => s.keyName === "ratioEnforcement")?.value === "block" ? "block" : "warn";
  const checkinsSubtitle = Locale.label("settings.checkinSettingsEdit." + ratioEnforcement);
  const volunteerSignupNextOnly = (settingsQ.data || []).find((s) => s.keyName === "volunteerSignupNextOnly")?.value === "true";
  const volunteerSignupSubtitle = Locale.label(volunteerSignupNextOnly ? "settings.landing.volunteerSignupOn" : "settings.landing.volunteerSignupOff");
  const hideGivingOnPerson = (settingsQ.data || []).find((s) => s.keyName === "hideGivingOnPerson")?.value === "true";
  const givingPrivacySubtitle = Locale.label(hideGivingOnPerson ? "settings.landing.givingPrivacyOn" : "settings.landing.givingPrivacyOff");
  const gradePromotionSubtitle = gradePromotionDate
    ? Locale.label("settings.landing.gradePromotionOn").replace("{date}", new Date(2000, Number(gradePromotionDate.split("-")[0]) - 1, Number(gradePromotionDate.split("-")[1])).toLocaleDateString(DateHelper.locale, { month: "long", day: "numeric" }))
    : Locale.label("settings.landing.gradePromotionOff");

  const domainsSubtitle = domainList.length === 0
    ? Locale.label("settings.landing.domainsNone")
    : domainList.length === 1
      ? Locale.label("settings.landing.domainsOne")
      : Locale.label("settings.landing.domainsCount").replace("{count}", String(domainList.length));
  const campusesSubtitle = campusCount === 0
    ? Locale.label("settings.landing.campusesSubtitle")
    : campusCount === 1
      ? Locale.label("settings.landing.campusesOne")
      : Locale.label("settings.landing.campusesCount").replace("{count}", String(campusCount));
  const givingSubtitle = gateway
    ? Locale.label("settings.landing.givingProvider").replace("{provider}", gateway.provider || "").replace("{currency}", (gateway.currency || "").toUpperCase())
    : Locale.label("settings.landing.notConfigured");
  const textingNames: Record<string, string> = {
    clearstream: Locale.label("settings.textingSettingsEdit.clearstream"),
    textinchurch: Locale.label("settings.textingSettingsEdit.textInChurch"),
    nalo: Locale.label("settings.textingSettingsEdit.nalo"),
    twilio: Locale.label("settings.textingSettingsEdit.twilio"),
    ministrystuff: Locale.label("settings.textingSettingsEdit.ministryStuff")
  };
  const textingName = textingProvider ? (textingNames[String(textingProvider).toLowerCase()] || textingProvider) : "";
  const textingSubtitle = textingName || Locale.label("settings.landing.notConfigured");
  const storageProviderName = (storage.data || []).find((p) => p.enabled)?.provider;
  const storageNames: Record<string, string> = { ministrystuff: "MinistryStuff", googledrive: "Google Drive", dropbox: "Dropbox", onedrive: "OneDrive", s3: "S3" };
  const storageSubtitle = (storageProviderName && storageNames[storageProviderName]) || Locale.label("settings.storageSettingsEdit.churchAppsFree");
  const customProvidersRaw = (settingsQ.data || []).find((s) => s.keyName === CUSTOM_CONTENT_PROVIDERS_SETTING_KEY)?.value;
  const customProviderCount = parseCustomProvidersSetting(customProvidersRaw).length;
  const customProvidersSubtitle = customProviderCount === 0
    ? (Locale.label("settings.landing.customProvidersNone") || "No custom providers")
    : customProviderCount === 1
      ? (Locale.label("settings.landing.customProvidersOne") || "1 custom provider")
      : (Locale.label("settings.landing.customProvidersCount") || "{count} custom providers").replace("{count}", String(customProviderCount));
  const packList = Array.isArray(customizationPacks.data) ? customizationPacks.data : [];
  const enabledPackCount = packList.filter((p) => p.enabled).length;
  const customizationsSubtitle = safeMode
    ? Locale.label("settings.landing.customizationsSafeMode", "Safe Mode on (packs paused)")
    : packList.length === 0
      ? Locale.label("settings.landing.customizationsNone", "No customization packs")
      : (packList.length === 1
        ? Locale.label("settings.landing.customizationsOne", "1 customization pack · {enabled} enabled")
        : Locale.label("settings.landing.customizationsCount", "{count} customization packs · {enabled} enabled")
      ).replace("{count}", String(packList.length)).replace("{enabled}", String(enabledPackCount));

  const sections: ConfigSection[] = [
    { key: "church-info", title: Locale.label("settings.churchSettingsEdit.churchInfo"), subtitle: church.data.name || Locale.label("settings.churchSettingsEdit.churchInfoSubtitle"), icon: <BusinessIcon />, color: "primary", status: "ok" },
    { key: "general", title: Locale.label("settings.churchSettingsEdit.general"), subtitle: Locale.label("settings.supportContactSettingsEdit.supportContact"), icon: <TuneIcon />, color: "secondary" },
    { key: "region", title: Locale.label("settings.regionSettingsEdit.title"), subtitle: regionSubtitle, icon: <PublicIcon />, color: "info" },
    ...(hasGiving ? [{ key: "giving", title: Locale.label("settings.givingSettingsEdit.giving"), subtitle: givingSubtitle, icon: <VolunteerActivismIcon />, color: "success", status: gateway ? "ok" : "todo" } as ConfigSection] : []),
    { key: "texting", title: Locale.label("settings.churchSettingsEdit.textingTitle"), subtitle: textingSubtitle, icon: <SmsIcon />, color: "warning", status: textingProvider ? "ok" : "todo" },
    { key: "storage", title: Locale.label("settings.storageSettingsEdit.title"), subtitle: storageSubtitle, icon: <CloudIcon />, color: "info" },
    { key: "content-providers", title: Locale.label("settings.customProviders.title") || "Content Providers", subtitle: customProvidersSubtitle, icon: <ExtensionIcon />, color: "secondary" },
    { key: "domains", title: Locale.label("settings.domainSettingsEdit.domains"), subtitle: domainsSubtitle, icon: <LanguageIcon />, color: "info", status: domainList.length ? "ok" : "todo" },
    { key: "grade-promotion", title: Locale.label("settings.gradePromotionSettingsEdit.title"), subtitle: gradePromotionSubtitle, icon: <SchoolIcon />, color: "secondary" },
    { key: "check-ins", title: Locale.label("settings.checkinSettingsEdit.title"), subtitle: checkinsSubtitle, icon: <HowToRegIcon />, color: "info" },
    { key: "volunteer-signup", title: Locale.label("settings.volunteerSignupSettingsEdit.title"), subtitle: volunteerSignupSubtitle, icon: <EventAvailableIcon />, color: "success" },
    { key: "giving-privacy", title: Locale.label("settings.givingPrivacySettingsEdit.title"), subtitle: givingPrivacySubtitle, icon: <VisibilityOffIcon />, color: "success" },
    { key: "campuses", title: Locale.label("settings.campuses.campuses"), subtitle: campusesSubtitle, icon: <BusinessIcon />, color: "primary" },
    { key: "customizations", title: Locale.label("settings.customizations.title", "Customizations"), subtitle: customizationsSubtitle, icon: <DashboardCustomizeIcon />, color: "secondary" },
    { key: "developer", title: Locale.label("settings.developer.title"), subtitle: Locale.label("settings.landing.developerSubtitle"), icon: <CodeIcon />, color: "secondary" }
  ];

  const activeKey = sections.some((s) => s.key === selected) ? selected : "church-info";

  const givingView = gateway ? (
    <Box>
      <SettingsRow label={Locale.label("settings.givingSettingsEdit.prov")} value={gateway.provider} />
      <SettingsRow label={Locale.label("settings.givingSettingsEdit.currency")} value={(gateway.currency || "").toUpperCase()} />
    </Box>
  ) : (
    <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>{Locale.label("settings.landing.notConfigured")}</Typography>
  );

  const domainsView = domainList.length > 0 ? (
    <Box>
      {domainList.map((d) => <Typography key={d.id || d.domainName} variant="body2" sx={{ py: 0.75 }}>{d.domainName}</Typography>)}
    </Box>
  ) : (
    <Typography variant="body2" color="text.secondary" sx={{ py: 1 }}>{Locale.label("settings.landing.domainsNone")}</Typography>
  );

  const renderSection = (key: string) => {
    switch (key) {
      case "church-info":
        return <ChurchInfoSection church={church.data} onSaved={handleSaved} />;
      case "general":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.churchSettingsEdit.general")}
            headerIcon="tune"
            data-testid="settings-general"
            view={<SettingsRow label={Locale.label("settings.supportContactSettingsEdit.supportContact")} value={supportContact || Locale.label("settings.landing.notSet")} />}
            renderEdit={(saveTrigger, onSaveComplete) => <SupportContactSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "region":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.regionSettingsEdit.title")}
            headerIcon="public"
            data-testid="settings-region"
            view={(
              <Box>
                <SettingsRow label={Locale.label("settings.regionSettingsEdit.region")} value={regionName(region)} />
                <SettingsRow label={Locale.label("settings.regionSettingsEdit.dateFormat")} value={regionSample(region)} />
                <SettingsRow label={Locale.label("settings.regionSettingsEdit.phoneFormat")} value={Locale.label(localPhones ? "settings.landing.phoneLocalSubtitle" : "settings.regionSettingsEdit.phoneInternational")} />
                <SettingsRow label={Locale.label("settings.regionSettingsEdit.worshipDay", "Worship day")} value={weekdayName(worshipDay)} />
              </Box>
            )}
            renderEdit={(saveTrigger, onSaveComplete) => <RegionSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "giving":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.givingSettingsEdit.giving")}
            headerIcon="volunteer_activism"
            data-testid="settings-giving"
            view={givingView}
            renderEdit={(saveTrigger, onSaveComplete) => <GivingSettingsEdit churchId={churchId} churchInfo={church.data} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "texting":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.churchSettingsEdit.textingTitle")}
            headerIcon="sms"
            data-testid="settings-texting"
            view={<SettingsRow label={Locale.label("settings.textingSettingsEdit.provider")} value={textingSubtitle} />}
            renderEdit={(saveTrigger, onSaveComplete) => <TextingSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "storage":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.storageSettingsEdit.title")}
            headerIcon="cloud"
            data-testid="settings-storage"
            view={<SettingsRow label={Locale.label("settings.storageSettingsEdit.provider")} value={storageSubtitle} />}
            renderEdit={(saveTrigger, onSaveComplete) => <StorageSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "content-providers":
        return <CustomProvidersSection churchId={churchId} rawSetting={customProvidersRaw} onUpdated={handleSaved} />;
      case "domains":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.domainSettingsEdit.domains")}
            headerIcon="language"
            data-testid="settings-domains"
            view={domainsView}
            renderEdit={(saveTrigger, onSaveComplete) => <DomainSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
            // Every domain write waits on the proxy sync, so a multi-domain save can run well past 15s.
            saveTimeoutMs={60000}
          />
        );
      case "grade-promotion":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.gradePromotionSettingsEdit.title")}
            headerIcon="school"
            data-testid="settings-grade-promotion"
            view={<SettingsRow label={Locale.label("settings.gradePromotionSettingsEdit.title")} value={gradePromotionSubtitle} />}
            renderEdit={(saveTrigger, onSaveComplete) => <GradePromotionSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "check-ins":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.checkinSettingsEdit.title")}
            headerIcon="how_to_reg"
            data-testid="settings-check-ins"
            view={<>
              <SettingsRow label={Locale.label("settings.checkinSettingsEdit.ratioEnforcement")} value={checkinsSubtitle} />
              <Typography component={RouterLink} to="/mobile/checkin" variant="body2" sx={{ display: "inline-block", mt: 1, color: "var(--link)" }}>{Locale.label("settings.checkinSettingsEdit.kioskLink")}</Typography>
            </>}
            renderEdit={(saveTrigger, onSaveComplete) => <CheckinSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "volunteer-signup":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.volunteerSignupSettingsEdit.title")}
            headerIcon="event_available"
            data-testid="settings-volunteer-signup"
            view={<SettingsRow label={Locale.label("settings.volunteerSignupSettingsEdit.weeksShown")} value={volunteerSignupSubtitle} />}
            renderEdit={(saveTrigger, onSaveComplete) => <VolunteerSignupSettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "giving-privacy":
        return (
          <SettingsToggleSection
            headerText={Locale.label("settings.givingPrivacySettingsEdit.title")}
            headerIcon="visibility_off"
            data-testid="settings-giving-privacy"
            view={<SettingsRow label={Locale.label("settings.givingPrivacySettingsEdit.shown")} value={givingPrivacySubtitle} />}
            renderEdit={(saveTrigger, onSaveComplete) => <GivingPrivacySettingsEdit churchId={churchId} saveTrigger={saveTrigger} onSaveComplete={onSaveComplete} />}
            onSaved={handleSaved}
          />
        );
      case "campuses":
        return <CampusesSection />;
      case "customizations":
        // Settings is never manifest-customizable (no CustomSlots here), so a broken pack can always be fixed from this page.
        return <CustomizationsSection />;
      case "developer":
        return <DeveloperSection initialTab={rawHash === "webhooks" ? "webhooks" : undefined} />;
      default:
        return null;
    }
  };

  const address = [church.data.address1, church.data.address2, church.data.city, [church.data.state, church.data.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  const links = clientLinks(process.env.REACT_APP_STAGE === "selfhost" || import.meta.env.VITE_LOCAL_STACK === "1", import.meta.env.VITE_SELFHOST_TRANSFER, import.meta.env.VITE_SELFHOST_CHECKIN, churchId, jwt);

  return (
    <SettingsLayout
      eyebrow={Locale.label("components.wrapper.set")}
      title={church.data.name || Locale.label("settings.manageChurch.title")}
      subtitle={(
        <>
          {church.data.subDomain ? `${church.data.subDomain}.b1.church` : Locale.label("settings.manageChurch.subtitle")}
          {address && <Box component="span" data-testid="church-address" sx={{ display: "block", mt: 0.5 }}>{address}</Box>}
        </>
      )}
      verbs={(links.transfer || links.checkin) && (
        <VerbRow>
          {links.transfer && <MuiLink href={links.transfer} target="_blank" rel="noreferrer noopener" underline="hover" sx={{ typography: "body2", fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 0.75 }}><ImportExportIcon sx={{ fontSize: 18 }} />{Locale.label("settings.manageChurch.imEx")}</MuiLink>}
          {links.checkin && <MuiLink href={links.checkin} target="_blank" rel="noreferrer noopener" underline="hover" sx={{ typography: "body2", fontWeight: 600 }}>B1Checkin</MuiLink>}
        </VerbRow>
      )}
      nav={<SectionNav hideOnMobile label={Locale.label("settings.landing.configuration")} sections={sections} selected={activeKey} onSelect={selectSection} />}>
      {sections.map((s) => (
        <Box key={s.key} id={`section-${s.key}`} className="om-section" sx={{ scrollMarginTop: 24, mb: 3 }}>
          {s.key === "developer" && <Typography sx={{ ...eyebrowSx, mb: 1 }}>{s.title}</Typography>}
          {renderSection(s.key)}
        </Box>
      ))}
    </SettingsLayout>
  );
};
