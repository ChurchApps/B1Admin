import React from "react";
import { CurrencyHelper, DateHelper, Loading, Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { type FundInterface } from "@churchapps/helpers";
import { Link } from "react-router-dom";
import { Box, LinearProgress, Link as MuiLink, Stack, Table, TableBody, TableCell, TableRow, Typography } from "@mui/material";
import { Add as AddIcon, Flag as CampaignIcon } from "@mui/icons-material";
import { useQuery } from "@tanstack/react-query";
import { type CampaignInterface, type CampaignProgressInterface } from "../helpers";
import { CampaignEdit } from "./components";
import { PageHeader, PageContainer, Surface, EmptyState, HeaderPrimaryButton, ResultsBar, SortableTableHead, TextAction, hoverRowSx, numericCellSx, tableScrollSx, type SortDirection } from "../components/ui";
import { CustomCell, ROW_ACTIONS_COLUMN, TableColumnsButton, toSortableColumns, useTableCustomization } from "../customizations";

// A campaigns-table row as the customization sees it: the campaign plus its progress totals.
type CampaignRow = CampaignInterface & { totalPledged?: number; totalGiven?: number; pledgeCount?: number; donorCount?: number };
const toCampaignRow = (cp: CampaignProgressInterface): CampaignRow => ({ ...(cp.campaign || {}), totalPledged: cp.totalPledged, totalGiven: cp.totalGiven, pledgeCount: cp.pledgeCount, donorCount: cp.donorCount });
const getCampaignId = (r: CampaignRow) => r.id;

export const CampaignsPage = () => {
  const [editCampaignId, setEditCampaignId] = React.useState("notset");
  const [sortBy, setSortBy] = React.useState<string>("");
  const [sortDirection, setSortDirection] = React.useState<SortDirection>("asc");
  const [currency, setCurrency] = React.useState<string>("usd");

  const progress = useQuery<CampaignProgressInterface[]>({ queryKey: ["/campaigns/progress", "GivingApi"], placeholderData: [] });
  const funds = useQuery<FundInterface[]>({ queryKey: ["/funds", "GivingApi"], placeholderData: [] });

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => setCurrency(result));
  }, []);

  const openCampaign = (id: string) => {
    setEditCampaignId(id);
    setTimeout(() => document.getElementById("edit-campaign-bar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const campaignUpdated = () => {
    setEditCampaignId("notset");
    progress.refetch();
  };

  const stats = React.useMemo(() => {
    const data = progress.data || [];
    return {
      totalCampaigns: data.length,
      totalPledged: data.reduce((sum, c) => sum + (c.totalPledged || 0), 0),
      totalGiven: data.reduce((sum, c) => sum + (c.totalGiven || 0), 0)
    };
  }, [progress.data]);

  const newCampaign = React.useMemo<CampaignInterface>(() => ({ name: "", startDate: DateHelper.formatHtml5Date(new Date()) }), [editCampaignId]);

  const getEditContent = () => {
    if (editCampaignId === "notset") return null;
    const campaign: CampaignInterface = editCampaignId === ""
      ? newCampaign
      : (progress.data || []).find((c) => c.campaign?.id === editCampaignId)?.campaign || {};
    return <CampaignEdit campaign={campaign} funds={funds.data || []} updatedFunction={campaignUpdated} />;
  };

  const nativeColumns = {
    name: { key: "name", label: Locale.label("common.name"), sortable: true },
    fund: { key: "fund", label: Locale.label("donations.campaignsPage.fund") },
    startDate: { key: "startDate", label: Locale.label("donations.campaignsPage.dates"), sortable: true },
    goal: { key: "goal", label: Locale.label("donations.campaignsPage.goal"), align: "right" as const },
    pledged: { key: "pledged", label: Locale.label("donations.campaignsPage.pledged"), align: "right" as const },
    given: { key: "given", label: Locale.label("donations.campaignsPage.given"), align: "right" as const },
    progress: { key: "progress", label: Locale.label("donations.campaignsPage.progress") },
    edit: { key: "edit", label: "", align: "right" as const }
  };
  const campaignRows = React.useMemo(() => (progress.data || []).map(toCampaignRow), [progress.data]);
  const tc = useTableCustomization<CampaignRow>({
    tableId: "campaigns.list",
    builtInColumns: [
      { id: "name", label: nativeColumns.name.label, sortable: true },
      { id: "fund", label: nativeColumns.fund.label },
      { id: "startDate", label: nativeColumns.startDate.label, sortable: true },
      { id: "goal", label: nativeColumns.goal.label },
      { id: "pledged", label: nativeColumns.pledged.label },
      { id: "given", label: nativeColumns.given.label },
      { id: "progress", label: nativeColumns.progress.label },
      { id: "edit", label: "" }
    ],
    rows: campaignRows,
    getRowId: getCampaignId
  });
  // The church's default sort (it loads with the customizations) applies until the user clicks a header.
  const userSorted = React.useRef(false);
  const defaultSortColumn = tc.defaultSort?.column || "";
  const defaultSortDirection = tc.defaultSort?.direction || "asc";
  React.useEffect(() => {
    if (userSorted.current || !defaultSortColumn) return;
    setSortBy(defaultSortColumn);
    setSortDirection(defaultSortDirection);
  }, [defaultSortColumn, defaultSortDirection]);


  const sortedCampaigns = React.useMemo(() => {
    const data = progress.data || [];
    const result = [...data];
    if (sortBy) {
      const dir = sortDirection === "asc" ? 1 : -1;
      const custom = tc.active ? tc.comparators[sortBy] : undefined;
      if (custom) {
        const rowFor = new Map(data.map((cp, i) => [cp, campaignRows[i]]));
        result.sort((a, b) => custom(rowFor.get(a) || {}, rowFor.get(b) || {}) * dir);
      } else {
        const sortKey = sortBy as keyof CampaignInterface;
        result.sort((a, b) => ((a.campaign?.[sortKey] || "").toString().toUpperCase().localeCompare((b.campaign?.[sortKey] || "").toString().toUpperCase())) * dir);
      }
    }
    return result;
  }, [progress.data, sortBy, sortDirection, tc.active, tc.comparators, campaignRows]);

  const handleSort = (key: string) => {
    userSorted.current = true;
    setSortDirection(sortBy === key && sortDirection === "asc" ? "desc" : "asc");
    setSortBy(key);
  };

  const formatDate = (date?: string) => (date ? DateHelper.formatHtml5Date(new Date(date.toString().split("T")[0] + "T00:00:00")) : "");

  const getRows = () => {
    const result: JSX.Element[] = [];
    if (sortedCampaigns.length === 0) {
      result.push(
        <TableRow key="0">
          <EmptyState variant="table" colSpan={tc.active ? tc.columns.length + (tc.rowActions.length ? 1 : 0) : 7} icon={<CampaignIcon />} title={Locale.label("donations.campaignsPage.noCampaigns")} />
        </TableRow>
      );
      return result;
    }

    const canEdit = UserHelper.checkAccess(Permissions.givingApi.donations.edit);

    sortedCampaigns.forEach((cp, i) => {
      const c = cp.campaign || {};
      const fund = funds.data?.find((f) => f.id === c.fundId);
      const percent = c.goalAmount ? Math.min(100, Math.round(((cp.totalGiven || 0) / c.goalAmount) * 100)) : null;
      const dates = formatDate(c.startDate) + " - " + (c.endDate ? formatDate(c.endDate) : Locale.label("donations.campaignsPage.ongoing"));

      const builtInCells: Record<string, React.ReactNode> = {
        name: (
          <TableCell key="name">
            <MuiLink component={Link} to={"/donations/campaigns/" + c.id} underline="hover" variant="body2" sx={{ fontWeight: 600 }}>
              {c.name}
            </MuiLink>
          </TableCell>
        ),
        fund: <TableCell key="fund"><Typography variant="body2">{fund?.name}</Typography></TableCell>,
        startDate: <TableCell key="startDate"><Typography variant="body2">{dates}</Typography></TableCell>,
        goal: <TableCell key="goal" align="right" sx={numericCellSx}><Typography variant="body2">{c.goalAmount ? CurrencyHelper.formatCurrencyWithLocale(c.goalAmount, currency) : "-"}</Typography></TableCell>,
        pledged: <TableCell key="pledged" align="right" sx={numericCellSx}><Typography variant="body2">{CurrencyHelper.formatCurrencyWithLocale(cp.totalPledged || 0, currency)}</Typography></TableCell>,
        given: <TableCell key="given" align="right" sx={numericCellSx}><Typography variant="body2" sx={{ fontWeight: 600 }}>{CurrencyHelper.formatCurrencyWithLocale(cp.totalGiven || 0, currency)}</Typography></TableCell>,
        progress: (
          <TableCell key="progress">
            {percent !== null && (
              <Stack direction="row" spacing={1} alignItems="center">
                <LinearProgress variant="determinate" value={percent} sx={{ width: 80, height: 8 }} />
                <Typography variant="body2">{percent}%</Typography>
              </Stack>
            )}
          </TableCell>
        ),
        edit: (
          <TableCell key="edit" align="right">
            {canEdit && <TextAction small onClick={() => openCampaign(c.id || "")}>{Locale.label("common.edit")}</TextAction>}
          </TableCell>
        )
      };
      const row = toCampaignRow(cp);

      result.push(
        <TableRow key={c.id || i} sx={hoverRowSx}>
          {tc.columns.map((col) => (col.builtIn ? builtInCells[col.id] ?? <TableCell key={col.id} /> : <CustomCell key={col.id} tc={tc} row={row} col={col} />))}
          {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} align="right">{tc.renderRowActions(row)}</TableCell>}
        </TableRow>
      );
    });
    return result;
  };

  const getTable = () => {
    if (progress.isLoading) return <Loading />;
    return (
      <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donations.campaignsPage.campaigns")} tabIndex={0}>
        <Table sx={{ minWidth: 650 }}>
          {sortedCampaigns.length > 0 && (
            <SortableTableHead
              columns={tc.active ? toSortableColumns(tc, nativeColumns) : Object.values(nativeColumns)}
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

  if (!UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) return <></>;

  const lede = [
    Locale.label("donations.campaignsPage.campaignCount", "{count} campaigns").replace("{count}", stats.totalCampaigns.toString()),
    Locale.label("donations.campaignsPage.pledgedAmount", "{amount} pledged").replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(stats.totalPledged, currency, 0)),
    Locale.label("donations.campaignsPage.givenAmount", "{amount} given").replace("{amount}", CurrencyHelper.formatCurrencyWithLocale(stats.totalGiven, currency, 0))
  ].join(" · ");

  const canAdd = UserHelper.checkAccess(Permissions.givingApi.donations.edit);

  return (
    <>
      <PageHeader title={Locale.label("donations.campaignsPage.campaigns")} subtitle={Locale.label("donations.campaignsPage.subtitle")}>
        {canAdd && <HeaderPrimaryButton startIcon={<AddIcon />} onClick={() => openCampaign("")} data-testid="add-campaign-button">{Locale.label("donations.campaignsPage.addCampaign")}</HeaderPrimaryButton>}
      </PageHeader>

      <PageContainer>
        <Surface>
          <Stack spacing={3}>
            {!progress.isLoading && stats.totalCampaigns > 0 && (
              <ResultsBar end={tc.active ? <TableColumnsButton tableId="campaigns.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} /> : undefined}>
                <Typography variant="body2" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>{lede}</Typography>
              </ResultsBar>
            )}
            {getTable()}
          </Stack>
          {editCampaignId !== "notset" && (
            <Box id="edit-campaign-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3 }}>{getEditContent()}</Box>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};
