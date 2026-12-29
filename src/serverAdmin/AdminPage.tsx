import React from "react";
import { useSearchParams } from "react-router-dom";
import { Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import { Church as ChurchIcon, ShowChart as ScorecardIcon, Book as TranslationIcon, HealthAndSafety as HealthIcon, SwitchAccount as ImpersonateIcon, PersonSearch as UsersIcon, Schedule as JobsIcon, Inventory2 as CommonsIcon, Storage as MigrationsIcon, Today as TodayIcon } from "@mui/icons-material";
import { ScorecardTab } from "./components/ScorecardTab";
import { ChurchesTab } from "./components/ChurchesTab";
import { TranslationTab } from "./components/TranslationTab";
import { ImpersonateTab } from "./components/ImpersonateTab";
import { ServerHealthTab } from "./components/ServerHealthTab";
import { UsersTab } from "./components/UsersTab";
import { JobsTab } from "./components/JobsTab";
import { CommonsTab } from "./components/CommonsTab";
import { TodayTab } from "./components/TodayTab";
import { MigrationsTab } from "./components/MigrationsTab";
import { type ConfigSection } from "../settings/components/SettingsConfigList";
import { SectionNav } from "../settings/components/SectionNav";
import { SettingsLayout, SettingsPage } from "../settings/components/SettingsPage";
import { useRequirePermission } from "../hooks";
import { CommonsApi, type CommonsAdminStatus } from "./commonsApi";

const SECTION_KEYS = [
  "today",
  "churches",
  "users",
  "impersonate",
  "jobs",
  "commons",
  "scorecard",
  "translation",
  "serverHealth",
  "migrations"
] as const;

export const AdminPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [pendingCount, setPendingCount] = React.useState(0);
  const [commonsStatus, setCommonsStatus] = React.useState<CommonsAdminStatus>({});
  const denied = useRequirePermission(Permissions.membershipApi.server.admin);

  const tabParam = searchParams.get("tab") || "";
  const selectedTab = (SECTION_KEYS as readonly string[]).includes(tabParam) ? tabParam : "churches";

  const onSelect = (key: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", key);
    setSearchParams(next);
  };

  React.useEffect(() => {
    if (!UserHelper.checkAccess(Permissions.membershipApi.server.admin)) return;
    let cancelled = false;
    const load = async () => {
      try {
        const status: CommonsAdminStatus = await CommonsApi.get("/admin/status");
        if (!cancelled && status) setCommonsStatus(status);
        if (typeof status?.pendingCount === "number") {
          if (!cancelled) setPendingCount(status.pendingCount);
          return;
        }
      } catch { /* fall back to the queue length */ }
      try {
        const rows = await CommonsApi.get("/admin/submissions?status=pending");
        if (!cancelled) setPendingCount(Array.isArray(rows) ? rows.length : 0);
      } catch {
        if (!cancelled) setPendingCount(0);
      }
    };
    load();
    return () => { cancelled = true; };
  }, []);

  if (denied) return denied;

  const getCurrentTab = () => {
    switch (selectedTab) {
      case "today": return <TodayTab key="today" />;
      case "churches": return <ChurchesTab key="churches" />;
      case "users": return <UsersTab key="users" />;
      case "impersonate": return <ImpersonateTab key="impersonate" />;
      case "jobs": return <JobsTab key="jobs" />;
      case "commons": return <CommonsTab key="commons" musicEditor={!!commonsStatus.musicEditor && !commonsStatus.admin} />;
      case "scorecard": return <ScorecardTab key="scorecard" />;
      case "translation": return <TranslationTab key="translation" />;
      case "serverHealth": return <ServerHealthTab key="serverHealth" />;
      case "migrations": return <MigrationsTab key="migrations" />;
      default: return <div></div>;
    }
  };

  const sections: ConfigSection[] = [
    { key: "today", title: Locale.label("serverAdmin.todayTab.title", "Today"), subtitle: Locale.label("serverAdmin.todayTab.subtitle", "What needs a person now."), icon: <TodayIcon />, color: "primary" },
    { key: "churches", title: Locale.label("serverAdmin.adminPage.churches"), subtitle: Locale.label("serverAdmin.adminPage.churchesSubtitle"), icon: <ChurchIcon />, color: "primary" },
    { key: "users", title: Locale.label("serverAdmin.adminPage.users"), subtitle: Locale.label("serverAdmin.adminPage.usersSubtitle"), icon: <UsersIcon />, color: "primary" },
    { key: "impersonate", title: Locale.label("serverAdmin.adminPage.impersonateUser"), subtitle: Locale.label("serverAdmin.adminPage.impersonateSubtitle"), icon: <ImpersonateIcon />, color: "secondary" },
    { key: "jobs", title: Locale.label("serverAdmin.adminPage.jobs"), subtitle: Locale.label("serverAdmin.adminPage.jobsSubtitle"), icon: <JobsIcon />, color: "info" },
    { key: "commons", title: Locale.label("serverAdmin.adminPage.commons"), subtitle: Locale.label("serverAdmin.adminPage.commonsSubtitle"), icon: <CommonsIcon />, color: "warning", count: pendingCount },
    { key: "scorecard", title: Locale.label("serverAdmin.adminPage.scorecard", "Scorecard"), subtitle: Locale.label("serverAdmin.adminPage.scorecardSubtitle", "Active churches, new churches, and cost by month"), icon: <ScorecardIcon />, color: "info" },
    { key: "translation", title: Locale.label("serverAdmin.adminPage.translationLookups"), subtitle: Locale.label("serverAdmin.adminPage.translationSubtitle"), icon: <TranslationIcon />, color: "warning" },
    { key: "serverHealth", title: Locale.label("serverAdmin.adminPage.serverHealth"), subtitle: Locale.label("serverAdmin.adminPage.serverHealthSubtitle"), icon: <HealthIcon />, color: "success" },
    { key: "migrations", title: Locale.label("serverAdmin.adminPage.migrations"), subtitle: Locale.label("serverAdmin.adminPage.migrationsSubtitle"), icon: <MigrationsIcon />, color: "warning" }
  ];

  const groups = [
    { label: Locale.label("serverAdmin.adminPage.groupDirectory", "Directory"), keys: ["churches", "users", "impersonate"] },
    { label: Locale.label("serverAdmin.adminPage.groupOperations", "Operations"), keys: ["today", "jobs", "commons", "scorecard"] },
    { label: Locale.label("serverAdmin.adminPage.groupSystem", "System"), keys: ["translation", "serverHealth", "migrations"] }
  ];

  return (
    <SettingsPage>
      <SettingsLayout
        title={Locale.label("serverAdmin.adminPage.servAdmin")}
        subtitle={Locale.label("serverAdmin.adminPage.subtitle")}
        nav={<SectionNav sections={sections} selected={selectedTab} onSelect={onSelect} groups={groups} hideSubtitles />}>
        {getCurrentTab()}
      </SettingsLayout>
    </SettingsPage>
  );
};
