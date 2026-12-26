import React, { Suspense } from "react";
import { Routes, Route, useNavigate, useLocation, Navigate, Outlet } from "react-router-dom";
import { publicSettingsKey } from "./hooks/usePublicSettings";
import { useQueryClient } from "@tanstack/react-query";
// Direct imports, not the ./components barrel: the barrel pulls CreatePerson (and with it the customization
// renderers, the phone input and markdown preview) into the initial bundle.
import { Wrapper } from "./components/Wrapper";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { NotFound } from "./components/NotFound";
import { ApiHelper, DateHelper, NotificationService, Permissions, UserHelper } from "@churchapps/apphelper";
import { Box } from "@mui/material";
import { PageSkeleton } from "./components/ui/PageSkeleton";
import { refreshPushEnrollment } from "./helpers/AdminPushHelper";
import UserContext from "./UserContext";
import { hasAllGroupsAccess, hasPlansEditAccess } from "./helpers";
import { churchBrandColor } from "./helpers/Themes";
import { WorshipDayHelper } from "./helpers/WorshipDayHelper";
import { CustomProvidersHelper } from "./helpers/CustomProvidersHelper";
import { getDefaultRegion } from "./helpers/uiLocale";
import { useThemeMode } from "./ThemeContext";
import { CustomizationProvider } from "./customizations/CustomizationContext";

const PeoplePage = React.lazy(() => import("./people/PeoplePage").then((module) => ({ default: module.PeoplePage })));
const PersonPage = React.lazy(() => import("./people/PersonPage").then((module) => ({ default: module.PersonPage })));
const DemographicsPage = React.lazy(() => import("./people/demographics/DemographicsPage").then((module) => ({ default: module.DemographicsPage })));
const NotesPage = React.lazy(() => import("./people/NotesPage").then((module) => ({ default: module.NotesPage })));
const GroupsPage = React.lazy(() => import("./groups/GroupsPage"));
const GroupPage = React.lazy(() => import("./groups/GroupPage").then((module) => ({ default: module.GroupPage })));
const PendingRequestsPage = React.lazy(() => import("./groups/PendingRequestsPage"));
const GroupsHealthPage = React.lazy(() => import("./groups/GroupsHealthPage"));
const AttendancePage = React.lazy(() => import("./attendance/AttendancePage").then((module) => ({ default: module.AttendancePage })));
const DonationsPage = React.lazy(() => import("./donations/DonationsPage").then((module) => ({ default: module.DonationsPage })));
const DonationBatchPage = React.lazy(() => import("./donations/DonationBatchPage").then((module) => ({ default: module.DonationBatchPage })));
const FundPage = React.lazy(() => import("./donations/FundPage").then((module) => ({ default: module.FundPage })));
const FormsPage = React.lazy(() => import("./forms/FormsPage").then((module) => ({ default: module.FormsPage })));
const Settings = React.lazy(() => import("./settings/Settings").then((module) => ({ default: module.Settings })));
const FormPage = React.lazy(() => import("./forms/FormPage").then((module) => ({ default: module.FormPage })));
const ReportPage = React.lazy(() => import("./reports/ReportPage").then((module) => ({ default: module.ReportPage })));
const AdminReportPage = React.lazy(() => import("./serverAdmin/ReportPage").then((module) => ({ default: module.ReportPage })));
const TasksPage = React.lazy(() => import("./serving/tasks/TasksPage").then((module) => ({ default: module.TasksPage })));
const TaskPage = React.lazy(() => import("./serving/tasks/TaskPage").then((module) => ({ default: module.TaskPage })));
const WorkflowsPage = React.lazy(() => import("./serving/tasks/workflows/WorkflowsPage").then((module) => ({ default: module.WorkflowsPage })));
const WorkflowBoardPage = React.lazy(() => import("./serving/tasks/workflows/WorkflowBoardPage").then((module) => ({ default: module.WorkflowBoardPage })));
const WorkflowReportsPage = React.lazy(() => import("./serving/tasks/workflows/WorkflowReportsPage").then((module) => ({ default: module.WorkflowReportsPage })));
const DashboardPage = React.lazy(() => import("./dashboard/DashboardPage").then((module) => ({ default: module.DashboardPage })));
const AdminPage = React.lazy(() => import("./serverAdmin/AdminPage").then((module) => ({ default: module.AdminPage })));
const ProfilePage = React.lazy(() => import("./profile/ProfilePage").then((module) => ({ default: module.ProfilePage })));
const ServingPage = React.lazy(() => import("./serving/ServingPage").then((module) => ({ default: module.ServingPage })));
const ServingOverviewPage = React.lazy(() => import("./serving/ServingOverviewPage").then((module) => ({ default: module.ServingOverviewPage })));
const PlanPage = React.lazy(() => import("./serving/plans/PlanPage").then((module) => ({ default: module.PlanPage })));
const PlanTypePage = React.lazy(() => import("./serving/planTypes/PlanTypePage").then((module) => ({ default: module.PlanTypePage })));
const DonationBatchesPage = React.lazy(() => import("./donations/DonationBatchesPage").then((module) => ({ default: module.DonationBatchesPage })));
const StripeImportPage = React.lazy(() => import("./donations/StripeImportPage").then((module) => ({ default: module.StripeImportPage })));
const FailedDonationsPage = React.lazy(() => import("./donations/FailedDonationsPage").then((module) => ({ default: module.FailedDonationsPage })));
const FundsPage = React.lazy(() => import("./donations/FundsPage").then((module) => ({ default: module.FundsPage })));
const CampaignsPage = React.lazy(() => import("./donations/CampaignsPage").then((module) => ({ default: module.CampaignsPage })));
const CampaignPage = React.lazy(() => import("./donations/CampaignPage").then((module) => ({ default: module.CampaignPage })));
const SongsPage = React.lazy(() => import("./serving/songs/SongsPage").then((module) => ({ default: module.SongsPage })));
const SongPage = React.lazy(() => import("./serving/songs/SongPage").then((module) => ({ default: module.SongPage })));
import { NotFramed } from "./components/NotFramed";
const PrintPlan = React.lazy(() => import("./serving/plans/PrintPlan").then((module) => ({ default: module.PrintPlan })));
const DevicesPage = React.lazy(() => import("./profile/DevicesPage").then((module) => ({ default: module.DevicesPage })));
const PrintDonationPage = React.lazy(() => import("./donations/PrintDonationPage").then((module) => ({ default: module.PrintDonationPage })));
const PrintDonationReceiptPage = React.lazy(() => import("./donations/PrintDonationReceiptPage").then((module) => ({ default: module.PrintDonationReceiptPage })));
const PrintAllStatementsPage = React.lazy(() => import("./donations/PrintAllStatementsPage").then((module) => ({ default: module.PrintAllStatementsPage })));
const PrintAllBatchesPage = React.lazy(() => import("./donations/PrintAllBatchesPage").then((module) => ({ default: module.PrintAllBatchesPage })));
const PrintDirectoryPage = React.lazy(() => import("./people/PrintDirectoryPage").then((module) => ({ default: module.PrintDirectoryPage })));
const PrintRosterPage = React.lazy(() => import("./groups/PrintRosterPage").then((module) => ({ default: module.PrintRosterPage })));
const BatchGivingStatementsPage = React.lazy(() => import("./donations/BatchGivingStatementsPage").then((module) => ({ default: module.BatchGivingStatementsPage })));
const OAuthPage = React.lazy(() => import("./OAuth").then((module) => ({ default: module.OAuthPage })));
const DeviceAuthPage = React.lazy(() => import("./device/DeviceAuthPage").then((module) => ({ default: module.DeviceAuthPage })));
const SermonsPage = React.lazy(() => import("./sermons/SermonsPage").then((module) => ({ default: module.SermonsPage })));
const LiveStreamTimesPage = React.lazy(() => import("./sermons/LiveStreamTimesPage").then((module) => ({ default: module.LiveStreamTimesPage })));
const StreamSettingsPage = React.lazy(() => import("./sermons/StreamSettingsPage").then((module) => ({ default: module.StreamSettingsPage })));
const BulkImportPage = React.lazy(() => import("./sermons/BulkImportPage").then((module) => ({ default: module.BulkImportPage })));
const CalendarsPage = React.lazy(() => import("./calendars/CalendarsPage").then((module) => ({ default: module.CalendarsPage })));
const CalendarPage = React.lazy(() => import("./calendars/CalendarPage").then((module) => ({ default: module.CalendarPage })));
const RoomsResourcesPage = React.lazy(() => import("./calendars/RoomsResourcesPage").then((module) => ({ default: module.RoomsResourcesPage })));
const ApprovalsPage = React.lazy(() => import("./calendars/ApprovalsPage").then((module) => ({ default: module.ApprovalsPage })));
const AvailabilityPage = React.lazy(() => import("./calendars/AvailabilityPage").then((module) => ({ default: module.AvailabilityPage })));
const RegistrationsPage = React.lazy(() => import("./registrations/RegistrationsPage").then((module) => ({ default: module.RegistrationsPage })));
const RegistrationDetailsPage = React.lazy(() => import("./registrations/RegistrationDetailsPage").then((module) => ({ default: module.RegistrationDetailsPage })));
const Site = React.lazy(() => import("./site").then((module) => ({ default: module.Site })));
const Mobile = React.lazy(() => import("./mobile").then((module) => ({ default: module.Mobile })));

const LoadingFallback: React.FC = () => <PageSkeleton />;

// Module scope on purpose: declared inside Authenticated, every re-render made a new component
// type, so React remounted the Header and the current page (closing the jump menu, resetting forms).
const LayoutWithWrapper: React.FC = () => {
  // New boundary per page: while a lazy page loads, show the skeleton instead of leaving the
  // previous page on screen (and clickable) under the new URL. Also clears a page's error on navigation.
  const { pathname } = useLocation();
  return (
    <Box sx={{ display: "flex" }}>
      <Wrapper>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<LoadingFallback />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </Wrapper>
    </Box>
  );
};

export const Authenticated: React.FC = () => {
  const navigate = useNavigate();

  const context = React.useContext(UserContext);

  if (context) {
    UserHelper.currentUserChurch = context.userChurch;
    UserHelper.userChurches = context.userChurches;
    UserHelper.user = context.user;
    UserHelper.person = context.person;
  }

  // Dates follow the church's region setting; hold rendering until it is known so pages don't flash US formats.
  const churchId = context?.userChurch?.church?.id;
  const queryClient = useQueryClient();

  // Switching churches drops every cached query (manifests, custom field definitions and values, lists) so nothing
  // from the previous church can render. Pages are unmounted at this point (the region skeleton below shows while
  // the new church's settings load), so clearing can't disturb a mounted query.
  const lastChurchId = React.useRef(churchId);
  React.useEffect(() => {
    if (lastChurchId.current && churchId && lastChurchId.current !== churchId) queryClient.clear();
    lastChurchId.current = churchId;
  }, [churchId, queryClient]);
  React.useEffect(() => { if (churchId) void refreshPushEnrollment(); }, [churchId]);
  const [regionChurchId, setRegionChurchId] = React.useState<string | null>(null);
  const { setBrandColor } = useThemeMode();
  React.useEffect(() => {
    if (!churchId) return;
    let cancelled = false;
    ApiHelper.getAnonymous("/settings/public/" + churchId, "MembershipApi")
      .then((settings: { region?: string; worshipDay?: string; appTheme?: string; primaryColor?: string; customContentProviders?: string }) => {
        if (cancelled) return;
        queryClient.setQueryData(publicSettingsKey(churchId), settings);
        DateHelper.setLocale(settings?.region || getDefaultRegion());
        WorshipDayHelper.set(settings?.worshipDay);
        setBrandColor(churchBrandColor(settings));
        CustomProvidersHelper.applyChurchCustomProviders(churchId, settings?.customContentProviders).catch(() => {});
      })
      .catch(() => {
        if (!cancelled) {
          DateHelper.setLocale(getDefaultRegion());
          WorshipDayHelper.set(null);
          CustomProvidersHelper.applyChurchCustomProviders(churchId, null).catch(() => {});
        }
      })
      .finally(() => { if (!cancelled) setRegionChurchId(churchId); });
    return () => { cancelled = true; };
  }, [churchId]);

  // One WebSocket per tab drives real-time refresh and unread bell count.
  React.useEffect(() => {
    if (!context?.person?.id || !context?.userChurch?.church?.id) return;
    NotificationService.getInstance().initialize(context).catch((err) => {
      console.error("NotificationService init failed:", err);
    });
  }, [context?.person?.id, context?.userChurch?.church?.id]);

  React.useEffect(() => {
    if (UserHelper.churchChanged) {
      UserHelper.churchChanged = false;
      queryClient.clear();
      navigate("/");
    }
  });

  if (!context) return null;
  if (churchId && regionChurchId !== churchId) return <PageSkeleton />;

  if (UserHelper.churchChanged) return null;
  else {
    const routes = (
      <Routes>
        <Route element={<LayoutWithWrapper />}>
          <Route path="/admin/report/:keyName" element={<AdminReportPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/people/notes" element={<NotesPage />} />
          <Route path="/people/demographics" element={UserHelper.checkAccess(Permissions.membershipApi.people.view) ? <DemographicsPage /> : <Navigate to="/" replace />} />
          <Route path="/people/:id" element={UserHelper.checkAccess(Permissions.membershipApi.people.view) ? <PersonPage /> : <Navigate to="/" replace />} />
          <Route path="/people" element={UserHelper.checkAccess(Permissions.membershipApi.people.view) ? <PeoplePage /> : <Navigate to="/" replace />} />
          <Route path="/groups/pending" element={<PendingRequestsPage />} />
          <Route path="/groups/health" element={<GroupsHealthPage />} />
          <Route path="/groups/:id" element={<GroupPage />} />
          <Route path="/groups" element={hasAllGroupsAccess() ? <GroupsPage /> : <Navigate to="/" replace />} />
          <Route path="/attendance" element={<AttendancePage />} />
          <Route path="/donations/funds/:id" element={<FundPage />} />
          <Route path="/donations/funds" element={<FundsPage />} />
          <Route path="/donations/campaigns/:id" element={<CampaignPage />} />
          <Route path="/donations/campaigns" element={<CampaignsPage />} />
          <Route path="/donations/batches/:id" element={<DonationBatchPage />} />
          <Route path="/donations/batches" element={<DonationBatchesPage />} />
          <Route path="/donations/failed" element={<FailedDonationsPage />} />
          <Route path="/donations/stripe-import" element={<StripeImportPage />} />
          <Route path="/donations/statements" element={<BatchGivingStatementsPage />} />
          <Route path="/donations" element={<DonationsPage />} />
          <Route path="/forms/:id" element={<FormPage />} />
          <Route path="/forms" element={<FormsPage />} />
          <Route path="/reports/:keyName" element={<ReportPage />} />
          <Route path="/email-templates" element={<Navigate to="/settings/email-templates" replace />} />
          <Route path="/settings/*" element={<Settings />} />
          <Route path="/serving/tasks/workflows/:id/reports" element={<WorkflowReportsPage />} />
          <Route path="/serving/tasks/workflows/:id" element={<WorkflowBoardPage />} />
          <Route path="/serving/tasks/workflows" element={<WorkflowsPage />} />
          <Route path="/serving/tasks/:id" element={<TaskPage />} />
          <Route path="/serving/tasks" element={<TasksPage />} />
          <Route path="/profile/devices" element={<DevicesPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/serving/overview" element={<ServingOverviewPage />} />
          <Route path="/serving/planTypes/:id" element={<PlanTypePage />} />
          <Route path="/serving/plans/:id" element={<PlanPage />} />
          <Route path="/serving/plans/:id/:section" element={<PlanPage />} />
          <Route path="/serving/plans" element={<ServingPage />} />
          <Route path="/serving" element={<Navigate to={hasPlansEditAccess() ? "/serving/plans" : "/serving/tasks"} replace />} />
          <Route path="/serving/songs" element={<SongsPage />} />
          <Route path="/serving/songs/:id" element={<SongPage />} />
          <Route path="/sermons/times" element={<LiveStreamTimesPage />} />
          <Route path="/sermons/settings" element={<StreamSettingsPage />} />
          <Route path="/sermons/bulk" element={<BulkImportPage />} />
          <Route path="/sermons" element={<SermonsPage />} />
          <Route path="/registrations/:eventId" element={<RegistrationDetailsPage />} />
          <Route path="/registrations" element={<RegistrationsPage />} />
          <Route path="/calendars/rooms" element={<RoomsResourcesPage />} />
          <Route path="/calendars/approvals" element={<ApprovalsPage />} />
          <Route path="/calendars/availability" element={<AvailabilityPage />} />
          <Route path="/calendars/:id" element={<CalendarPage />} />
          <Route path="/calendars" element={<CalendarsPage />} />
          <Route path="/site/*" element={<Site />} />
          <Route path="/mobile/*" element={<Mobile />} />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/" element={<DashboardPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>

        <Route
          path="/oauth"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <NotFramed><OAuthPage /></NotFramed>
            </Suspense>
          }
        />
        <Route
          path="/device"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <NotFramed><DeviceAuthPage /></NotFramed>
            </Suspense>
          }
        />
        <Route
          path="/donations/print/:personId"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintDonationPage />
            </Suspense>
          }
        />
        <Route
          path="/donations/receipt/:donationId"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintDonationReceiptPage />
            </Suspense>
          }
        />
        <Route
          path="/donations/print-all"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintAllStatementsPage />
            </Suspense>
          }
        />
        <Route
          path="/donations/batches/print-all"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintAllBatchesPage />
            </Suspense>
          }
        />
        <Route
          path="/people/print-directory"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintDirectoryPage />
            </Suspense>
          }
        />
        <Route
          path="/groups/print-roster"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintRosterPage />
            </Suspense>
          }
        />
        <Route
          path="/serving/plans/print/:id"
          element={
            <Suspense fallback={<LoadingFallback />}>
              <PrintPlan />
            </Suspense>
          }
        />
      </Routes>
    );
    // Every authenticated screen (including the print pages) reads the church's customizations from here.
    return <CustomizationProvider>{routes}</CustomizationProvider>;
  }
};
