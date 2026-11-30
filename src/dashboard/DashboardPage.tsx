import React from "react";
import { Stack, Box } from "@mui/material";
import { NotificationsActive as AttentionIcon, EventAvailable as ApprovalsIcon, GroupAdd as JoinRequestIcon, Inventory2 as BatchIcon } from "@mui/icons-material";
import { QuickActionItem, SundayService } from "./components";
import { MyWork, type MyWorkSection } from "./components/MyWork";
import { Locale } from "@churchapps/apphelper";
import { PageContainer } from "../components/ui/PageContainer";
import { CardWithHeader } from "../components/ui/CardWithHeader";
import { Surface } from "../components/ui/Surface";
import { usePendingApprovalsCount, usePendingJoinRequestsCount, useOpenBatchesCount } from "../hooks";
import { CustomBlocks, CustomSlot, useSectionLayout } from "../customizations";

// Dashboard cards a church layout can order or hide: "plans" is this week's service, "tasks" and "groups" are the
// two My Work lists. Needs attention isn't a layout card; it stays right after the service (first when that's hidden).
const DASHBOARD_SECTIONS = ["plans", "tasks", "groups"];

export const DashboardPage = () => {
  const pendingApprovals = usePendingApprovalsCount();
  const pendingJoinRequests = usePendingJoinRequestsCount();
  const openBatches = useOpenBatchesCount();
  const needsAttention = pendingApprovals > 0 || pendingJoinRequests > 0 || openBatches > 0;
  const layout = useSectionLayout("dashboard", DASHBOARD_SECTIONS);

  const attention = needsAttention && (
    <Box key="needs-attention" data-testid="needs-attention">
      <CardWithHeader title={Locale.label("dashboard.needsAttention.title")} icon={<AttentionIcon />}>
        <Stack>
          {pendingApprovals > 0 && (
            <QuickActionItem icon={<ApprovalsIcon fontSize="small" />} title={Locale.label(pendingApprovals === 1 ? "dashboard.needsAttention.approvalsSingular" : "dashboard.needsAttention.approvals").replace("{count}", String(pendingApprovals))} linkUrl="/calendars/approvals" />
          )}
          {pendingJoinRequests > 0 && (
            <QuickActionItem icon={<JoinRequestIcon fontSize="small" />} title={Locale.label(pendingJoinRequests === 1 ? "dashboard.needsAttention.joinRequestsSingular" : "dashboard.needsAttention.joinRequests").replace("{count}", String(pendingJoinRequests))} linkUrl="/groups/pending" />
          )}
          {openBatches > 0 && (
            <QuickActionItem icon={<BatchIcon fontSize="small" />} title={Locale.label(openBatches === 1 ? "dashboard.needsAttention.openBatchesSingular" : "dashboard.needsAttention.openBatches").replace("{count}", String(openBatches))} linkUrl="/donations/batches" />
          )}
        </Stack>
      </CardWithHeader>
    </Box>
  );

  // Walk the church's card order; adjacent My Work lists share one surface, as they do by default.
  const runs: (typeof layout.sections[number] | MyWorkSection[])[] = [];
  layout.sections.forEach((s) => {
    if (s.id === "tasks" || s.id === "groups") {
      const last = runs[runs.length - 1];
      if (Array.isArray(last)) last.push(s.id);
      else runs.push([s.id]);
    } else runs.push(s);
  });
  const cards: React.ReactNode[] = layout.sections.some((s) => s.id === "plans") ? [] : [attention];
  runs.forEach((r) => {
    if (Array.isArray(r)) cards.push(<Surface key={"my-work-" + r.join("-")}><MyWork sections={r} label={layout.label} /></Surface>);
    else if (r.id === "plans") cards.push(<SundayService key="plans" label={layout.label("plans", "") || undefined} />, attention);
    else if (r.custom && r.block) cards.push(<Box key={r.id} data-testid={"dashboard-card-" + r.id.replace(/[^a-zA-Z0-9_-]/g, "-")}><CustomBlocks screenId="dashboard" blocks={[r.block]} /></Box>);
  });

  return (
    <PageContainer>
      <Stack spacing={3}>
        <CustomSlot screenId="dashboard" slot="top" />
        {cards}
        <CustomSlot screenId="dashboard" slot="bottom" />
      </Stack>
    </PageContainer>
  );
};
