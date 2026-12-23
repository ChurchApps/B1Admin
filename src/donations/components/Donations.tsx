import React from "react";
import { useReactToPrint } from "react-to-print";
import { useNavigate } from "react-router-dom";
import { ArrayHelper, ApiHelper, UserHelper, DateHelper, CurrencyHelper, Permissions, UniqueIdHelper, Loading, Locale } from "@churchapps/apphelper";
import { type DonationBatchInterface, type FundInterface, type FundDonationInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableCell, TableRow, TableHead, Typography, Stack } from "@mui/material";
import { EmptyState } from "../../components";
import { RecordHeading, StatusBadge, TextAction, VerbRow, hoverRowSx, numericCellSx, tableScrollSx } from "../../components/ui";
import { CsvVerb } from "./GivingParts";
import UserContext from "../../UserContext";
import { BatchPrintDocument, getFundTotals, setEnteredByName } from "./BatchPrintDocument";
import { loadPeopleNames } from "../loadPeopleNames";
import { isReceived, isRefundRow, type DonationRecord } from "../types";
import { usePrintLogo } from "../../components/PrintChurchHeader";
import { CustomCell, ROW_ACTIONS_COLUMN, TableColumnsButton, useTableCustomization, exportHeadersWithCustom } from "../../customizations";
import { paymentMethodLabel } from "../../helpers/enumLabels";

interface Props {
  batch: DonationBatchInterface;
  funds: FundInterface[];
  editFunction: (id: string) => void;
  currency?: string;
  canEdit?: boolean;
}

const QBO_HEADERS = [
  { label: "JournalNo", key: "JournalNo" },
  { label: "JournalDate", key: "JournalDate" },
  { label: "AccountName", key: "AccountName" },
  { label: "Debits", key: "Debits" },
  { label: "Credits", key: "Credits" },
  { label: "Description", key: "Description" },
  { label: "Name", key: "Name" }
];

// QBO Journal Entry import format: one debit line (Undeposited Funds) plus one credit line per fund.
const buildQboJournalRows = (batch: DonationBatchInterface, donationIds: string[], fundDonations: FundDonationInterface[], funds: FundInterface[], currency: string, rates: Record<string, number>) => {
  const journalNo = batch.id || "";
  const journalDate = batch.batchDate ? batch.batchDate.split("T")[0] : "";
  const description = "Donation batch: " + (batch.name || journalNo);

  const fundTotals = getFundTotals(donationIds, fundDonations, currency, rates);
  const total = Array.from(fundTotals.values()).reduce((sum, amount) => sum + amount, 0);
  const rows = [{ JournalNo: journalNo, JournalDate: journalDate, AccountName: "Undeposited Funds", Debits: total.toFixed(2), Credits: "", Description: description, Name: "" }];
  fundTotals.forEach((amount, fundId) => {
    const fund = ArrayHelper.getOne(funds, "id", fundId);
    rows.push({ JournalNo: journalNo, JournalDate: journalDate, AccountName: fund?.name || "Unknown Fund", Debits: "", Credits: amount.toFixed(2), Description: description, Name: "" });
  });
  return rows;
};

const getDonationId = (d: DonationRecord) => d.id;

export const Donations: React.FC<Props> = ({ currency = "usd", ...props }) => {
  const { batch, funds, editFunction } = props;
  const context = React.useContext(UserContext);
  const navigate = useNavigate();
  const [donations, setDonations] = React.useState<DonationRecord[] | null>(null);
  const [fundDonations, setFundDonations] = React.useState<FundDonationInterface[]>([]);
  const [rates, setRates] = React.useState<Record<string, number>>({});
  const printRef = React.useRef<HTMLDivElement>(null);
  const [printing, setPrinting] = React.useState(false);
  const printLogo = usePrintLogo(context?.userChurch?.church?.id);
  const onAfterPrint = React.useCallback(() => setPrinting(false), []);
  const handlePrint = useReactToPrint({ contentRef: printRef, documentTitle: batch?.name, onAfterPrint });

  // The printout is only mounted while printing so the page doesn't carry a hidden second copy of every row.
  React.useEffect(() => {
    if (printing && printLogo.ready) handlePrint();
  }, [printing, printLogo.ready, handlePrint]);

  // Memoize permission check to avoid repeated calls
  // The batch page passes canEdit so a closed batch hides the Edit links; elsewhere it follows Edit Donations.
  const hasEditPermission = React.useMemo(() => UserHelper.checkAccess(Permissions.givingApi.donations.edit), []);
  const canEdit = props.canEdit ?? hasEditPermission;

  const nativeLabels: Record<string, string> = {
    method: Locale.label("donations.donations.method"),
    donor: Locale.label("common.name"),
    date: Locale.label("donations.donations.date"),
    memo: Locale.label("donations.donations.memo"),
    notes: Locale.label("donations.donations.notes"),
    amount: Locale.label("donations.donations.amt"),
    edit: ""
  };
  const tc = useTableCustomization<DonationRecord>({
    tableId: "donations.batchItems",
    builtInColumns: [
      { id: "method", label: nativeLabels.method },
      { id: "donor", label: nativeLabels.donor },
      { id: "date", label: nativeLabels.date },
      { id: "memo", label: nativeLabels.memo },
      { id: "notes", label: nativeLabels.notes },
      { id: "amount", label: nativeLabels.amount },
      { id: "edit", label: "" }
    ],
    rows: donations || [],
    getRowId: getDonationId
  });

  const populatePeople = React.useCallback(async (data: DonationRecord[]) => {
    const peopleIds = [...ArrayHelper.getIds(data, "personId"), ...ArrayHelper.getIds(data, "enteredBy")];
    if (peopleIds.length > 0) {
      const people = await loadPeopleNames(peopleIds);
      data.forEach((d) => {
        if (!UniqueIdHelper.isMissing(d.personId)) d.person = ArrayHelper.getOne(people, "id", d.personId);
        setEnteredByName(d, people);
      });
    }
    setDonations(data);
  }, []);

  const loadData = React.useCallback(() => {
    if (!batch?.id) return;
    Promise.all([
      ApiHelper.get("/donations?batchId=" + batch.id, "GivingApi"),
      ApiHelper.get("/funddonations?batchId=" + batch.id, "GivingApi"),
      // Server-owned exchange rates for the church currency; the total row converts gifts made in other currencies.
      ApiHelper.get("/donations/exchange-rates", "GivingApi").catch(() => null)
    ]).then(([donationsData, fundDonationsData, rateTable]: [DonationRecord[], FundDonationInterface[], { rates?: Record<string, number> } | null]) => {
      setRates(rateTable?.rates || {});
      setFundDonations(fundDonationsData || []);
      populatePeople(donationsData);
    });
  }, [batch, populatePeople]);

  const getHeaderActions = React.useCallback(() => {
    if (funds.length === 0 || !donations) return null;
    const donationIds = donations.filter(isReceived).map((d) => d.id || "");
    const qboRows = buildQboJournalRows(batch, donationIds, fundDonations, funds, currency, rates);
    return (
      <VerbRow>
        {donations.length > 0 && <TextAction small onClick={() => setPrinting(true)}>{Locale.label("common.print")}</TextAction>}
        {donations.length > 0 && (tc.active
          ? <CsvVerb data={tc.getExportData(donations)} customHeaders={exportHeadersWithCustom(donations, tc.getExportHeaders())} filename="donations.csv" text={Locale.label("donations.donations.export")} />
          : <CsvVerb data={donations} filename="donations.csv" text={Locale.label("donations.donations.export")} />)}
        {qboRows.length > 1 && <CsvVerb data={qboRows} filename="qbo-journal-entry.csv" customHeaders={QBO_HEADERS} text={Locale.label("donations.donations.exportQbo")} />}
        {tc.active && <TableColumnsButton tableId="donations.batchItems" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} />}
      </VerbRow>
    );
  }, [funds, donations, fundDonations, batch, currency, rates, tc]);

  // Memoize the total calculation to avoid recalculating on every render
  const donationsTotal = React.useMemo(() => {
    if (!donations || donations.length === 0) return 0;
    return donations.reduce((sum, donation) => {
      if (!isReceived(donation)) return sum;
      return sum + CurrencyHelper.convertAmount(donation.amount || 0, donation.currency || currency, currency, rates);
    }, 0);
  }, [donations, currency, rates]);

  const isConverted = React.useMemo(
    () => (donations || []).some((d) => d.currency && d.currency.toLowerCase() !== currency.toLowerCase() && !!rates[d.currency.toUpperCase()]),
    [donations, currency, rates]
  );

  const getTableHeader = React.useCallback(() => {
    if (props.funds.length === 0 || !donations || donations.length === 0) {
      return null;
    }

    if (tc.active) {
      const label = (id: string) => (tc.relabeledIds.has(id) ? tc.columns.find((c) => c.id === id)?.label ?? nativeLabels[id] : nativeLabels[id]);
      return (
        <TableHead>
          <TableRow>
            {tc.columns.map((c) => {
              if (!c.builtIn) return <TableCell key={c.id} align={c.align} sx={{ minWidth: c.width }}>{c.label}</TableCell>;
              if (c.id === "amount") return <TableCell key={c.id} align="right" sx={numericCellSx}>{label(c.id)}</TableCell>;
              if (c.id === "edit") return <TableCell key={c.id} align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>;
              return <TableCell key={c.id}>{label(c.id)}</TableCell>;
            })}
            {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>}
          </TableRow>
        </TableHead>
      );
    }

    return (
      <TableHead>
        <TableRow>
          <TableCell>{Locale.label("donations.donations.method")}</TableCell>
          <TableCell>{Locale.label("common.name")}</TableCell>
          <TableCell>{Locale.label("donations.donations.date")}</TableCell>
          <TableCell>{Locale.label("donations.donations.memo")}</TableCell>
          <TableCell>{Locale.label("donations.donations.notes")}</TableCell>
          <TableCell align="right" sx={numericCellSx}>{Locale.label("donations.donations.amt")}</TableCell>
          <TableCell align="right"><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>
        </TableRow>
      </TableHead>
    );
  }, [donations, props.funds.length, tc]);

  const getRows = React.useCallback(() => {
    const rows: React.ReactNode[] = [];

    if (props.funds.length === 0 || !donations || donations.length === 0) return rows;

    for (let i = 0; i < donations.length; i++) {
      const d = donations[i];
      const editButton = canEdit ? (
        <TextAction small data-cy={`edit-link-${i}`} onClick={() => editFunction(d.id || "")}>{Locale.label("common.edit")}</TextAction>
      ) : null;
      // Anyone who can see the batch can print a receipt; Edit stays behind canEdit.
      const receiptButton = (
        <TextAction small data-testid={"donation-receipt-" + d.id} onClick={() => navigate("/donations/receipt/" + d.id)}>{Locale.label("donations.donations.receipt")}</TextAction>
      );

      const isPending = d.status === "pending";
      const isRefunded = d.status === "refunded";
      const isFailed = d.status === "failed";
      const isPartlyRefunded = !isRefunded && fundDonations.some((fd) => fd.donationId === d.id && isRefundRow(fd));
      const builtInCells: Record<string, React.ReactNode> = {
        method: (
          <TableCell key="method">
            <Stack direction="row" spacing={1} alignItems="center">
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{[paymentMethodLabel(d.method), d.methodDetails].filter(Boolean).join(" - ") || "—"}</Typography>
              {isPending && <StatusBadge tone="warning">{Locale.label("donations.donations.pending")}</StatusBadge>}
              {isRefunded && <StatusBadge>{Locale.label("donations.donations.refunded")}</StatusBadge>}
              {isPartlyRefunded && <StatusBadge>{Locale.label("donations.donations.partlyRefunded")}</StatusBadge>}
              {isFailed && <StatusBadge tone="danger">{Locale.label("donations.donations.failedGift")}</StatusBadge>}
            </Stack>
          </TableCell>
        ),
        donor: (
          <TableCell key="donor">
            <Typography variant="body2">{d.person?.name.display || Locale.label("donations.donations.anon")}</Typography>
            {d.enteredByName && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }} data-testid="donation-entered-by">{Locale.label("donations.donations.enteredBy").replace("{name}", d.enteredByName)}</Typography>}
          </TableCell>
        ),
        date: (
          <TableCell key="date">
            <Typography variant="body2">{d.donationDate ? DateHelper.prettyDate(new Date(d.donationDate.split("T")[0] + "T00:00:00")) : ""}</Typography>
            {d.entryTime && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }} data-testid="donation-entered-at">{Locale.label("donations.donations.enteredAt").replace("{time}", DateHelper.prettyDateTime(new Date(d.entryTime)))}</Typography>}
          </TableCell>
        ),
        memo: (
          <TableCell key="memo">
            <Typography variant="body2" sx={{ maxWidth: 240, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }} data-testid="donation-memo">
              {d.memo || ""}
            </Typography>
          </TableCell>
        ),
        notes: (
          <TableCell key="notes">
            <Typography variant="body2" sx={{ maxWidth: 360, whiteSpace: "pre-wrap", overflowWrap: "anywhere", color: "text.secondary" }}>
              {d.notes || ""}
            </Typography>
          </TableCell>
        ),
        amount: (
          <TableCell key="amount" align="right" sx={numericCellSx}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: isPending ? "warning.main" : isRefunded || isFailed ? "text.disabled" : "text.primary", textDecoration: isRefunded || isFailed ? "line-through" : undefined }}>
              {CurrencyHelper.formatCurrencyWithLocale(d.amount || 0, d.currency || currency)}
            </Typography>
          </TableCell>
        ),
        edit: (
          <TableCell key="edit" align="right" className="rowActions">
            <Stack direction="row" spacing={1} justifyContent="flex-end">{receiptButton}{editButton}</Stack>
          </TableCell>
        )
      };
      rows.push(
        <TableRow key={i} sx={{ ...hoverRowSx, opacity: isPending || isRefunded || isFailed ? 0.8 : 1 }} data-testid={"donation-row-" + d.id}>
          {tc.columns.map((c) => (c.builtIn ? builtInCells[c.id] ?? <TableCell key={c.id} /> : <CustomCell key={c.id} tc={tc} row={d} col={c} />))}
          {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} align="right">{tc.renderRowActions(d)}</TableCell>}
        </TableRow>
      );
    }

    const totalAmount = (
      <>
        <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
          {CurrencyHelper.formatCurrencyWithLocale(donationsTotal, currency)}
        </Typography>
        {isConverted && <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>{Locale.label("donations.donations.convertedNote")}</Typography>}
      </>
    );
    if (tc.active) {
      rows.push(
        <TableRow key="total" sx={{ borderTop: 2, borderColor: "divider" }}>
          {tc.columns.map((c, idx) => {
            if (c.id === "amount" && c.builtIn) return <TableCell key={c.id} align="right" sx={numericCellSx}>{totalAmount}</TableCell>;
            if (idx === 0) return <TableCell key={c.id}><Typography variant="subtitle1" sx={{ fontWeight: 600 }}>{Locale.label("donations.donations.total")}</Typography></TableCell>;
            return <TableCell key={c.id} />;
          })}
          {tc.rowActions.length > 0 && <TableCell key={ROW_ACTIONS_COLUMN} />}
        </TableRow>
      );
      return rows;
    }

    rows.push(
      <TableRow key="total" sx={{ borderTop: 2, borderColor: "divider" }}>
        <TableCell>
          <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
            {Locale.label("donations.donations.total")}
          </Typography>
        </TableCell>
        <TableCell></TableCell>
        <TableCell></TableCell>
        <TableCell></TableCell>
        <TableCell align="right" sx={numericCellSx}>
          {totalAmount}
        </TableCell>
        <TableCell></TableCell>
      </TableRow>
    );

    return rows;
  }, [
    donations, fundDonations, props.funds.length, canEdit, editFunction, navigate, donationsTotal, isConverted, currency, tc
  ]);

  const getPrintContent = React.useCallback(() => {
    if (!printing || !donations || donations.length === 0) return null;
    return (
      <Box sx={{ display: "none" }}>
        <Box ref={printRef} sx={{ p: 2 }} data-testid="batch-print">
          <BatchPrintDocument churchName={context?.userChurch?.church?.name} logoUrl={printLogo.logoUrl} batch={batch} donations={donations} fundDonations={fundDonations} funds={funds} currency={currency} rates={rates} />
        </Box>
      </Box>
    );
  }, [
    printing, donations, fundDonations, funds, batch, currency, rates, context, printLogo.logoUrl
  ]);

  React.useEffect(() => {
    if (!UniqueIdHelper.isMissing(props.batch?.id)) loadData();
  }, [props.batch, loadData]);

  // Memoize the table content to avoid recreating when dependencies haven't changed
  const tableContent = React.useMemo(() => {
    if (!donations) return <Loading />;

    return (
      <Box>
        <RecordHeading label={Locale.label("donations.donations.don") + " (" + donations.length + ")"}>{getHeaderActions()}</RecordHeading>
        {props.funds.length === 0 || donations.length === 0
          ? <EmptyState variant="plain" title={Locale.label(props.funds.length === 0 ? "donations.donations.errMsg" : "donations.donations.noDonMsg")} />
          : (
            <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donations.donations.don")} tabIndex={0}>
              <Table sx={{ minWidth: 650 }}>
                {getTableHeader()}
                <TableBody>{getRows()}</TableBody>
              </Table>
            </Box>
          )}
        {getPrintContent()}
      </Box>
    );
  }, [donations, props.funds.length, getRows, getTableHeader, getHeaderActions, getPrintContent]);

  return tableContent;
};
