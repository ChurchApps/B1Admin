import React from "react";
import { FundEdit, GivingLinkDialog } from "./components";
import { UserHelper, Loading, Locale } from "@churchapps/apphelper";
import { Link } from "react-router-dom";
import { Permissions } from "@churchapps/apphelper";
import { type FundInterface } from "@churchapps/helpers";
import { Table, TableBody, TableCell, TableRow, Box, Link as MuiLink, Typography, Stack } from "@mui/material";
import { Add as AddIcon, QrCode2 as QrCodeIcon, VolunteerActivism as FundIcon } from "@mui/icons-material";
import { useQuery } from "@tanstack/react-query";
import { PageHeader, PageContainer, Surface, EmptyState, ExportButton, HeaderPrimaryButton, HeaderSecondaryButton, ResultsBar, StatusBadge, SortableTableHead, TextAction, VerbRow, hoverRowSx, tableScrollSx } from "../components/ui";
import { useSortableData } from "../hooks";
import { useRequirePermission } from "../hooks";
import { CustomCell, ROW_ACTIONS_COLUMN, TableColumnsButton, toSortableColumns, useTableCustomization, exportHeadersWithCustom } from "../customizations";

const getFundId = (f: FundInterface) => f.id;

export const FundsPage = () => {
  const [editFundId, setEditFundId] = React.useState("notset");
  // A fund opens its own link; "page" opens the plain giving-page link.
  const [linkFund, setLinkFund] = React.useState<FundInterface | "page" | null>(null);

  const funds = useQuery<FundInterface[]>({
    queryKey: ["/funds", "GivingApi"],
    placeholderData: []
  });

  const nativeColumns = {
    name: { key: "name", label: Locale.label("common.name"), sortable: true },
    taxDeductible: { key: "taxDeductible", label: Locale.label("donations.fundsPage.taxStatus") },
    edit: { key: "edit", label: "", align: "right" as const }
  };
  const tc = useTableCustomization<FundInterface>({
    tableId: "funds.list",
    builtInColumns: [
      { id: "name", label: nativeColumns.name.label, sortable: true },
      { id: "taxDeductible", label: nativeColumns.taxDeductible.label },
      { id: "edit", label: "" }
    ],
    rows: funds.data || [],
    getRowId: getFundId
  });

  const { sorted: sortedFunds, sortBy, sortDirection, handleSort } = useSortableData<FundInterface>(funds.data || [], tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", tc.comparators);

  const openFund = (id: string) => {
    setEditFundId(id);
    setTimeout(() => document.getElementById("edit-fund-bar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const fundUpdated = () => {
    setEditFundId("notset");
    funds.refetch();
  };

  const getSidebarModules = () => {
    const result = [];
    if (editFundId !== "notset") {
      const fund = editFundId === "" ? { id: "", name: "", taxDeductible: true } : (funds.data || []).find((f) => f.id === editFundId) || { id: "", name: "" };
      result.push(<FundEdit key={result.length - 1} fund={fund} updatedFunction={fundUpdated} />);
    }
    return result;
  };

  const getRows = () => {
    const result: JSX.Element[] = [];

    if (sortedFunds.length === 0) {
      result.push(
        <TableRow key="0">
          <EmptyState variant="table" colSpan={tc.active ? tc.columns.length + (tc.rowActions.length ? 1 : 0) : 3} icon={<FundIcon />} title={Locale.label("donations.funds.noFund")} />
        </TableRow>
      );
      return result;
    }

    const canEdit = UserHelper.checkAccess(Permissions.givingApi.donations.edit);
    const canViewFund = UserHelper.checkAccess(Permissions.givingApi.donations.view);

    for (let i = 0; i < sortedFunds.length; i++) {
      const f = sortedFunds[i];
      const fundLink = canViewFund ? (
        <MuiLink component={Link} to={"/donations/funds/" + f.id} underline="hover" variant="body2" sx={{ fontWeight: 600 }}>
          {f.name}
        </MuiLink>
      ) : (
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {f.name}
        </Typography>
      );

      const builtInCells: Record<string, React.ReactNode> = {
        name: (
          <TableCell key="name">
            <Stack direction="row" spacing={1} alignItems="center">
              {fundLink}
              {f.visible === false && <StatusBadge>{Locale.label("donations.funds.hidden")}</StatusBadge>}
            </Stack>
          </TableCell>
        ),
        taxDeductible: (
          <TableCell key="taxDeductible">
            <Box component="p" sx={{ m: 0 }}>
              {f.taxDeductible ? (
                <StatusBadge tone="success" variant="dot">{Locale.label("donations.fundsPage.taxDeductible")}</StatusBadge>
              ) : (
                <StatusBadge tone="neutral" variant="dot">{Locale.label("donations.fundsPage.nonDeductible")}</StatusBadge>
              )}
            </Box>
          </TableCell>
        ),
        edit: (
          <TableCell key="edit" align="right">
            <VerbRow sx={{ justifyContent: "flex-end" }}>
              {canViewFund && <TextAction small data-testid={`giving-link-${i}`} onClick={() => setLinkFund(f)}>{Locale.label("donations.givingLink.button")}</TextAction>}
              {canEdit && <TextAction small data-cy={`edit-${i}`} onClick={() => openFund(f.id || "")}>{Locale.label("common.edit")}</TextAction>}
            </VerbRow>
          </TableCell>
        )
      };

      result.push(
        <TableRow key={i} sx={hoverRowSx}>
          {tc.columns.map((c) => (c.builtIn ? builtInCells[c.id] ?? <TableCell key={c.id} /> : <CustomCell key={c.id} tc={tc} row={f} col={c} />))}
          {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} align="right">{tc.renderRowActions(f)}</TableCell>}
        </TableRow>
      );
    }
    return result;
  };

  const getTable = () => {
    if (funds.isLoading) return <Loading />;
    else {
      return (
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donations.funds.fund")} tabIndex={0}>
          <Table sx={{ minWidth: 650 }}>
            {sortedFunds.length > 0 && (
              <SortableTableHead
                columns={tc.active ? toSortableColumns(tc, nativeColumns) : [nativeColumns.name, nativeColumns.taxDeductible, nativeColumns.edit]}
                sortBy={sortBy}
                sortDirection={sortDirection}
                onSort={handleSort}
              />
            )}
            <TableBody>{getRows()}</TableBody>
          </Table>
        </Box>
      );
    }
  };

  const denied = useRequirePermission(Permissions.givingApi.donations.viewSummary);
  if (denied) return denied;

  const canEdit = UserHelper.checkAccess(Permissions.givingApi.donations.edit);

  return (
    <>
      <PageHeader title={Locale.label("donations.donations.funds")} subtitle={Locale.label("donations.fundsPage.subtitle")}>
        <HeaderSecondaryButton startIcon={<QrCodeIcon />} onClick={() => setLinkFund("page")} data-testid="giving-page-link-button">{Locale.label("donations.givingLink.pageButton")}</HeaderSecondaryButton>
        {(funds.data?.length || 0) > 0 && (tc.active
          ? <ExportButton data={tc.getExportData(funds.data || [])} customHeaders={exportHeadersWithCustom(funds.data || [], tc.getExportHeaders())} filename="funds.csv" text={Locale.label("donations.fundsPage.export")} />
          : <ExportButton data={funds.data || []} filename="funds.csv" text={Locale.label("donations.fundsPage.export")} />)}
        {canEdit && <HeaderPrimaryButton startIcon={<AddIcon />} onClick={() => openFund("")} data-testid="add-fund-button">{Locale.label("donations.fundsPage.addFund")}</HeaderPrimaryButton>}
      </PageHeader>

      <PageContainer>
        <Surface>
          <Stack spacing={3}>
            {!funds.isLoading && (
              <ResultsBar end={tc.active ? <TableColumnsButton tableId="funds.list" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} /> : undefined}>
                <Typography variant="body2" color="text.secondary">{Locale.label("donations.fundsPage.fundCount", "{count} funds").replace("{count}", sortedFunds.length.toString())}</Typography>
              </ResultsBar>
            )}
            {getTable()}
          </Stack>
          {editFundId !== "notset" && (
            <Box id="edit-fund-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3 }}>{getSidebarModules()}</Box>
          )}
        </Surface>
      </PageContainer>

      {linkFund && <GivingLinkDialog fund={linkFund === "page" ? null : linkFund} onClose={() => setLinkFund(null)} />}
    </>
  );
};
