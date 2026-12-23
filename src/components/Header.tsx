import { InstallAdmin } from "./InstallAdmin";
import { OpenMemberApp } from "./OpenMemberApp";
import { ApiHelper, Locale, Permissions, UserHelper } from "@churchapps/apphelper";
import React, { useEffect, useMemo } from "react";

import { SecondaryMenuHelper } from "../helpers/SecondaryMenuHelper";
import { canRecordAttendance, hasPlansEditAccess } from "../helpers";
import { canEditContent, canOpenRegistrations, canResolveApprovals } from "../helpers/calendarAccess";
import { canSeeBatches } from "../donations/batchAccess";
import { canImportMissingGifts } from "../donations/stripeGateway";
import { useQuery } from "@tanstack/react-query";
import type { GroupInterface, MemberPermissionInterface } from "@churchapps/helpers";
import { SiteHeader } from "@churchapps/apphelper";
import { ThemeMenuControls } from "./ThemeMenuControls";
import UserContext from "../UserContext";
import { useLocation, useNavigate } from "react-router-dom";
import { CommandPalette } from "./commandPalette/CommandPalette";

export const Header: React.FC = () => {
  const context = React.useContext(UserContext);
  const navigate = useNavigate();
  // Subscribe to route changes: the labels below are derived from the URL, and this header stays mounted across navigation.
  const location = useLocation();
  const formPermission = UserHelper.checkAccess(Permissions.membershipApi.forms.admin) || UserHelper.checkAccess(Permissions.membershipApi.forms.edit);
  const [donationError, setDonationError] = React.useState<boolean>(false);
  const [isFormMember, setIsFormMember] = React.useState<boolean>(false);
  const [isMinistryMember, setIsMinistryMember] = React.useState<boolean>(false);
  const canEditDonations = UserHelper.checkAccess(Permissions.givingApi.donations.edit);
  const gateways = useQuery<{ provider?: string }[]>({ queryKey: ["/gateways", "GivingApi"], placeholderData: [], enabled: canEditDonations });
  const canImport = canImportMissingGifts(gateways.data);

  useEffect(() => {
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) {
      ApiHelper.get("/eventLog/type/failed/", "GivingApi").then((data: { resolved?: boolean }[]) => {
        if (data?.length > 0 && data.find((error) => !error.resolved)) setDonationError(true);
      });
    }

    if (!formPermission && context?.person?.id) {
      ApiHelper.get("/memberpermissions/member/" + context.person?.id, "MembershipApi").then((data: MemberPermissionInterface[]) => setIsFormMember(data?.length > 0));
    }

    if (!hasPlansEditAccess()) {
      ApiHelper.get("/groups/my/ministry", "MembershipApi").then((data: GroupInterface[]) => setIsMinistryMember(data?.length > 0));
    }
  }, [formPermission, context?.person?.id]);

  const primaryMenu = useMemo(() => {
    const donationIcon = donationError ? "error" : "volunteer_activism";
    const menuItems: { url: string; icon: string; label: string }[] = [];
    menuItems.push({ url: "/", icon: "home", label: Locale.label("components.wrapper.dash") });
    if (UserHelper.checkAccess(Permissions.membershipApi.people.view)) menuItems.push({ url: "/people", icon: "person", label: Locale.label("components.wrapper.ppl") });
    else if (UserHelper.checkAccess(Permissions.membershipApi.people.viewNames) && canRecordAttendance()) menuItems.push({ url: "/groups", icon: "person", label: Locale.label("components.wrapper.ppl") });
    else if (formPermission || isFormMember) menuItems.push({ url: "/forms", icon: "person", label: Locale.label("components.wrapper.ppl") });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) menuItems.push({ url: "/donations", label: Locale.label("components.wrapper.don"), icon: donationIcon });
    else if (canSeeBatches()) menuItems.push({ url: "/donations/batches", label: Locale.label("components.wrapper.don"), icon: donationIcon });

    const canViewPlans = hasPlansEditAccess() || isMinistryMember;
    if (canViewPlans) menuItems.push({ url: "/serving", label: Locale.label("components.wrapper.serving"), icon: "assignment" });
    else menuItems.push({ url: "/serving/tasks", label: Locale.label("components.wrapper.serving"), icon: "assignment" });

    if (UserHelper.checkAccess(Permissions.contentApi.streamingServices.edit)) menuItems.push({ url: "/sermons", label: Locale.label("common.sermons"), icon: "live_tv" });
    if (UserHelper.checkAccess(Permissions.contentApi.content.edit)) menuItems.push({ url: "/site/pages", label: Locale.label("common.website"), icon: "language" });
    const calendarsUrl = canEditContent() ? "/calendars" : canResolveApprovals() ? "/calendars/approvals" : canOpenRegistrations() ? "/registrations" : "";
    if (calendarsUrl) menuItems.push({ url: calendarsUrl, label: Locale.label("helpers.secondaryMenuHelper.calendars"), icon: "calendar_month" });
    if (UserHelper.checkAccess(Permissions.contentApi.content.edit) || UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) menuItems.push({ url: "/mobile", label: Locale.label("common.mobile"), icon: "phone_iphone" });
    if (UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) menuItems.push({ url: "/settings", label: Locale.label("components.wrapper.set"), icon: "settings" });
    else if (UserHelper.checkAccess(Permissions.membershipApi.roles.view)) menuItems.push({ url: "/settings/roles", label: Locale.label("components.wrapper.set"), icon: "settings" });
    return menuItems;
  }, [donationError, formPermission, isFormMember, isMinistryMember]);
  /*
  const getSecondaryMenu = () => {
    const menuItems:{ url: string, label: string }[] = []
    menuItems.push({url: "/groups", label: Locale.label("components.wrapper.groups")});
    menuItems.push({url: "/people", label: Locale.label("components.wrapper.ppl")});
    if (UserHelper.checkAccess(Permissions.attendanceApi.attendance.viewSummary)) menuItems.push({url:"/attendance", label: Locale.label("components.wrapper.att")});
    return menuItems;
  }*/

  const getPrimaryLabel = () => {
    const path = location.pathname;
    let result = Locale.label("dashboard.dashboardPage.dash");
    if (path.startsWith("/people")) result = Locale.label("components.wrapper.ppl");
    else if (path.startsWith("/attendance")) result = Locale.label("components.wrapper.ppl");
    else if (path.startsWith("/groups")) result = Locale.label("components.wrapper.ppl");
    else if (path.startsWith("/forms")) result = Locale.label("components.wrapper.ppl");
    else if (path.startsWith("/donations")) result = Locale.label("components.wrapper.don");
    else if (path.startsWith("/serving") || location.search.indexOf("tag=") > -1) result = Locale.label("components.wrapper.serving");
    else if (path.startsWith("/sermons")) result = Locale.label("common.sermons");
    else if (path.startsWith("/calendars") || path.startsWith("/registrations")) result = Locale.label("helpers.secondaryMenuHelper.calendars");
    else if (path.startsWith("/site")) result = Locale.label("common.website");
    else if (path.startsWith("/mobile")) result = Locale.label("common.mobile");
    else if (path.startsWith("/reports")) result = Locale.label("reports.reportsPage.reports");
    else if (path.startsWith("/settings") || path.startsWith("/admin")) result = Locale.label("components.wrapper.set");
    else if (path.startsWith("/dashboard")) result = Locale.label("dashboard.dashboardPage.dash");
    return result;
  };

  const secondaryMenu = SecondaryMenuHelper.getSecondaryMenu(location.pathname, { formPermission, search: location.search, isMinistryMember, canImport });

  const paletteMenu = useMemo(() => primaryMenu.map((m) => ({ ...m, children: SecondaryMenuHelper.getSecondaryMenu(m.url, { formPermission, search: "", isMinistryMember, canImport }).menuItems })), [primaryMenu, formPermission, isMinistryMember, canImport]);

  const handleNavigate = (url: string) => {
    navigate(url);
  };

  useEffect(() => {
    const addTestIds = () => {
      // The shared header otherwise exposes only the notification count on phones.
      document.getElementById("user-menu-button")?.setAttribute("aria-label", Locale.label("profile.profilePage.accountMenu", "Account menu"));
      const urlToTestId: Record<string, string> = {
        "/": "nav-item-dashboard",
        "/dashboard": "nav-item-dashboard",
        "/people": "nav-item-people",
        "/groups": "nav-item-groups",
        "/donations": "nav-item-donations",
        "/serving": "nav-item-serving",
        "/serving/tasks": "nav-item-tasks",
        "/site": "nav-item-site",
        "/settings": "nav-item-settings",
        "/settings/roles": "nav-item-roles",
        "/attendance": "nav-item-attendance",
        "/forms": "nav-item-forms",
        "/admin": "nav-item-admin",
        "/donations/batches": "nav-item-batches",
        "/donations/funds": "nav-item-funds",
        "/serving/songs": "nav-item-songs",
        "/profile": "nav-item-profile",
        "/profile/devices": "nav-item-devices",
        "/mobile": "nav-item-mobile",
        "/site/pages": "nav-item-website",
        "/calendars": "nav-item-calendars",
        "/sermons": "nav-item-sermons"
      };

      const scopes = document.querySelectorAll("header:not(#page-header), .MuiDrawer-root");
      const navLinks = Array.from(scopes).flatMap((scope) => Array.from(scope.querySelectorAll('a[href^="/"], button[role="menuitem"], .MuiListItemButton-root')));
      navLinks.forEach((link) => {
        const href = link.getAttribute("href");
        if (href && urlToTestId[href]) {
          link.setAttribute("data-testid", urlToTestId[href]);
        }

        const text = link.textContent?.toLowerCase();
        if (text) {
          const textToTestId: Record<string, string> = {
            dashboard: "nav-item-dashboard",
            sunday: "nav-item-dashboard",
            people: "nav-item-people",
            groups: "nav-item-groups",
            donations: "nav-item-donations",
            plans: "nav-item-plans",
            tasks: "nav-item-tasks",
            roles: "nav-item-roles",
            settings: "nav-item-settings",
            attendance: "nav-item-attendance",
            forms: "nav-item-forms",
            "server admin": "nav-item-admin",
            batches: "nav-item-batches",
            funds: "nav-item-funds",
            songs: "nav-item-songs",
            profile: "nav-item-profile",
            devices: "nav-item-devices",
            mobile: "nav-item-mobile",
            website: "nav-item-website",
            sermons: "nav-item-sermons"
          };

          for (const [key, testId] of Object.entries(textToTestId)) {
            if (text.includes(key)) {
              link.setAttribute("data-testid", testId);
              break;
            }
          }
        }
      });
    };

    let timer = setTimeout(addTestIds, 100);
    let pending = false;

    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      timer = setTimeout(() => { pending = false; addTestIds(); }, 250);
    });
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, [primaryMenu, secondaryMenu]);

  /*<Typography variant="h6" noWrap>{UserHelper.currentUserChurch?.church?.name || ""}</Typography>*/
  return (
    <>
      <SiteHeader
        primaryMenuItems={primaryMenu}
        primaryMenuLabel={getPrimaryLabel()}
        secondaryMenuItems={[]}
        secondaryMenuLabel={secondaryMenu.label}
        context={context!}
        appName={"B1Admin"}
        onNavigate={handleNavigate}
        userMenuExtras={<><OpenMemberApp /><InstallAdmin /><ThemeMenuControls /></>}
      />
      <CommandPalette menu={paletteMenu} label={getPrimaryLabel()} page={secondaryMenu.label} />
    </>
  );
};
