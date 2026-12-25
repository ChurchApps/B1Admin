import React from "react";
import { DateHelper, CurrencyHelper, Locale } from "@churchapps/apphelper";
import { type DonationBatchInterface, type FundInterface, type FundDonationInterface } from "@churchapps/helpers";
import { Box, Table, TableBody, TableCell, TableRow, TableHead, Typography } from "@mui/material";
import { PrintLightTheme } from "../../components/PrintLightTheme";
import { PrintChurchHeader } from "../../components/PrintChurchHeader";
import type { DonationRecord } from "../types";
import { batchTotals } from "../batchTotals";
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

// Paper copy for the counting team: every gift, a subtotal per fund, and the batch total.
export const BatchPrintDocument: React.FC<Props> = ({ churchName, logoUrl, batch, donations, fundDonations, funds, currency, rates, className }) => {
  const { donationsTotal, isConverted, fundTotals } = batchTotals(donations, fundDonations, currency, rates);
  const fundsById = new Map(funds.map((fund) => [fund.id, fund]));
  const fundRows = Array.from(fundTotals, ([id, amount]) => ({ name: fundsById.get(id)?.name || Locale.label("donations.batchPrint.unknownFund"), amount }))
    .sort((a, b) => a.name.localeCompare(b.name));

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
            {fundRows.map((f) => (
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
