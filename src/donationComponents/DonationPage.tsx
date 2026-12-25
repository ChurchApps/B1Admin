"use client";

import { useChurchCurrency } from "../hooks/useChurchCurrency";
import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { CurrencyHelper, DateHelper, Loading, Locale, UserHelper } from "@churchapps/apphelper";
import { MultiGatewayDonationForm, RecurringDonations, PaymentMethods, SavedPaymentMethod, getPaymentProvider } from "@churchapps/apphelper/donations";
import { giftAmount, personGiftsKey, personLedger } from "../donations/personGifts";
import type { DonationInterface, PersonInterface, PaymentMethodInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableRow, TableCell, TableHead, Alert, Link } from "@mui/material";
import { BackVerb, RecordHeading, TextAction, VerbRow, YearLedger, numericCellSx, pickDefaultYear, tableScrollSx, withCurrentYear } from "../components/ui";
import { currentStatementYear, parseStartMonth, statementYearLabel } from "../donations/statementPeriod";
import { CsvVerb } from "../donations/components/GivingParts";
import { CustomCell, TableColumnsButton, useTableCustomization } from "../customizations";
import { paymentMethodLabel } from "../helpers/enumLabels";

interface Props {
  person: PersonInterface;
  statementYearStartMonth?: string;
}

type Slice = "" | "give" | "recurring" | "methods";

// /paymentmethods/personid returns either a flat list of methods or (older Api) one row holding the raw gateway cards and banks.
type PaymentMethodsRow = PaymentMethodInterface & {
  cards?: { data?: Record<string, unknown>[] };
  banks?: { data?: Record<string, unknown>[] };
  customer?: { id?: string };
};

const csvHeaders = [
  { label: "amount", key: "amount" },
  { label: "donationDate", key: "donationDate" },
  { label: "fundName", key: "fund.name" },
  { label: "method", key: "method" },
  { label: "methodDetails", key: "methodDetails" },
  { label: "notes", key: "notes" }
];

function paymentDetails(rows: PaymentMethodsRow[]) {
  const first = rows[0];
  if (first?.cards?.data || first?.banks?.data) {
    const methods = [...(first.cards?.data || []), ...(first.banks?.data || [])];
    return { paymentMethods: methods.map((method) => new SavedPaymentMethod(method)), customerId: first.customer?.id };
  }
  return {
    paymentMethods: rows.filter((method) => getPaymentProvider(method.provider).capabilities.savedCard).map((method) => new SavedPaymentMethod(method)),
    customerId: rows.find((method) => method.customerId)?.customerId
  };
}

export const DonationPage: React.FC<Props> = ({ person, statementYearStartMonth }) => {
  const [message, setMessage] = React.useState<string | null>(null);
  const [slice, setSlice] = React.useState<Slice>("");
  const [year, setYear] = React.useState<number | null>();
  const { currency, gateways: paymentGateways, ready } = useChurchCurrency();
  const startMonth = parseStartMonth(statementYearStartMonth);
  const gifts = useQuery<DonationInterface[]>({
    queryKey: personGiftsKey(person.id),
    enabled: !!person.id,
    staleTime: 5_000,
    refetchOnWindowFocus: false
  });
  const hasGateway = paymentGateways.length > 0;
  const methods = useQuery({
    queryKey: ["/paymentmethods/personid/" + person.id, "GivingApi"],
    enabled: !!person.id && hasGateway,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
    select: paymentDetails
  });
  const { paymentMethods = [], customerId = "" } = hasGateway ? methods.data ?? {} : {};
  const handleDataUpdate = (message?: string) => {
    setMessage(message || null);
    void gifts.refetch();
    if (hasGateway) void methods.refetch();
  };

  const money = (n: number) => CurrencyHelper.formatCurrencyWithLocale(n || 0, currency);
  const all = gifts.data || [];
  const { byYear, dataYears, lifetime } = React.useMemo(() => personLedger(all, startMonth), [all, startMonth]);
  const thisYear = currentStatementYear(startMonth);
  const years = withCurrentYear(dataYears, thisYear);
  const selectedYear = year === undefined ? pickDefaultYear(dataYears, thisYear) : year;
  const yearGifts = selectedYear === null ? all : byYear.get(selectedYear) || [];
  // person.donations: church columns and row actions on the gift table. With none, the table is unchanged.
  const tableColumns = [
    { id: "batch", label: Locale.label("donation.page.batch") },
    { id: "date", label: Locale.label("donation.page.date") },
    { id: "method", label: Locale.label("donation.page.method") },
    { id: "fund", label: Locale.label("donation.page.fund") },
    { id: "notes", label: Locale.label("donation.page.notes") },
    { id: "amount", label: Locale.label("donation.page.amount") }
  ];
  const tc = useTableCustomization({ tableId: "person.donations", builtInColumns: tableColumns, rows: yearGifts, getRowId: (d: DonationInterface) => d.id });
  const columnCount = tc.columns.length + (tc.rowActions.length ? 1 : 0);
  const yearLabel = (y: number) => statementYearLabel(y, startMonth);
  const yearTotal = yearGifts.reduce((sum, d) => sum + giftAmount(d), 0);
  const firstYear = dataYears[dataYears.length - 1];

  const summary = () => {
    if (all.length === 0) return "";
    const since = Locale.label("donation.page.sinceYear", "{amount} since {year}").replace("{amount}", money(lifetime)).replace("{year}", yearLabel(firstYear));
    if (selectedYear === null) return Locale.label("donation.page.giftCount", "{count} gifts").replace("{count}", String(all.length)) + " · " + since;
    return (yearGifts.length === 1 ? Locale.label("donation.page.giftsInYearSingular", "{count} gift in {year}") : Locale.label("donation.page.giftsInYear", "{count} gifts in {year}")).replace("{count}", String(yearGifts.length)).replace("{year}", yearLabel(selectedYear)) + " · " + since;
  };

  const getRows = () => {
    if (all.length === 0 || yearGifts.length === 0) {
      const text = all.length === 0 ? Locale.label("donation.page.willAppear") : Locale.label("donation.page.noGiftsInYear", "No gifts in {year}.").replace("{year}", selectedYear === null ? "" : yearLabel(selectedYear));
      return (
        <TableRow>
          <TableCell colSpan={columnCount} sx={{ color: "text.secondary" }}>{text}</TableCell>
        </TableRow>
      );
    }
    const cells: Record<string, (d: DonationInterface) => React.ReactNode> = {
      batch: (d) => (
        <TableCell key="batch">
          {d.batchId ? <Link component={RouterLink} to={"/donations/batches/" + d.batchId} underline="hover">{Locale.label("donation.page.viewBatch")}</Link> : ""}
        </TableCell>
      ),
      date: (d) => <TableCell key="date">{d.donationDate ? DateHelper.prettyDate(new Date(d.donationDate.split("T")[0] + "T00:00:00")) : ""}</TableCell>,
      method: (d) => <TableCell key="method">{[paymentMethodLabel(d.method), d.methodDetails].filter(Boolean).join(" - ")}</TableCell>,
      fund: (d) => <TableCell key="fund">{d.fund?.name}</TableCell>,
      notes: (d) => (
        <TableCell key="notes">
          <Box component="span" sx={{ display: "inline-block", maxWidth: 360, whiteSpace: "pre-wrap", overflowWrap: "anywhere", verticalAlign: "bottom" }}>
            {d.notes || ""}
          </Box>
        </TableCell>
      ),
      amount: (d) => <TableCell key="amount" align="right" sx={{ ...numericCellSx, fontWeight: 600 }}>{money(giftAmount(d))}</TableCell>
    };
    return yearGifts.map((d, i) => (
      <TableRow key={(d.id || "") + i}>
        {tc.columns.map((c) => (c.builtIn ? cells[c.id]?.(d) : <CustomCell key={c.id} tc={tc} row={d} col={c} />))}
        {tc.rowActions.length > 0 && <TableCell align="right">{tc.renderRowActions(d)}</TableCell>}
      </TableRow>
    ));
  };

  const ledger = () => {
    if (!ready || gifts.isLoading) return <Loading />;
    return (
      <YearLedger
        title={Locale.label("donation.page.giving", "Giving")}
        headline={all.length > 0 ? money(yearTotal) : undefined}
        summary={summary()}
        years={all.length > 0 ? years : []}
        year={selectedYear}
        onYearChange={setYear}
        formatYear={yearLabel}
        allLabel={Locale.label("donation.page.allYears", "All years")}
        actions={(
          <VerbRow>
            {selectedYear !== null && yearGifts.length > 0 && person.id && (
              <TextAction to={"/donations/print/" + person.id + "?year=" + selectedYear} component={RouterLink} data-testid="giving-statement">{Locale.label("donation.page.statement", "Statement")}</TextAction>
            )}
            {yearGifts.length > 0 && <CsvVerb data={tc.active ? tc.getExportData(yearGifts) : yearGifts} filename={(selectedYear ?? "all") + "_donations"} customHeaders={tc.active ? [...csvHeaders, ...tc.getExportHeaders()] : csvHeaders} text={Locale.label("donation.page.csv", "CSV")} />}
            {hasGateway && <TextAction onClick={() => setSlice("give")} data-testid="giving-give">{Locale.label("donation.page.give", "Give")}</TextAction>}
            <TextAction onClick={() => setSlice("recurring")} data-testid="giving-recurring">{Locale.label("donation.page.recurring", "Recurring")}</TextAction>
            <TextAction onClick={() => setSlice("methods")} data-testid="giving-payment-methods">{Locale.label("donation.page.paymentMethods", "Payment methods")}</TextAction>
            {tc.active && <TableColumnsButton tableId="person.donations" columns={tc.pickerColumns} isColumnVisible={tc.isColumnVisible} setColumnVisible={tc.setColumnVisible} resetToChurchDefault={tc.resetToChurchDefault} hasUserOverrides={tc.hasUserOverrides} />}
          </VerbRow>
        )}>
        <Box sx={tableScrollSx} role="region" aria-label={Locale.label("donation.donationPage.donations")} tabIndex={0}>
          <Table>
            {all.length > 0 && (
              <TableHead>
                <TableRow>
                  {tc.columns.map((c) => (c.id === "amount" && c.builtIn
                    ? <TableCell key={c.id} align="right" sx={numericCellSx}>{c.label}</TableCell>
                    : <TableCell key={c.id} align={c.builtIn ? undefined : c.align}>{c.label}</TableCell>))}
                  {tc.rowActions.length > 0 && <TableCell><span className="sr-only">{Locale.label("common.actions")}</span></TableCell>}
                </TableRow>
              </TableHead>
            )}
            <TableBody>{getRows()}</TableBody>
          </Table>
        </Box>
      </YearLedger>
    );
  };

  const sliceShell = (title: string, body: () => React.ReactNode) => (
    <Box>
      <Box sx={{ mb: 2 }}>
        <BackVerb name={Locale.label("donation.page.giving", "Giving")} onClick={() => setSlice("")} data-testid="giving-back" />
      </Box>
      <RecordHeading label={title} />
      {!ready || methods.isFetching || gifts.isLoading ? <Loading /> : body()}
    </Box>
  );

  const content = () => {
    switch (slice) {
      case "give":
        return sliceShell(Locale.label("donation.page.give", "Give"), () => (
          <MultiGatewayDonationForm
            person={person}
            customerId={customerId}
            paymentMethods={paymentMethods}
            paymentGateways={paymentGateways}
            donationSuccess={handleDataUpdate}
            church={UserHelper.currentUserChurch?.church}
          />
        ));
      case "recurring":
        return sliceShell(Locale.label("donation.page.recurring", "Recurring"), () => (
          <RecurringDonations customerId={customerId} paymentMethods={paymentMethods} appName="" dataUpdate={handleDataUpdate} />
        ));
      case "methods":
        return sliceShell(Locale.label("donation.page.paymentMethods", "Payment methods"), () => (
          <PaymentMethods person={person} customerId={customerId} paymentMethods={paymentMethods} appName="" dataUpdate={handleDataUpdate} />
        ));
      default:
        return ledger();
    }
  };

  return (
    <>
      {!methods.isFetching && message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {content()}
    </>
  );
};
