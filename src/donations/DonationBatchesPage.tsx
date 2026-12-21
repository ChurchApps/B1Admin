import React from "react";
import { BatchEdit, DonationEvents } from "./components";
import { DateHelper, Loading, CurrencyHelper, Locale } from "@churchapps/apphelper";
import { Link } from "react-router-dom";
import { Permissions } from "@churchapps/apphelper";
import { type DonationBatchInterface } from "@churchapps/helpers";
import { useQuery } from "@tanstack/react-query";
import { Table, TableBody, TableCell, TableRow, Box, Link as MuiLink, Stack } from "@mui/material";
import { Add as AddIcon, ErrorOutline as FailedIcon, Print as PrintIcon, VolunteerActivism as DonationIcon } from "@mui/icons-material";
import { ErrorState, PageHeader, PageContainer, Surface, EmptyState, ExportButton, HeaderPrimaryButton, HeaderTextButton, PillTabs, ResultsBar, SortableTableHead, StatusBadge, TextAction, YearPills, hoverRowSx, numericCellSx, stackedListSx, tableScrollSx, yearOf, yearsFromDates, withCurrentYear } from "../components/ui";
import { useSortableData } from "../hooks";
import { PermissionDenied } from "../components/PermissionDenied";
import { Lede } from "./components/GivingParts";
import { type BatchWithStatus, canChangeBatch, canEditDonations, canEnterDonations, canOpenBatch, canSeeBatches, canSeeClosedBatches, canViewDonations, enterDonationsPermission, isBatchClosed } from "./batchAccess";
import { canImportMissingGifts } from "./stripeGateway";
import { ROW_ACTIONS_COLUMN, TableColumnsButton, toSortableColumns, useTableCustomization, exportHeadersWithCustom } from "../customizations";

type BatchRow = BatchWithStatus & { isConverted?: boolean };
type BatchStatusFilter = "all" | "open" | "closed";

const batchComparators = { batchDate: (a: DonationBatchInterface, b: DonationBatchInterface) => new Date(a.batchDate || 0).getTime() - new Date(b.batchDate || 0).getTime() };
const getBatchId = (b: BatchRow) => b.id;

export const DonationBatchesPage = () => {
  const [editBatchId, setEditBatchId] = React.useState("notset");
  const [currency, setCurrency] = React.useState<string>("usd");
  const [year, setYear] = React.useState<number | null>(null);
  const [status, setStatus] = React.useState<BatchStatusFilter>("open");
  const [eventsOpen, setEventsOpen] = React.useState(false);

  // Each batch's totalAmount arrives already converted into the church currency by the Api, so they can be added up.
  const batches = useQuery<BatchRow[]>({ queryKey: ["/donationbatches", "GivingApi"] });
  const eventLogs = useQuery<{ resolved?: boolean }[]>({ queryKey: ["/eventLog/type/failed", "GivingApi"], placeholderData: [] });
  const gateways = useQuery<{ provider?: string }[]>({ queryKey: ["/gateways", "GivingApi"], placeholderData: [], enabled: canEditDonations() });

  const nativeColumns = {
    name: { key: "name", label: Locale.label("common.name"), sortable: true },
    batchDate: { key: "batchDate", label: Locale.label("donations.donationsPage.date"), sortable: true },
    donationCount: { key: "donationCount", label: Locale.label("donations.donationsPage.don"), align: "right" as const },
    totalAmount: { key: "totalAmount", label: Locale.label("donations.donationsPage.total"), align: "right" as const },
    status: { key: "status", label: Locale.label("donations.donationBatchesPage.status", "Status") },
    edit: { key: "edit", label: "", align: "right" as const }
  };
  const tc = useTableCustomization<BatchRow>({
    tableId: "donations.batches",
    builtInColumns: [
      { id: "name", label: nativeColumns.name.label, sortable: true },
      { id: "batchDate", label: nativeColumns.batchDate.label, sortable: true },
      { id: "donationCount", label: nativeColumns.donationCount.label },
      { id: "totalAmount", label: nativeColumns.totalAmount.label },
      { id: "status", label: nativeColumns.status.label },
      { id: "edit", label: "" }
    ],
    rows: batches.data || [],
    getRowId: getBatchId
  });
  const comparators = React.useMemo(() => (tc.active ? { ...batchComparators, ...tc.comparators } : batchComparators), [tc.active, tc.comparators]);

  const { sorted: sortedBatches, sortBy, sortDirection, handleSort } = useSortableData<BatchRow>(batches.data || [], tc.defaultSort?.column || "", tc.defaultSort?.direction || "asc", comparators);

  const refetchBatches = batches.refetch;
  const openBatch = (id: string) => {
    setEditBatchId(id);
    setTimeout(() => document.getElementById("edit-batch-bar")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  };

  const batchUpdated = React.useCallback(() => {
    setEditBatchId("notset");
    refetchBatches();
  }, [refetchBatches]);

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => {
      setCurrency(result);
    });
  }, []);

  // Enter Donations needs the batch list to find the batch it is entering into.
  if (!canSeeBatches()) return <PermissionDenied permissions={[Permissions.givingApi.donations.viewSummary, enterDonationsPermission]} />;

  const years = withCurrentYear(yearsFromDates((batches.data || []).map((b) => b.batchDate)));
  const inYear = year === null ? sortedBatches : sortedBatches.filter((b) => yearOf(b.batchDate) === year);
  // Closing a batch is the archive step: the status pills narrow the list to the batches still being worked on, or the finished ones.
  const yearBatches = status === "all" ? inYear : inYear.filter((b) => (status === "closed") === isBatchClosed(b));
  const totalDonations = yearBatches.reduce((sum, b) => sum + (b.donationCount || 0), 0);
  const totalAmount = yearBatches.reduce((sum, b) => sum + (b.totalAmount || 0), 0);
  const isConverted = yearBatches.some((b) => b.isConverted);
  const unresolvedEvents = (eventLogs.data || []).filter((log) => !log.resolved).length;

  // Print covers the batches on screen: the selected year, or every batch date when All is picked.
  const batchDates = yearBatches.map((b) => (b.batchDate || "").toString().split("T")[0]).filter(Boolean).sort();
  const printStart = year === null ? batchDates[0] : year + "-01-01";
  const printEnd = year === null ? batchDates[batchDates.length - 1] : year + "-12-31";
  const printLink = "/donations/batches/print-all" + (printStart && printEnd ? "?start=" + printStart + "&end=" + printEnd : "");

  const canEdit = canEditDonations();
  const canImport = canImportMissingGifts(gateways.data);
  const canAdd = canEnterDonations();
  // Enter Donations on its own gets only open batches from the Api, so the status pills, Print and Export are left off.
  const showClosed = canSeeClosedBatches();

  const editBatch = editBatchId === "notset" ? undefined : editBatchId === "" ? {} : (sortedBatches.find((b) => b.id === editBatchId) || { id: editBatchId });

  const getRows = () => {
    if (yearBatches.length === 0) {
      // The page opens on Open, so a church that closed every batch is told where they went.
      const emptyTitle = status === "open" && inYear.length > 0
        ? Locale.label("donations.donationBatchesPage.noOpenBatches", "No open batches. Choose All to see closed batches.")
        : Locale.label("donations.donationsPage.noBatch");
      return (
        <TableRow key="0">
          <EmptyState variant="table" colSpan={tc.active ? tc.columns.length + (tc.rowActions.length ? 1 : 0) : 6} icon={<DonationIcon />} title={emptyTitle} />
        </TableRow>
      );
    }

    return yearBatches.map((b, i) => {
      const dateObj = b.batchDate ? new Date(b.batchDate.toString().split("T")[0] + "T00:00:00") : new Date();
      const builtInCells: Record<string, React.ReactNode> = {
        name: (
          <TableCell key="name">
            {canOpenBatch(b)
              ? <MuiLink component={Link} to={"/donations/batches/" + b.id} underline="hover" sx={{ fontWeight: 600 }}>{b.name}</MuiLink>
              : <Box component="span" sx={{ fontWeight: 600 }}>{b.name}</Box>}
          </TableCell>
        ),
        batchDate: <TableCell key="batchDate"><Box component="p" sx={{ m: 0 }}>{DateHelper.prettyDate(dateObj)}</Box></TableCell>,
        donationCount: <TableCell key="donationCount" align="right" sx={numericCellSx}><Box component="span" sx={{ display: { sm: "none" } }}>{nativeColumns.donationCount.label} </Box>{b.donationCount}</TableCell>,
        totalAmount: (
          <TableCell key="totalAmount" align="right" sx={numericCellSx}>
            <Box component="span" sx={{ display: { sm: "none" } }}>{nativeColumns.totalAmount.label} </Box>
            <Box component="span" data-testid="batch-row-total" sx={{ fontWeight: 600 }}>{CurrencyHelper.formatCurrencyWithLocale(b.totalAmount || 0, currency)}</Box>
          </TableCell>
        ),
        status: (
          <TableCell key="status" data-testid="batch-row-status">
            {isBatchClosed(b)
              ? <StatusBadge tone="neutral" variant="dot">{Locale.label("donations.donationBatchPage.closed", "Closed")}</StatusBadge>
              : <StatusBadge tone="success" variant="dot">{Locale.label("donations.donationBatchPage.open", "Open")}</StatusBadge>}
          </TableCell>
        ),
        edit: (
          <TableCell key="edit" align="right">
            {canChangeBatch(b) && <TextAction small aria-label={Locale.label("common.edit") + " " + b.name} data-cy={`edit-${i}`} onClick={() => openBatch(b.id || "")}>{Locale.label("common.edit")}</TextAction>}
          </TableCell>
        )
      };
      return (
        <TableRow key={b.id || i} sx={hoverRowSx}>
          {tc.columns.map((c) => (c.builtIn ? builtInCells[c.id] ?? <TableCell key={c.id} /> : (
            <TableCell key={c.id} align={c.align} data-testid={`custom-cell-${c.id}`}>
              <Box component="span" sx={{ display: { sm: "none" } }}>{c.label} </Box>
              {tc.renderCell(b, c)}
            </TableCell>
          )))}
          {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} align="right">{tc.renderRowActions(b)}</TableCell>}
        </TableRow>
      );
    });
  };

  const lede = [
    Locale.label("donations.donationBatchesPage.batchCount", "{count} batches").replace("{count}", yearBatches.length.toString()),
    Locale.label("donations.donationBatchesPage.giftCount", "{count} gifts").replace("{count}", totalDonations.toString()),
    CurrencyHelper.formatCurrencyWithLocale(totalAmount, currency, 0) + (isConverted ? " (" + Locale.label("donations.donations.convertedNote") + ")" : "")
  ].join(" · ");

  return (
    <>
      <PageHeader title={Locale.label("donations.donations.batches")} subtitle={Locale.label("donations.donationBatchesPage.subtitle")}>
        {canEdit && canImport && <HeaderTextButton component={Link} to="/donations/stripe-import">{Locale.label("donations.donationBatchesPage.importMissingGiftsLink")}</HeaderTextButton>}
        {(eventLogs.data?.length || 0) > 0 && (
          <HeaderTextButton startIcon={<FailedIcon />} onClick={() => setEventsOpen(!eventsOpen)} data-testid="failed-events-verb">
            {Locale.label("donations.donationBatchesPage.failedEvents", "Failed events ({count})").replace("{count}", unresolvedEvents.toString())}
          </HeaderTextButton>
        )}
        {canViewDonations() && (batches.data?.length || 0) > 0 && <HeaderTextButton startIcon={<PrintIcon />} component={Link} to={printLink} data-testid="print-batches-button">{Locale.label("common.print")}</HeaderTextButton>}
        {showClosed && yearBatches.length > 0 && (tc.active
          ? <ExportButton data={tc.getExportData(yearBatches)} customHeaders={exportHeadersWithCustom(yearBatches, tc.getExportHeaders())} filename="donationbatches.csv" text={Locale.label("donations.donationBatchesPage.export")} />
          : <ExportButton data={yearBatches} filename="donationbatches.csv" text={Locale.label("donations.donationBatchesPage.export")} />)}
        {canAdd && <HeaderPrimaryButton startIcon={<AddIcon />} onClick={() => openBatch("")} data-testid="add-batch-button">{Locale.label("donations.donationBatchesPage.addBatch")}</HeaderPrimaryButton>}
      </PageHeader>

      <PageContainer>
        <Surface>
          <Stack spacing={3}>
            <Stack direction={{ xs: "column", md: "row" }} spacing={{ xs: 1.5, md: 3 }} useFlexGap sx={{ alignItems: { md: "center" } }}>
              <YearPills years={years} value={year} onChange={setYear} allLabel={Locale.label("donations.donationBatchesPage.allYears", "All")} />
              {showClosed && <PillTabs
                options={[
                  { value: "all", label: Locale.label("donations.donationBatchesPage.allYears", "All"), "data-testid": "batch-status-pill-all" },
                  { value: "open", label: Locale.label("donations.donationBatchPage.open", "Open"), "data-testid": "batch-status-pill-open" },
                  { value: "closed", label: Locale.label("donations.donationBatchPage.closed", "Closed"), "data-testid": "batch-status-pill-closed" }
                ]}
                value={status}
                onChange={(v) => setStatus(v as BatchStatusFilter)}
                aria-label={Locale.label("donations.donationBatchesPage.status", "Status")}
                data-testid="batch-status-pills"
                sx={{ ml: { md: "auto" }, flexShrink: 0 }}
              />}
            </Stack>
            {batches.isSuccess && (
              <ResultsBar end={tc.active ? <TableColumnsButton tableId="donations.batches" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} lockedIds={["name"]} /> : undefined}>
                <Lede data-testid="batches-lede">{lede}</Lede>
              </ResultsBar>
            )}

            {batches.isLoading ? <Loading /> : batches.isLoadingError ? <ErrorState bordered={false} onRetry={() => batches.refetch()} /> : (
              <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donations.donations.batches")} tabIndex={0}>
                <Table sx={[
                  stackedListSx,
                  {
                    // Keep the two sort controls within reach above the stacked rows.
                    "@media (max-width: 599px)": {
                      "& > thead": { position: "static", display: "block", width: "100%", height: "auto", clipPath: "none", overflow: "visible" },
                      "& > thead > tr": { display: "flex", flexWrap: "wrap" },
                      "& > thead th": { minWidth: 0, px: 1, whiteSpace: "normal" },
                      "& > thead th:not(:has(.MuiTableSortLabel-root))": { position: "absolute", clipPath: "inset(50%)", width: 1, height: 1, overflow: "hidden" }
                    }
                  }
                ]}>
                  {yearBatches.length > 0 && (
                    <SortableTableHead
                      columns={tc.active ? toSortableColumns(tc, nativeColumns) : [nativeColumns.name, nativeColumns.batchDate, nativeColumns.donationCount, nativeColumns.totalAmount, nativeColumns.status, nativeColumns.edit]}
                      sortBy={sortBy}
                      sortDirection={sortDirection}
                      onSort={handleSort}
                    />
                  )}
                  <TableBody>{getRows()}</TableBody>
                </Table>
              </Box>
            )}
          </Stack>

          {eventsOpen && <Box sx={{ mt: 3 }}><DonationEvents /></Box>}

          {editBatch && (
            <Box id="edit-batch-bar" sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 3 }}>
              <BatchEdit key={editBatchId || "new"} batch={editBatch} updatedFunction={batchUpdated} canDelete={canEdit} />
            </Box>
          )}
        </Surface>
      </PageContainer>
    </>
  );
};
