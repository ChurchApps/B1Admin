import React from "react";
import { ArrayHelper, DateHelper, CurrencyHelper, Locale } from "@churchapps/apphelper";
import { type DonationBatchInterface, type FundInterface, type FundDonationInterface, type PersonInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableCell, TableRow, TableHead, Typography } from "@mui/material";
import { PrintLightTheme } from "../../components/PrintLightTheme";
import { PrintChurchHeader } from "../../components/PrintChurchHeader";
import { isReceived, type DonationRecord } from "../types";
import { paymentMethodLabel } from "../../helpers/enumLabels";

interface Props {
  churchName?: string;
  // Pass when the page already has the logo; otherwise PrintChurchHeader looks it up.
  logoUrl?: string;
  batch: DonationBatchInterface;
  donations: DonationRecord[]; // person already populated
  fundDonations: FundDonationInterface[];
  funds: FundInterface[];
  currency: string;
  rates: Record<string, number>;
  className?: string;
}

// Per-fund totals for the batch, converted to the church currency. Callers pass only received donation ids.
export const getFundTotals = (donationIds: string[], fundDonations: FundDonationInterface[], currency: string, rates: Record<string, number>) => {
  const fundTotals = new Map<string, number>();
  fundDonations
    .filter((fd) => donationIds.includes(fd.donationId || ""))
    .forEach((fd) => fundTotals.set(fd.fundId || "", (fundTotals.get(fd.fundId || "") || 0) + CurrencyHelper.convertAmount(fd.amount || 0, fd.currency || currency, currency, rates)));
  return fundTotals;
};

// A plain string rather than a nested person, so the batch CSV export gains one column instead of the person's name and photo fields.
export const setEnteredByName = (d: DonationRecord, people: PersonInterface[]) => {
  const name = ArrayHelper.getOne(people, "id", d.enteredBy)?.name?.display;
  if (name) d.enteredByName = name;
};

// Paper copy for the counting team: every gift, a subtotal per fund, and the batch total.
export const BatchPrintDocument: React.FC<Props> = ({ churchName, logoUrl, batch, donations, fundDonations, funds, currency, rates, className }) => {
  const donationIds = donations.filter(isReceived).map((d) => d.id || "");
  const fundTotals = Array.from(getFundTotals(donationIds, fundDonations, currency, rates).entries())
    .map(([fundId, amount]) => ({ name: ArrayHelper.getOne(funds, "id", fundId)?.name || Locale.label("donations.batchPrint.unknownFund"), amount }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const donationsTotal = donations.reduce((sum, d) => {
    if (!isReceived(d)) return sum;
    return sum + CurrencyHelper.convertAmount(d.amount || 0, d.currency || currency, currency, rates);
  }, 0);
  const isConverted = donations.some((d) => d.currency && d.currency.toLowerCase() !== currency.toLowerCase() && !!rates[d.currency.toUpperCase()]);

  return (
    <PrintLightTheme>
      <Box className={className} data-testid="batch-print-document" sx={{ "@media screen": { overflowX: "auto" } }}>
        {churchName && (
          <Box sx={{ textAlign: "center", borderBottom: 2, pb: 1, mb: 2 }}>
            <PrintChurchHeader churchName={churchName} logoUrl={logoUrl} style={{ margin: "0 auto 8px" }}>
              <Typography variant="h6" data-testid="batch-print-church">{churchName}</Typography>
            </PrintChurchHeader>
          </Box>
        )}
        <Typography variant="h5">{batch?.name}</Typography>
        {batch?.batchDate && <Typography variant="subtitle1" gutterBottom>{DateHelper.prettyDate(new Date(batch.batchDate.split("T")[0] + "T00:00:00"))}</Typography>}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>{Locale.label("common.name")}</TableCell>
              <TableCell>{Locale.label("donations.donations.method")}</TableCell>
              <TableCell>{Locale.label("donations.donations.notes")}</TableCell>
              <TableCell>{Locale.label("donations.donations.date")}</TableCell>
              <TableCell align="right">{Locale.label("donations.donations.amt")}</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {donations.map((d, i) => {
              const isRefunded = d.status === "refunded";
              const isFailed = d.status === "failed";
              return (
                <TableRow key={i}>
                  <TableCell>
                    {d.person?.name.display || Locale.label("donations.donations.anon")}
                    {d.enteredByName && <Typography variant="caption" sx={{ display: "block" }}>{Locale.label("donations.donations.enteredBy").replace("{name}", d.enteredByName)}</Typography>}
                  </TableCell>
                  <TableCell>{[paymentMethodLabel(d.method), d.methodDetails].filter(Boolean).join(" - ")}</TableCell>
                  <TableCell>{d.notes || ""}</TableCell>
                  <TableCell>
                    {d.donationDate ? DateHelper.prettyDate(new Date(d.donationDate.split("T")[0] + "T00:00:00")) : ""}
                    {d.entryTime && <Typography variant="caption" sx={{ display: "block" }} data-testid="donation-entered-at">{Locale.label("donations.donations.enteredAt").replace("{time}", DateHelper.prettyDateTime(new Date(d.entryTime)))}</Typography>}
                  </TableCell>
                  <TableCell align="right" sx={{ textDecoration: isRefunded || isFailed ? "line-through" : undefined }}>
                    {CurrencyHelper.formatCurrencyWithLocale(d.amount || 0, d.currency || currency)}
                    {isRefunded && " (" + Locale.label("donations.donations.refunded") + ")"}
                    {isFailed && " (" + Locale.label("donations.donations.failedGift") + ")"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
        <Typography variant="h6" sx={{ mt: 3 }}>{Locale.label("donations.donations.fundSubtotals")}</Typography>
        <Table size="small">
          <TableBody>
            {fundTotals.map((f) => (
              <TableRow key={f.name}>
                <TableCell>{f.name}</TableCell>
                <TableCell align="right">{CurrencyHelper.formatCurrencyWithLocale(f.amount, currency)}</TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell sx={{ fontWeight: "bold" }}>{Locale.label("donations.donations.batchTotal")}</TableCell>
              <TableCell align="right" sx={{ fontWeight: "bold" }}>{CurrencyHelper.formatCurrencyWithLocale(donationsTotal, currency)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        {isConverted && <Typography variant="caption">{Locale.label("donations.donations.convertedNote")}</Typography>}
      </Box>
    </PrintLightTheme>
  );
};
