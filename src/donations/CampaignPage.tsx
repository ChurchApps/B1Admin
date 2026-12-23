import React from "react";
import { CurrencyHelper, Loading, Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { type FundInterface, type PersonInterface } from "@churchapps/helpers";
import { useNavigate, useParams, Link } from "react-router-dom";
import { Box, LinearProgress, Link as MuiLink, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { Add as AddIcon, Edit as EditIcon, Flag as CampaignIcon } from "@mui/icons-material";
import { useQuery } from "@tanstack/react-query";
import { type CampaignInterface, type CampaignProgressInterface, type PledgeInterface, type PledgeProgressRowInterface, type PledgeStatus } from "../helpers";
import { CampaignEdit, PledgeEdit } from "./components";
import { PageHeader, PageContainer, Breadcrumbs, type BreadcrumbItem, EmptyState, ExportButton, HeaderPrimaryButton, HeaderSecondaryButton, RecordHeading, StatusBadge, type StatusTone, Surface, SortableTableHead, TextAction, hoverRowSx, numericCellSx, tableScrollSx, type SortDirection } from "../components/ui";
import { loadPeopleNames } from "./loadPeopleNames";
import { CustomSlot, useCustomizations, type SlotContext } from "../customizations";
import { PermissionDenied } from "../components/PermissionDenied";

const statusColors: Record<PledgeStatus, StatusTone> = {
  notStarted: "neutral",
  inProgress: "info",
  fulfilled: "success",
  beyondPledged: "success",
  nonPledged: "warning"
};

const pledgeStatusLabel = (status: PledgeStatus | undefined) => {
  switch (status) {
    case "notStarted": return Locale.label("donations.pledgeStatus.notStarted");
    case "inProgress": return Locale.label("donations.pledgeStatus.inProgress");
    case "fulfilled": return Locale.label("donations.pledgeStatus.fulfilled");
    case "beyondPledged": return Locale.label("donations.pledgeStatus.beyondPledged");
    case "nonPledged": return Locale.label("donations.pledgeStatus.nonPledged");
    default: return status || "";
  }
};

export const CampaignPage = () => {
  const params = useParams();
  const navigate = useNavigate();
  const [editMode, setEditMode] = React.useState<"none" | "campaign" | "pledge">("none");
  const [editPledge, setEditPledge] = React.useState<PledgeInterface | null>(null);
  const [sortBy, setSortBy] = React.useState<string>("");
  const [sortDirection, setSortDirection] = React.useState<SortDirection>("asc");
  const [currency, setCurrency] = React.useState<string>("usd");

  const progress = useQuery<CampaignProgressInterface>({ queryKey: ["/campaigns/" + params.id + "/progress", "GivingApi"], placeholderData: undefined });
  const funds = useQuery<FundInterface[]>({ queryKey: ["/funds", "GivingApi"], placeholderData: [] });

  const personIds = React.useMemo(() => {
    const ids = (progress.data?.rows || []).map((r) => r.personId).filter((id): id is string => !!id);
    return Array.from(new Set(ids)).sort();
  }, [progress.data]);

  const people = useQuery<PersonInterface[]>({
    queryKey: ["people-names", personIds],
    queryFn: () => loadPeopleNames(personIds),
    placeholderData: [],
    enabled: personIds.length > 0
  });
  const canViewPeople = UserHelper.checkAccess(Permissions.membershipApi.people.view);

  const peopleNames = React.useMemo(() => {
    const result: { [key: string]: string } = {};
    (people.data || []).forEach((p) => { result[p.id || ""] = p.name?.display || ""; });
    return result;
  }, [people.data]);

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => setCurrency(result));
  }, []);

  const openEditor = (mode: "campaign" | "pledge", pledge: PledgeInterface | null = null) => {
    setEditPledge(pledge);
    setEditMode(mode);
    setTimeout(() => document.getElementById("edit-campaign-bar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const updated = () => {
    setEditMode("none");
    setEditPledge(null);
    progress.refetch();
  };

  const campaign = progress.data?.campaign;
  const { resolveScreen } = useCustomizations();
  const hasBadges = (resolveScreen("campaign.overview").slots["header.badges"] || []).length > 0;
  const refetchProgress = progress.refetch;
  const slotContext = React.useMemo<SlotContext>(() => ({ entityType: "campaign", entityId: params.id, record: campaign, onSaved: () => { refetchProgress(); } }), [params.id, campaign, refetchProgress]);
  const percent = campaign?.goalAmount ? Math.min(100, Math.round(((progress.data?.totalGiven || 0) / campaign.goalAmount) * 100)) : null;
  const canEdit = UserHelper.checkAccess(Permissions.givingApi.donations.edit);

  const handleEditPledge = (row: PledgeProgressRowInterface) => {
    openEditor("pledge", { id: row.pledgeId, campaignId: params.id, personId: row.personId, amount: row.pledgedAmount });
  };

  const sortedRows = React.useMemo(() => {
    const result = [...(progress.data?.rows || [])];
    const rank = new Map((people.data || []).map((p, i) => [p.id, i]));
    const dir = sortDirection === "asc" ? 1 : -1;
    if (!sortBy || sortBy === "person") {
      result.sort((a, b) => ((rank.get(a.personId) ?? Infinity) - (rank.get(b.personId) ?? Infinity)) * dir);
    } else {
      const sortKey = sortBy as keyof PledgeProgressRowInterface;
      result.sort((a, b) => (Number(a[sortKey] || 0) - Number(b[sortKey] || 0)) * dir);
    }
    return result;
  }, [progress.data, sortBy, sortDirection, people.data]);

  const handleSort = (key: string) => {
    setSortDirection(sortBy === key && sortDirection === "asc" ? "desc" : "asc");
    setSortBy(key);
  };

  const getEditContent = () => {
    if (editMode === "campaign") return <CampaignEdit campaign={campaign as CampaignInterface} funds={funds.data || []} updatedFunction={updated} deletedFunction={() => navigate("/donations/campaigns")} />;
    if (editMode === "pledge") return <PledgeEdit campaignId={params.id || ""} pledge={editPledge as PledgeInterface} personName={editPledge?.personId ? peopleNames[editPledge.personId] : undefined} updatedFunction={updated} />;
    return null;
  };

  const getRows = () => {
    const result: JSX.Element[] = [];
    if (sortedRows.length === 0) {
      result.push(
        <TableRow key="0">
          <EmptyState variant="table" colSpan={5} icon={<CampaignIcon />} title={Locale.label("donations.campaignPage.noPledges")} />
        </TableRow>
      );
      return result;
    }

    sortedRows.forEach((row, i) => {
      const personName = peopleNames[row.personId || ""] || Locale.label("donations.campaignPage.unknownPerson");
      const personCell = row.personId ? (
        canViewPeople ? (
          <MuiLink component={Link} to={"/people/" + row.personId} underline="hover" variant="body2" sx={{ fontWeight: 600 }}>
            {personName}
          </MuiLink>
        ) : (
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{personName}</Typography>
        )
      ) : (
        <Typography variant="body2" color="text.secondary">{Locale.label("donations.campaignPage.anon")}</Typography>
      );

      result.push(
        <TableRow key={i} sx={hoverRowSx}>
          <TableCell>
            {personCell}
          </TableCell>
          <TableCell align="right" sx={numericCellSx}><Typography variant="body2">{row.pledgedAmount ? CurrencyHelper.formatCurrencyWithLocale(row.pledgedAmount, currency) : "-"}</Typography></TableCell>
          <TableCell align="right" sx={numericCellSx}><Typography variant="body2" sx={{ fontWeight: 600 }}>{CurrencyHelper.formatCurrencyWithLocale(row.givenAmount || 0, currency)}</Typography></TableCell>
          <TableCell>
            <StatusBadge tone={(row.status && statusColors[row.status]) || "neutral"} data-testid={`pledge-status-${i}`}>{pledgeStatusLabel(row.status)}</StatusBadge>
          </TableCell>
          <TableCell align="right">
            {canEdit && row.pledgeId && <TextAction small onClick={() => handleEditPledge(row)} data-testid={`edit-pledge-${i}`}>{Locale.label("common.edit")}</TextAction>}
          </TableCell>
        </TableRow>
      );
    });
    return result;
  };

  const getTable = () => {
    if (progress.isLoading) return <Loading />;
    return (
      <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donations.campaignPage.pledges")} tabIndex={0}>
        <Table sx={{ minWidth: 650 }}>
          {sortedRows.length > 0 && (
            <SortableTableHead
              columns={[
                { key: "person", label: Locale.label("donations.campaignPage.donor"), sortable: true },
                { key: "pledgedAmount", label: Locale.label("donations.campaignsPage.pledged"), align: "right", sortable: true },
                { key: "givenAmount", label: Locale.label("donations.campaignsPage.given"), align: "right", sortable: true },
                { key: "status", label: Locale.label("donations.campaignPage.status") },
                { key: "edit", label: "", align: "right" }
              ]}
              sortBy={sortBy}
              sortDirection={sortDirection}
              onSort={handleSort}
            />
          )}
          <TableBody>{getRows()}</TableBody>
        </Table>
      </Box>
    );
  };

  const getExportData = () => sortedRows.map((r) => ({
    donor: r.personId ? peopleNames[r.personId] || r.personId : Locale.label("donations.campaignPage.anon"),
    pledged: r.pledgedAmount || 0,
    given: r.givenAmount || 0,
    status: r.status
  }));

  if (!UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) return <PermissionDenied permissions={[Permissions.givingApi.donations.viewSummary]} />;

  const breadcrumbItems: BreadcrumbItem[] = [
    { label: Locale.label("components.wrapper.don"), path: "/donations" },
    { label: Locale.label("donations.campaignsPage.campaigns"), path: "/donations/campaigns" },
    { label: campaign?.name || "" }
  ];

  const lede = progress.data ? [
    ...(campaign?.goalAmount ? [Locale.label("donations.campaignPage.goalAmount", "{amount} goal").replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(campaign.goalAmount, currency, 0))] : []),
    Locale.label("donations.campaignsPage.pledgedAmount", "{amount} pledged").replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(progress.data.totalPledged || 0, currency, 0)),
    Locale.label("donations.campaignsPage.givenAmount", "{amount} given").replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(progress.data.totalGiven || 0, currency, 0))
  ].join(" · ") : Locale.label("donations.campaignPage.subtitle");

  const exportRows = getExportData();

  return (
    <>
      <PageHeader
        title={campaign?.name || ""}
        subtitle={lede}
        breadcrumbs={<Breadcrumbs items={breadcrumbItems} showHome={true} />}
        chips={hasBadges ? <CustomSlot screenId="campaign.overview" slot="header.badges" layout="row" context={slotContext} /> : undefined}>
        {exportRows.length > 0 && <ExportButton data={exportRows} filename="pledges.csv" text={Locale.label("donations.campaignsPage.export")} />}
        {canEdit && <HeaderSecondaryButton startIcon={<EditIcon />} onClick={() => openEditor("campaign")} data-testid="edit-campaign-button">{Locale.label("donations.campaignPage.editCampaign")}</HeaderSecondaryButton>}
        {canEdit && <HeaderPrimaryButton startIcon={<AddIcon />} onClick={() => openEditor("pledge")} data-testid="add-pledge-button">{Locale.label("donations.campaignPage.addPledge")}</HeaderPrimaryButton>}
        <CustomSlot screenId="campaign.overview" slot="header.actions" layout="row" context={slotContext} />
      </PageHeader>

      <PageContainer>
        <Surface>
          <CustomSlot screenId="campaign.overview" slot="overview.top" context={slotContext} sx={{ mb: 3 }} />
          {percent !== null && (
            <Box sx={{ mb: 4 }}>
              <Typography variant="h1" component="p" sx={{ fontVariantNumeric: "tabular-nums" }}>{percent}% <Typography component="span" variant="body1" color="text.secondary">{Locale.label("donations.campaignPage.ofGoal")}</Typography></Typography>
              <LinearProgress variant="determinate" value={percent} sx={{ mt: 1.5, height: 8, borderRadius: "var(--b1-radius-pill)" }} data-testid="campaign-progress-bar" />
            </Box>
          )}
          <CustomSlot screenId="campaign.overview" slot="overview.bottom" context={slotContext} sx={{ mb: 3 }} />

          <RecordHeading label={Locale.label("donations.campaignPage.pledges") + " (" + sortedRows.length + ")"} />
          {getTable()}

          {editMode !== "none" && (
            <Box id="edit-campaign-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3 }}>{getEditContent()}</Box>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};
