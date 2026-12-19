import { Loading, Locale } from "@churchapps/apphelper";
import { Link as RouterLink } from "react-router-dom";
import { HeaderTextButton, PageContainer, PageHeader, Surface, EmptyState, ErrorState } from "../components/ui";
import { useQuery } from "@tanstack/react-query";
import { Box } from "@mui/material";
import { GroupOutlined, ArrowBack as BackIcon } from "@mui/icons-material";
import type { GroupJoinRequestInterface } from "@churchapps/helpers";
import { PendingJoinRequests } from "./components/PendingJoinRequests";

const PendingRequestsPage = () => {
  const requests = useQuery<GroupJoinRequestInterface[]>({ queryKey: ["/groupjoinrequests/pending", "MembershipApi"] });

  return (
    <>
      <PageHeader title={Locale.label("groups.pendingRequestsPage.title")} subtitle={Locale.label("groups.pendingRequestsPage.subtitle")}>
        <HeaderTextButton component={RouterLink} to="/groups" startIcon={<BackIcon />} data-testid="groups-back">{Locale.label("groups.groupsPage.groups")}</HeaderTextButton>
      </PageHeader>
      <PageContainer>
        <Box data-testid="pending-requests-page">
          {requests.isLoading ? <Loading /> : requests.isLoadingError ? (
            <ErrorState onRetry={() => requests.refetch()} />
          ) : requests.data?.length ? (
            <Surface>
              <PendingJoinRequests
                requests={requests.data}
                showGroupName
                onChanged={() => requests.refetch()}
              />
            </Surface>
          ) : (
            <Box data-testid="pending-requests-empty">
              <EmptyState icon={<GroupOutlined />} title={Locale.label("groups.pendingRequestsPage.empty")} />
            </Box>
          )}
        </Box>
      </PageContainer>
    </>
  );
};

export default PendingRequestsPage;
