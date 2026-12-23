"use client";

import React from "react";
import { Link as RouterLink } from "react-router-dom";
import { Loading } from "@churchapps/apphelper";
import { MultiGatewayDonationForm, RecurringDonations, PaymentMethods, SavedPaymentMethod, getPaymentProvider } from "@churchapps/apphelper/donations";
import type { PaymentGateway } from "@churchapps/apphelper/donations";
import { ApiHelper, DateHelper, UniqueIdHelper, CurrencyHelper, Locale } from "../helpers";
import type { DonationInterface, PersonInterface, ChurchInterface, PaymentMethodInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableRow, TableCell, TableHead, Alert, Link } from "@mui/material";
import { BackVerb, RecordHeading, TextAction, VerbRow, YearLedger, numericCellSx, pickDefaultYear, tableScrollSx, withCurrentYear } from "../components/ui";
import { currentStatementYear, parseStartMonth, statementYearLabel, statementYearOf } from "../donations/statementPeriod";
import { CsvVerb } from "../donations/components/GivingParts";
import { CustomCell, TableColumnsButton, useTableCustomization } from "../customizations";
import { paymentMethodLabel } from "../helpers/enumLabels";

interface Props {
  personId: string;
  appName?: string;
  church?: ChurchInterface;
  churchLogo?: string;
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

// A person's gifts come back one row per fund split, so the fund amount is the row's amount.
const giftAmount = (d: DonationInterface) => d.fund?.amount ?? d.amount ?? 0;

export const DonationPage: React.FC<Props> = (props) => {
  const [donations, setDonations] = React.useState<DonationInterface[] | null>(null);
  const [paymentMethods, setPaymentMethods] = React.useState<SavedPaymentMethod[] | null>(null);
  const [paymentGateways, setPaymentGateways] = React.useState<PaymentGateway[]>([]);
  const [customerId, setCustomerId] = React.useState<string | null | undefined>(null);
  const [person, setPerson] = React.useState<PersonInterface | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);
  const [appName, setAppName] = React.useState<string>("");
  const [currency, setCurrency] = React.useState<string>("usd");
  const [slice, setSlice] = React.useState<Slice>("");
  // undefined = not chosen yet (defaults to this year, or the newest year with gifts); null = all years.
  const [year, setYear] = React.useState<number | null | undefined>(undefined);
  // Years on this page are statement years, so each year's Statement link prints the same gifts the pill shows.
  const [startMonth, setStartMonth] = React.useState<number>(1);

  const loadPaymentMethods = async () => {
    try {
      const data: PaymentMethodsRow[] = await ApiHelper.get("/paymentmethods/personid/" + props.personId, "GivingApi");
      if (!data.length) {
        setPaymentMethods([]);
        return;
      }

      // Handle both old nested format and new flat array format
      if (data[0]?.cards?.data || data[0]?.banks?.data) {
        // Old format with nested cards/banks structure
        const cards = data[0]?.cards?.data?.map((card) => new SavedPaymentMethod(card)) || [];
        const banks = data[0]?.banks?.data?.map((bank) => new SavedPaymentMethod(bank)) || [];
        setCustomerId(data[0]?.customer?.id);
        setPaymentMethods(cards.concat(banks));
      } else {
        // New flat array format from normalized API response
        const methods = data
          .filter((pm) => getPaymentProvider(pm.provider).capabilities.savedCard)
          .map((pm) => new SavedPaymentMethod(pm));
        // Get customerId from first payment method if available
        const firstMethod = data.find((pm) => pm.customerId);
        if (firstMethod?.customerId) {
          setCustomerId(firstMethod.customerId);
        }
        setPaymentMethods(methods);
      }
    } catch (error) {
      console.error("Error loading payment methods:", error);
      setPaymentMethods([]);
    }
  };

  const loadPersonData = async () => {
    try {
      const data = await ApiHelper.get("/people/" + props.personId, "MembershipApi");
      setPerson(data);
    } catch (error) {
      console.error("Error loading person data:", error);
    }
  };

  const loadGatewayData = async (gatewayData: PaymentGateway[]) => {
    if (!gatewayData.length) {
      setPaymentMethods([]);
      return;
    }

    setPaymentGateways(gatewayData);
    await loadPaymentMethods();
  };

  const loadData = async () => {
    if (props?.appName) setAppName(props.appName);
    if (UniqueIdHelper.isMissing(props.personId)) return;

    try {
      const loadSettings = (): Promise<Record<string, string> | null> => (props.church?.id ? ApiHelper.get("/settings/public/" + props.church.id, "MembershipApi").catch((): null => null) : Promise.resolve(null));
      const [donationsData, gatewaysData, settings] = await Promise.all([ApiHelper.get("/donations?personId=" + props.personId + "&includeNonDeductible=1", "GivingApi"), ApiHelper.get("/gateways", "GivingApi"), loadSettings()]);

      setStartMonth(parseStartMonth(settings?.statementYearStartMonth));
      setDonations(donationsData);
      await loadPersonData(); //loaded before gateway data to fix issue with person data not loading when there's no gateway data
      await loadGatewayData(gatewaysData);
    } catch (error) {
      console.error("Error loading donation data:", error);
      setDonations([]);
      setPaymentMethods([]);
    }
  };

  const handleDataUpdate = (message?: string) => {
    setMessage(message || null);
    setPaymentMethods(null);
    loadData();
  };

  React.useEffect(() => {
    loadData();
  }, [props.personId]);

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => {
      setCurrency(result);
    });
  }, []);

  const isStaff = appName !== "B1App";
  const money = (n: number) => CurrencyHelper.formatCurrencyWithLocale(n || 0, currency);
  const all = donations || [];
  const yearOfGift = (d: DonationInterface) => statementYearOf(d.donationDate, startMonth);
  const dataYears = Array.from(new Set(all.map(yearOfGift).filter((y): y is number => y !== null))).sort((a, b) => b - a);
  const thisYear = currentStatementYear(startMonth);
  const years = withCurrentYear(dataYears, thisYear);
  const selectedYear = year === undefined ? pickDefaultYear(dataYears, thisYear) : year;
  const yearGifts = selectedYear === null ? all : all.filter((d) => yearOfGift(d) === selectedYear);
  // person.donations: church columns and row actions on the gift table. With none, the table is unchanged.
  const tableColumns = [
    ...(isStaff ? [{ id: "batch", label: Locale.label("donation.page.batch") }] : []),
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
  const lifetime = all.reduce((sum, d) => sum + giftAmount(d), 0);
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
          <TableCell colSpan={tc.active ? columnCount : isStaff ? 6 : 5} sx={{ color: "text.secondary" }}>{text}</TableCell>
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
    if (!donations) return <Loading />;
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
            {selectedYear !== null && yearGifts.length > 0 && person?.id && (
              <TextAction to={"/donations/print/" + person.id + "?year=" + selectedYear} component={RouterLink} data-testid="giving-statement">{Locale.label("donation.page.statement", "Statement")}</TextAction>
            )}
            {yearGifts.length > 0 && <CsvVerb data={tc.active ? tc.getExportData(yearGifts) : yearGifts} filename={(selectedYear ?? "all") + "_donations"} customHeaders={tc.active ? [...csvHeaders, ...tc.getExportHeaders()] : csvHeaders} text={Locale.label("donation.page.csv", "CSV")} />}
            {paymentGateways.length > 0 && <TextAction onClick={() => setSlice("give")} data-testid="giving-give">{Locale.label("donation.page.give", "Give")}</TextAction>}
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
      {!paymentMethods || !donations || !person ? <Loading /> : body()}
    </Box>
  );

  const content = () => {
    switch (slice) {
      case "give":
        return sliceShell(Locale.label("donation.page.give", "Give"), () => (
          <MultiGatewayDonationForm
            person={person!}
            customerId={customerId || ""}
            paymentMethods={paymentMethods || []}
            paymentGateways={paymentGateways}
            donationSuccess={handleDataUpdate}
            church={props?.church}
            churchLogo={props?.churchLogo}
          />
        ));
      case "recurring":
        return sliceShell(Locale.label("donation.page.recurring", "Recurring"), () => (
          <RecurringDonations customerId={customerId || ""} paymentMethods={paymentMethods || []} appName={appName} dataUpdate={handleDataUpdate} />
        ));
      case "methods":
        return sliceShell(Locale.label("donation.page.paymentMethods", "Payment methods"), () => (
          <PaymentMethods person={person!} customerId={customerId || ""} paymentMethods={paymentMethods || []} appName={appName} dataUpdate={handleDataUpdate} />
        ));
      default:
        return ledger();
    }
  };

  return (
    <>
      {paymentMethods && message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {content()}
    </>
  );
};
