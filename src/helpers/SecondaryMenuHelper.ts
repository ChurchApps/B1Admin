import { Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { hasPlansEditAccess } from "./PlanPermissionHelper";
import { canSeeBatches } from "../donations/batchAccess";
import { canEditContent, canOpenRegistrations, canResolveApprovals } from "./calendarAccess";

export interface SecondaryMenuData {
  formPermission?: boolean;
  search?: string;
  isMinistryMember?: boolean;
  canImport?: boolean;
}

interface MenuItem {
  url: string;
  label: string;
  icon?: string;
}

export class SecondaryMenuHelper {
  static getSecondaryMenu = (path: string, data: SecondaryMenuData) => {
    let result: { menuItems: MenuItem[]; label: string } = { menuItems: [], label: "" };

    if (path.startsWith("/people") || path.startsWith("/groups") || path.startsWith("/attendance") || path.startsWith("/forms")) result = this.getPeopleMenu(path, data);
    else if (path.startsWith("/mobile")) result = this.getMobileMenu(path);
    else if (path.startsWith("/settings") || path.startsWith("/admin")) result = this.getSettingsMenu(path);
    else if (path.startsWith("/serving")) result = this.getServingMenu(path, data);
    else if (path.startsWith("/donations")) result = this.getDonationsMenu(path, data);
    else if (path.startsWith("/calendars") || path.startsWith("/registrations")) result = this.getCalendarMenu(path);
    else if (path.startsWith("/site")) result = this.getSiteMenu(path);
    else if (path.startsWith("/sermons")) result = this.getSermonsMenu(path);
    else if (path.startsWith("/profile")) result = this.getProfileMenu(path);
    else if (path === "/" || path.startsWith("/dashboard")) result = this.getDashboardMenu();
    return result;
  };

  static getPeopleMenu = (path: string, data: SecondaryMenuData) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    if (UserHelper.checkAccess(Permissions.membershipApi.people.view)) menuItems.push({ url: "/people", label: Locale.label("components.wrapper.ppl"), icon: "person" });
    menuItems.push({ url: "/groups", label: Locale.label("components.wrapper.groups"), icon: "groups" });
    if (UserHelper.checkAccess(Permissions.attendanceApi.attendance.viewSummary)) menuItems.push({ url: "/attendance", label: Locale.label("components.wrapper.att"), icon: "calendar_month" });
    if (data?.formPermission) menuItems.push({ url: "/forms", label: Locale.label("components.wrapper.forms"), icon: "description" });
    // Notes overview: person notes need people.edit, group notes are for that group's leaders.
    if (UserHelper.checkAccess(Permissions.membershipApi.people.edit) || UserHelper.currentUserChurch?.groups?.some((g) => g.leader)) menuItems.push({ url: "/people/notes", label: Locale.label("people.notesPage.title"), icon: "sticky_note_2" });

    if (path.startsWith("/groups") && data?.search?.includes("tag=team")) label = Locale.label("components.wrapper.teams");
    else if (path.startsWith("/groups")) label = Locale.label("components.wrapper.groups");
    else if (path.startsWith("/people/demographics")) label = Locale.label("people.demographics.title");
    else if (path.startsWith("/people/notes")) label = Locale.label("people.notesPage.title");
    else if (path.startsWith("/people")) label = Locale.label("components.wrapper.ppl");
    else if (path.startsWith("/attendance")) label = Locale.label("components.wrapper.att");
    else if (path.startsWith("/forms")) label = Locale.label("components.wrapper.forms");

    return { menuItems, label };
  };

  static getSettingsMenu = (path: string) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    if (UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) menuItems.push({ url: "/settings", label: Locale.label("components.wrapper.set"), icon: "settings" });
    if (UserHelper.checkAccess(Permissions.membershipApi.roles.view)) menuItems.push({ url: "/settings/roles", label: Locale.label("settings.roles.roles"), icon: "lock" });
    if (UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) {
      menuItems.push({ url: "/settings/email-templates", label: Locale.label("settings.emailTemplatesPage.title"), icon: "mail" });
      menuItems.push({ url: "/settings/audit-log", label: Locale.label("settings.manageChurch.auditLog"), icon: "history" });
      menuItems.push({ url: "/settings/batches", label: Locale.label("settings.manageChurch.batches"), icon: "layers" });
    }
    if (UserHelper.checkAccess(Permissions.membershipApi.server.admin)) menuItems.push({ url: "/admin", label: Locale.label("components.wrapper.servAdmin"), icon: "admin_panel_settings" });

    if (path.startsWith("/settings/roles") || path.startsWith("/settings/role")) label = Locale.label("settings.roles.roles");
    else if (path.startsWith("/settings/email-templates")) label = Locale.label("settings.emailTemplatesPage.title");
    else if (path.startsWith("/settings/audit-log")) label = Locale.label("settings.manageChurch.auditLog");
    else if (path.startsWith("/settings/batches")) label = Locale.label("settings.manageChurch.batches");
    else if (path.startsWith("/settings")) label = Locale.label("components.wrapper.set");
    else if (path.startsWith("/admin")) label = Locale.label("components.wrapper.servAdmin");

    return { menuItems, label };
  };

  static getMobileMenu = (path: string) => {
    const menuItems: MenuItem[] = [];
    let label: string = Locale.label("common.mobile");
    if (UserHelper.checkAccess(Permissions.contentApi.content.edit)) menuItems.push({ url: "/mobile/navigation", label: Locale.label("common.navigation"), icon: "menu" });
    if (UserHelper.checkAccess(Permissions.membershipApi.settings.edit)) {
      menuItems.push({ url: "/mobile/theme", label: Locale.label("common.appTheme"), icon: "palette" });
      menuItems.push({ url: "/mobile/b1-mobile", label: Locale.label("common.b1Mobile"), icon: "phone_android" });
      menuItems.push({ url: "/mobile/checkin", label: Locale.label("common.b1CheckIn"), icon: "qr_code" });
      menuItems.push({ url: "/mobile/checkin/labels", label: Locale.label("common.labels"), icon: "label" });
    }
    if (UserHelper.checkAccess(Permissions.contentApi.content.edit) || UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit)) {
      menuItems.push({ url: "/mobile/notifications", label: Locale.label("mobile.pushNotifications.title", "Push Notifications"), icon: "notifications_active" });
    }

    if (path.startsWith("/mobile/theme")) label = Locale.label("common.appTheme");
    else if (path.startsWith("/mobile/b1-mobile")) label = Locale.label("common.b1Mobile");
    else if (path.startsWith("/mobile/checkin/labels")) label = Locale.label("common.labels");
    else if (path.startsWith("/mobile/checkin")) label = Locale.label("common.b1CheckIn");
    else if (path.startsWith("/mobile/notifications")) label = Locale.label("mobile.pushNotifications.title", "Push Notifications");
    else if (path.startsWith("/mobile")) label = Locale.label("common.navigation");

    return { menuItems, label };
  };

  static getProfileMenu = (path:string) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    if (path.startsWith("/profile/devices")) label = Locale.label("helpers.secondaryMenuHelper.devices");
    else if (path.startsWith("/profile")) label = Locale.label("helpers.secondaryMenuHelper.profile");
    menuItems.push({ url: "/profile", label: Locale.label("helpers.secondaryMenuHelper.profile"), icon: "person" });
    menuItems.push({ url: "/profile/devices", label: Locale.label("helpers.secondaryMenuHelper.devices"), icon: "devices" });
    return { menuItems, label };
  };

  static getServingMenu = (path: string, data?: SecondaryMenuData) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    const canViewPlans = hasPlansEditAccess() || data?.isMinistryMember;
    menuItems.push({ url: "/serving/tasks", label: Locale.label("components.wrapper.myWork"), icon: "list_alt" });
    menuItems.push({ url: "/serving/tasks/workflows", label: Locale.label("components.wrapper.workflows"), icon: "view_kanban" });
    if (canViewPlans) {
      menuItems.push({ url: "/serving/plans", label: Locale.label("components.wrapper.plans"), icon: "assignment" });
      menuItems.push({ url: "/serving/songs", label: Locale.label("components.wrapper.songs"), icon: "music_note" });
    }

    if (path.startsWith("/serving/songs")) label = Locale.label("components.wrapper.songs");
    else if (path.startsWith("/serving/tasks/workflows")) label = Locale.label("components.wrapper.workflows");
    else if (path.startsWith("/serving/tasks")) label = Locale.label("components.wrapper.myWork");
    else if (path.startsWith("/serving")) label = Locale.label("components.wrapper.plans");

    return { menuItems, label };
  };

  static getDonationsMenu = (path: string, data?: SecondaryMenuData) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) menuItems.push({ url: "/donations", label: Locale.label("donations.donations.summary"), icon: "volunteer_activism" });
    if (canSeeBatches()) menuItems.push({ url: "/donations/batches", label: Locale.label("donations.donations.batches"), icon: "folder" });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) menuItems.push({ url: "/donations/funds", label: Locale.label("donations.donations.funds"), icon: "account_balance" });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) menuItems.push({ url: "/donations/campaigns", label: Locale.label("donations.donations.campaigns"), icon: "flag" });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) menuItems.push({ url: "/donations/statements", label: Locale.label("donations.donations.statements") || "Giving Statements", icon: "description" });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.view)) menuItems.push({ url: "/donations/failed", label: Locale.label("donations.donations.failed"), icon: "error_outline" });
    if (UserHelper.checkAccess(Permissions.givingApi.donations.edit) && data?.canImport) menuItems.push({ url: "/donations/stripe-import", label: Locale.label("helpers.secondaryMenuHelper.importMissingGifts"), icon: "upload_file" });

    if (path.startsWith("/donations/failed")) label = Locale.label("donations.donations.failed");
    else if (path.startsWith("/donations/stripe-import")) label = Locale.label("helpers.secondaryMenuHelper.importMissingGifts");
    else if (path.startsWith("/donations/statements")) label = Locale.label("donations.donations.statements") || "Giving Statements";
    else if (path.startsWith("/donations/campaigns")) label = Locale.label("donations.donations.campaigns");
    else if (path.startsWith("/donations/funds")) label = Locale.label("donations.donations.funds");
    else if (path.startsWith("/donations/batches")) label = Locale.label("donations.donations.batches");
    else if (path.startsWith("/donations")) label = Locale.label("donations.donations.summary");

    return { menuItems, label };
  };

  static getDashboardMenu = () => {
    const menuItems: MenuItem[] = [];
    const label: string = Locale.label("components.wrapper.dash");
    menuItems.push({ url: "/", label, icon: "home" });

    return { menuItems, label };
  };

  static getSiteMenu = (path: string) => {
    const menuItems: MenuItem[] = [];
    let label: string = Locale.label("helpers.secondaryMenuHelper.website");

    if (UserHelper.checkAccess(Permissions.contentApi.content.edit)) {
      menuItems.push({ url: "/site/pages", label: Locale.label("helpers.secondaryMenuHelper.pages"), icon: "article" });
      menuItems.push({ url: "/site/blog", label: Locale.label("helpers.secondaryMenuHelper.blog"), icon: "rss_feed" });
      menuItems.push({ url: "/site/blocks", label: Locale.label("helpers.secondaryMenuHelper.blocks"), icon: "widgets" });
      menuItems.push({ url: "/site/appearance", label: Locale.label("helpers.secondaryMenuHelper.appearance"), icon: "palette" });
      menuItems.push({ url: "/site/files", label: Locale.label("helpers.secondaryMenuHelper.files"), icon: "folder_open" });
    }

    if (path.startsWith("/site/pages")) label = Locale.label("helpers.secondaryMenuHelper.pages");
    else if (path.startsWith("/site/blog")) label = Locale.label("helpers.secondaryMenuHelper.blog");
    else if (path.startsWith("/site/blocks")) label = Locale.label("helpers.secondaryMenuHelper.blocks");
    else if (path.startsWith("/site/appearance")) label = Locale.label("helpers.secondaryMenuHelper.appearance");
    else if (path.startsWith("/site/files")) label = Locale.label("helpers.secondaryMenuHelper.files");
    else if (path.startsWith("/site")) label = Locale.label("helpers.secondaryMenuHelper.website");

    return { menuItems, label };
  };

  static getCalendarMenu = (path: string) => {
    const menuItems: MenuItem[] = [];
    let label: string = Locale.label("helpers.secondaryMenuHelper.calendars");

    if (canEditContent()) {
      menuItems.push({ url: "/calendars", label: Locale.label("helpers.secondaryMenuHelper.calendars"), icon: "calendar_month" });
      menuItems.push({ url: "/calendars/availability", label: Locale.label("helpers.secondaryMenuHelper.availability"), icon: "event_note" });
      menuItems.push({ url: "/calendars/rooms", label: Locale.label("helpers.secondaryMenuHelper.roomsResources"), icon: "meeting_room" });
    }
    if (canResolveApprovals()) menuItems.push({ url: "/calendars/approvals", label: Locale.label("helpers.secondaryMenuHelper.approvals"), icon: "event_available" });
    if (canOpenRegistrations()) menuItems.push({ url: "/registrations", label: Locale.label("helpers.secondaryMenuHelper.registrations"), icon: "how_to_reg" });

    if (path.startsWith("/registrations")) label = Locale.label("helpers.secondaryMenuHelper.registrations");
    else if (path.startsWith("/calendars/availability")) label = Locale.label("helpers.secondaryMenuHelper.availability");
    else if (path.startsWith("/calendars/rooms")) label = Locale.label("helpers.secondaryMenuHelper.roomsResources");
    else if (path.startsWith("/calendars/approvals")) label = Locale.label("helpers.secondaryMenuHelper.approvals");
    else if (path.startsWith("/calendars")) label = Locale.label("helpers.secondaryMenuHelper.calendars");

    return { menuItems, label };
  };

  static getSermonsMenu = (path: string) => {
    const menuItems: MenuItem[] = [];
    let label: string = "";
    if (UserHelper.checkAccess(Permissions.contentApi.streamingServices.edit)) {
      menuItems.push({ url: "/sermons", label: Locale.label("helpers.secondaryMenuHelper.sermons"), icon: "live_tv" });
      menuItems.push({ url: "/sermons/times", label: Locale.label("helpers.secondaryMenuHelper.liveStreamTimes"), icon: "schedule" });
      menuItems.push({ url: "/sermons/settings", label: Locale.label("helpers.secondaryMenuHelper.streamSettings", "Settings"), icon: "settings" });
    }

    if (path.startsWith("/sermons/bulk")) label = Locale.label("helpers.secondaryMenuHelper.bulkImport");
    else if (path.startsWith("/sermons/times")) label = Locale.label("helpers.secondaryMenuHelper.liveStreamTimes");
    else if (path.startsWith("/sermons/settings")) label = Locale.label("helpers.secondaryMenuHelper.streamSettings", "Settings");
    else if (path.startsWith("/sermons")) label = Locale.label("helpers.secondaryMenuHelper.sermons");

    return { menuItems, label };
  };
}
