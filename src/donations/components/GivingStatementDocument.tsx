import { CurrencyHelper, DateHelper, Locale } from "@churchapps/apphelper";
import { type ChurchInterface, type PersonInterface } from "@churchapps/helpers";
import { type PledgeProgressRowInterface, type PledgeStatus } from "../../helpers";
import { paymentMethodLabel } from "../../helpers/enumLabels";
import { isNoAmountInKind, statementMethod } from "./inKindGift";
import { receiptShowsDisclaimer } from "./receiptRules";
import { parseStartMonth, statementRangeDates, statementYearLabel } from "../statementPeriod";

// Every locale key below is written out in full. Building them from the labelPrefix prop at
// runtime hid them from locale-sync's static scan, which then pruned the whole set out of
// en.json and left the printed statement showing raw keys (issue 1098).
interface StatementLabels {
  annualStatementTitle: string;
  campaign: string;
  contributionDetails: string;
  disclaimer: string;
  donorInformation: string;
  donorNumber: string;
  fund: string;
  fundBreakdown: string;
  given: string;
  issued: string;
  memo: string;
  noteLabel: string;
  noteText: string;
  organization: string;
  period: string;
  pledgeProgress: string;
  pledged: string;
  statementSummary: string;
  status: string;
  totalContributions: string;
  totalContributionsLabel: string;
}

const printAllStatementsLabels = (): StatementLabels => ({
  annualStatementTitle: Locale.label("donations.printAllStatementsPage.annualStatementTitle"),
  campaign: Locale.label("donations.printAllStatementsPage.campaign"),
  contributionDetails: Locale.label("donations.printAllStatementsPage.contributionDetails"),
  disclaimer: Locale.label("donations.printAllStatementsPage.disclaimer"),
  donorInformation: Locale.label("donations.printAllStatementsPage.donorInformation"),
  donorNumber: Locale.label("donations.printAllStatementsPage.donorNumber"),
  fund: Locale.label("donations.printAllStatementsPage.fund"),
  fundBreakdown: Locale.label("donations.printAllStatementsPage.fundBreakdown"),
  given: Locale.label("donations.printAllStatementsPage.given"),
  issued: Locale.label("donations.printAllStatementsPage.issued"),
  memo: Locale.label("donations.printAllStatementsPage.memo"),
  noteLabel: Locale.label("donations.printAllStatementsPage.noteLabel"),
  noteText: Locale.label("donations.printAllStatementsPage.noteText"),
  organization: Locale.label("donations.printAllStatementsPage.organization"),
  period: Locale.label("donations.printAllStatementsPage.period"),
  pledgeProgress: Locale.label("donations.printAllStatementsPage.pledgeProgress"),
  pledged: Locale.label("donations.printAllStatementsPage.pledged"),
  statementSummary: Locale.label("donations.printAllStatementsPage.statementSummary"),
  status: Locale.label("donations.printAllStatementsPage.status"),
  totalContributions: Locale.label("donations.printAllStatementsPage.totalContributions"),
  totalContributionsLabel: Locale.label("donations.printAllStatementsPage.totalContributionsLabel")
});

const printDonationLabels = (): StatementLabels => ({
  annualStatementTitle: Locale.label("donations.printDonationPage.annualStatementTitle"),
  campaign: Locale.label("donations.printDonationPage.campaign"),
  contributionDetails: Locale.label("donations.printDonationPage.contributionDetails"),
  disclaimer: Locale.label("donations.printDonationPage.disclaimer"),
  donorInformation: Locale.label("donations.printDonationPage.donorInformation"),
  donorNumber: Locale.label("donations.printDonationPage.donorNumber"),
  fund: Locale.label("donations.printDonationPage.fund"),
  fundBreakdown: Locale.label("donations.printDonationPage.fundBreakdown"),
  given: Locale.label("donations.printDonationPage.given"),
  issued: Locale.label("donations.printDonationPage.issued"),
  memo: Locale.label("donations.printDonationPage.memo"),
  noteLabel: Locale.label("donations.printDonationPage.noteLabel"),
  noteText: Locale.label("donations.printDonationPage.noteText"),
  organization: Locale.label("donations.printDonationPage.organization"),
  period: Locale.label("donations.printDonationPage.period"),
  pledgeProgress: Locale.label("donations.printDonationPage.pledgeProgress"),
  pledged: Locale.label("donations.printDonationPage.pledged"),
  statementSummary: Locale.label("donations.printDonationPage.statementSummary"),
  status: Locale.label("donations.printDonationPage.status"),
  totalContributions: Locale.label("donations.printDonationPage.totalContributions"),
  totalContributionsLabel: Locale.label("donations.printDonationPage.totalContributionsLabel")
});

const receiptLabels = (): StatementLabels => ({
  annualStatementTitle: Locale.label("donations.receiptPage.annualStatementTitle"),
  campaign: Locale.label("donations.receiptPage.campaign"),
  contributionDetails: Locale.label("donations.receiptPage.contributionDetails"),
  disclaimer: Locale.label("donations.receiptPage.disclaimer"),
  donorInformation: Locale.label("donations.receiptPage.donorInformation"),
  donorNumber: Locale.label("donations.receiptPage.donorNumber"),
  fund: Locale.label("donations.receiptPage.fund"),
  fundBreakdown: Locale.label("donations.receiptPage.fundBreakdown"),
  given: Locale.label("donations.receiptPage.given"),
  issued: Locale.label("donations.receiptPage.issued"),
  memo: Locale.label("donations.receiptPage.memo"),
  noteLabel: Locale.label("donations.receiptPage.noteLabel"),
  noteText: Locale.label("donations.receiptPage.noteText"),
  organization: Locale.label("donations.receiptPage.organization"),
  period: Locale.label("donations.receiptPage.period"),
  pledgeProgress: Locale.label("donations.receiptPage.pledgeProgress"),
  pledged: Locale.label("donations.receiptPage.pledged"),
  statementSummary: Locale.label("donations.receiptPage.statementSummary"),
  status: Locale.label("donations.receiptPage.status"),
  totalContributions: Locale.label("donations.receiptPage.totalContributions"),
  totalContributionsLabel: Locale.label("donations.receiptPage.totalContributionsLabel")
});

const statementLabels = (labelPrefix: string): StatementLabels => {
  if (labelPrefix === "donations.receiptPage") return receiptLabels();
  return labelPrefix === "donations.printDonationPage" ? printDonationLabels() : printAllStatementsLabels();
};

interface LegalLabels {
  abn: string;
  australiaTitle: string;
  canadaTitle: string;
  cra: string;
  craNumber: string;
  dateIssued: string;
  dgr: string;
  dgrThreshold: string;
  donation: string;
  eligibleAmount: string;
  newZealandTitle: string;
  nonEligible: string;
  nzNumber: string;
  placeOfIssue: string;
  receiptNumber: string;
  signature: string;
  taxId: string;
}

const legalLabels = (): LegalLabels => ({
  abn: Locale.label("donations.statementLegal.abn"),
  australiaTitle: Locale.label("donations.statementLegal.australiaTitle"),
  canadaTitle: Locale.label("donations.statementLegal.canadaTitle"),
  cra: Locale.label("donations.statementLegal.cra"),
  craNumber: Locale.label("donations.statementLegal.craNumber"),
  dateIssued: Locale.label("donations.statementLegal.dateIssued"),
  dgr: Locale.label("donations.statementLegal.dgr"),
  dgrThreshold: Locale.label("donations.statementLegal.dgrThreshold"),
  donation: Locale.label("donations.statementLegal.donation"),
  eligibleAmount: Locale.label("donations.statementLegal.eligibleAmount"),
  newZealandTitle: Locale.label("donations.statementLegal.newZealandTitle"),
  nonEligible: Locale.label("donations.statementLegal.nonEligible"),
  nzNumber: Locale.label("donations.statementLegal.nzNumber"),
  placeOfIssue: Locale.label("donations.statementLegal.placeOfIssue"),
  receiptNumber: Locale.label("donations.statementLegal.receiptNumber"),
  signature: Locale.label("donations.statementLegal.signature"),
  taxId: Locale.label("donations.statementLegal.taxId")
});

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

export interface FundTotal {
  fund: string | undefined;
  total: number;
}

export interface ContributionRow {
  date: string;
  method: string | undefined;
  // The item given. Printed only for an In-Kind gift with no amount.
  methodDetails?: string;
  fund: string | undefined;
  // The donor-facing memo. The gift's internal notes are never passed in.
  memo?: string;
  amount: number;
  taxDeductible?: boolean;
}

export interface StatementSettings {
  format: string;
  registrationNumber: string;
  orgAddress: string;
  signatory: string;
  cityOfIssue: string;
  note: string;
  // Replaces the fixed "no goods or services" sentence when filled in.
  disclaimer: string;
  yearStartMonth: number;
}

export const parseStatementSettings = (raw: Record<string, string> | undefined): StatementSettings => ({
  format: raw?.statementFormat || "",
  registrationNumber: raw?.statementRegistrationNumber || "",
  orgAddress: raw?.statementOrgAddress || "",
  signatory: raw?.statementSignatory || "",
  cityOfIssue: raw?.statementCityOfIssue || "",
  note: raw?.givingNote || "",
  disclaimer: (raw?.statementDisclaimer || "").trim(),
  yearStartMonth: parseStartMonth(raw?.statementYearStartMonth)
});

interface Props {
  labelPrefix: string;
  person?: PersonInterface;
  church?: ChurchInterface;
  year: number;
  currency: string;
  totalContributions: number;
  fundTotals: FundTotal[];
  contributions: ContributionRow[];
  pledgeRows: PledgeProgressRowInterface[];
  showPageBreak: boolean;
  showStyles?: boolean;
  statementSettings?: StatementSettings;
  logoUrl?: string;
  variant?: "statement" | "receipt";
  receiptNumber?: string;
  receiptDate?: string;
}

const styleBlock = `
          @media print {
            @page {
              margin: 0;
              size: auto;
            }
            body {
              margin: 0;
            }
            .page-break {
              page-break-after: always;
              break-after: page;
            }
          }

          .print-container {
            margin: 0;
            padding: 40px 60px;
            height: 100%;
            width: 100%;
            background-color: white;
            font-family: Roboto, Helvetica, Arial, sans-serif;
            color: #333;
            box-sizing: border-box;
          }

          .page-break {
            page-break-after: always;
            break-after: page;
          }

          .header-bar {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            height: 8px;
            background: linear-gradient(90deg, #1976D2 0%, #1565C0 100%);
          }

          .title-section {
            margin-bottom: 32px;
            text-align: center;
          }

          .page-title {
            font-size: 32px;
            font-weight: 500;
            margin: 0 0 8px 0;
            color: #1976D2;
            letter-spacing: -0.5px;
          }

          .subtitle {
            font-size: 14px;
            color: #666;
            margin: 4px 0;
          }

          .meta-text {
            font-size: 13px;
            color: #999;
            margin: 4px 0;
          }

          .gradient-divider {
            height: 1px;
            background: linear-gradient(90deg, transparent 0%, #1976D2 20%, #1976D2 80%, transparent 100%);
            margin: 24px 0 32px 0;
          }

          .info-section {
            display: flex;
            gap: 40px;
            margin-bottom: 40px;
          }

          .info-column {
            flex: 1;
            min-width: 0;
          }

          .section-label {
            font-size: 14px;
            font-weight: 600;
            color: #1976D2;
            margin: 0 0 12px 0;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }

          .info-card {
            padding: 16px;
            background-color: #F8F9FA;
            border-radius: 4px;
            border-left: 3px solid #1976D2;
          }

          .info-name {
            font-size: 16px;
            font-weight: 600;
            margin: 0 0 8px 0;
            color: #333;
          }

          .info-detail {
            font-size: 13px;
            margin: 4px 0;
            color: #666;
          }

          .section-container {
            margin-bottom: 40px;
          }

          .section-title {
            font-size: 20px;
            font-weight: 500;
            color: #1976D2;
            margin: 0 0 20px 0;
            padding-bottom: 8px;
            border-bottom: 2px solid #E3F2FD;
          }

          .summary-grid {
            display: flex;
            gap: 32px;
          }

          .summary-column {
            flex: 1;
          }

          .total-box {
            padding: 24px;
            text-align: center;
            border: 2px solid #1976D2;
            border-radius: 8px;
            background-color: #F8F9FA;
            box-shadow: 0 2px 4px rgba(0,0,0,0.05);
          }

          .total-amount {
            font-size: 36px;
            font-weight: 600;
            color: #1976D2;
            letter-spacing: -1px;
          }

          .data-table {
            width: 100%;
            border-collapse: collapse;
            background-color: white;
            border-radius: 4px;
            overflow: hidden;
            box-shadow: 0 1px 3px rgba(0,0,0,0.1);
          }

          .table-header {
            background-color: #1976D2;
          }

          .table-header th {
            padding: 12px;
            text-align: left;
            font-size: 12px;
            font-weight: 600;
            color: white;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }

          .table-header th.align-right {
            text-align: right;
          }

          .table-row-even {
            background-color: white;
          }

          .table-row-odd {
            background-color: #F8F9FA;
          }

          .table-cell {
            padding: 12px;
            font-size: 13px;
            color: #333;
            border-bottom: 1px solid #E0E0E0;
          }

          .table-cell.align-right {
            text-align: right;
            font-weight: 500;
          }

          .table-footer-row {
            background-color: #E3F2FD;
          }

          .table-footer-cell {
            padding: 12px;
            font-size: 14px;
            font-weight: 600;
            color: #1976D2;
          }

          .footer-note {
            margin-top: 40px;
            padding: 16px;
            background-color: #F8F9FA;
            border-radius: 4px;
            font-size: 12px;
            color: #666;
            line-height: 1.6;
          }

          .footer-note p {
            margin: 0;
          }

          .legal-block {
            margin-bottom: 40px;
            padding: 20px 24px;
            border: 2px solid #1976D2;
            border-radius: 4px;
            background-color: #FFFFFF;
          }

          .legal-title {
            font-size: 18px;
            font-weight: 600;
            color: #1976D2;
            margin: 0 0 12px 0;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }

          .legal-line {
            font-size: 13px;
            color: #333;
            margin: 4px 0;
          }

          .legal-eligible {
            font-size: 15px;
            font-weight: 600;
            color: #333;
            margin: 12px 0 4px 0;
          }

          .legal-signature {
            margin-top: 20px;
            padding-top: 8px;
            border-top: 1px solid #333;
            width: 260px;
            font-size: 12px;
            color: #666;
          }

          /* Print: tighter type and spacing so statements don't spill onto extra sheets. */
          @media print {
            @page {
              margin: 0.5in;
            }
            .print-container { padding: 0; height: auto; line-height: 1.35; }
            .header-bar { display: none; }
            .title-section { margin-bottom: 12px; }
            .page-title { font-size: 22px; margin-bottom: 4px; }
            .subtitle, .meta-text { font-size: 11px; margin: 2px 0; }
            .gradient-divider { margin: 12px 0 16px 0; }
            .info-section { gap: 24px; margin-bottom: 20px; }
            .info-card { padding: 10px 12px; }
            .info-name { font-size: 14px; margin-bottom: 4px; }
            .info-detail { font-size: 11px; margin: 2px 0; }
            .section-label { font-size: 11px; margin-bottom: 6px; }
            .section-container { margin-bottom: 16px; }
            .section-title { font-size: 15px; margin-bottom: 10px; padding-bottom: 4px; }
            .total-box { padding: 12px; }
            .total-amount { font-size: 24px; }
            .data-table { box-shadow: none; }
            .table-header th, .table-cell, .table-footer-cell { padding: 4px 8px; font-size: 11px; }
            .data-table thead { display: table-header-group; }
            .data-table tr, .info-section, .summary-grid, .footer-note, .legal-block { page-break-inside: avoid; break-inside: avoid; }
            .footer-note { margin-top: 16px; padding: 8px 12px; font-size: 10px; line-height: 1.4; }
            .legal-block { margin-bottom: 20px; padding: 12px 16px; }
          }
        `;

export const GivingStatementDocument = (props: Props) => {
  const { labelPrefix, person, church, year, currency, totalContributions, fundTotals, contributions, pledgeRows, showPageBreak, showStyles = true, statementSettings, logoUrl, variant = "statement", receiptDate = "" } = props;
  const isReceipt = variant === "receipt";
  const labels = statementLabels(labelPrefix);
  const legal = legalLabels();
  const churchName = church?.name || "";
  const formattedTotal = CurrencyHelper.formatCurrencyWithLocale(totalContributions, currency);

  const format = statementSettings?.format || "";
  const eligibleTotal = contributions.filter((c) => c.taxDeductible !== false).reduce((sum, c) => sum + (c.amount || 0), 0);
  const nonEligibleTotal = totalContributions - eligibleTotal;
  const receiptNumber = props.receiptNumber || year + "-" + (person?.id || "");
  // A statement always carries the disclaimer; a receipt drops it when any fund on the gift is not tax-deductible.
  const showDisclaimer = !isReceipt || receiptShowsDisclaimer(contributions);
  // The Memo column only appears when a gift on this statement has one, so other statements keep their layout.
  const showMemo = contributions.some((c) => !!c.memo);
  const donorName = person?.name?.display || (isReceipt ? Locale.label("donations.donations.anon") : undefined);
  const orgAddress = statementSettings?.orgAddress || [church?.address1, church?.address2, church?.city, church?.country, church?.zip].filter(Boolean).join(", ");
  const donorAddress = [person?.contactInfo?.address1, person?.contactInfo?.address2, person?.contactInfo?.city, person?.contactInfo?.state, person?.contactInfo?.zip].filter(Boolean).join(", ");
  const issuedDate = DateHelper.prettyDate(new Date()).toString();
  const startMonth = statementSettings?.yearStartMonth || 1;
  const yearLabel = isReceipt ? year.toString() : statementYearLabel(year, startMonth);
  const periodText = () => {
    if (isReceipt || startMonth === 1) return labels.period.replace("{year}", year.toString()).replace("{date}", receiptDate);
    const { start, end } = statementRangeDates(year, startMonth);
    return Locale.label("donations.statementPeriod.range").replace("{start}", DateHelper.prettyDate(start).toString()).replace("{end}", DateHelper.prettyDate(end).toString());
  };
  const disclaimerText = (statementSettings?.disclaimer || labels.disclaimer).split("{churchName}").join(churchName);

  // The standard layout has no legal block, so a filled-in Tax ID and organization address print in the
  // Organization card instead. Country formats already show both in their legal block.
  const standardTaxId = !format ? statementSettings?.registrationNumber?.trim() || "" : "";
  const standardOrgAddress = !format ? statementSettings?.orgAddress?.trim() || "" : "";

  const legalTitle = format === "australia" ? legal.australiaTitle : format === "canada" ? legal.canadaTitle : legal.newZealandTitle;
  const registrationLabel = format === "australia" ? legal.abn : format === "canada" ? legal.craNumber : legal.nzNumber;

  const legalBlock = !format ? null : (
    <div className="legal-block" data-testid="statement-legal-block">
      <h2 className="legal-title">{legalTitle}</h2>
      <p className="legal-line">{legal.receiptNumber}: {receiptNumber}</p>
      <p className="legal-line">{registrationLabel}: {statementSettings?.registrationNumber}</p>
      <p className="legal-line">{legal.dateIssued}: {issuedDate}</p>
      {format === "canada" && <p className="legal-line">{legal.placeOfIssue}: {statementSettings?.cityOfIssue}</p>}
      <p className="legal-line">{churchName}{orgAddress ? ", " + orgAddress : ""}</p>
      <p className="legal-line">{donorName}{donorAddress ? ", " + donorAddress : ""}</p>
      {format === "australia" && (
        <>
          <p className="legal-line">{legal.dgr.replace("{churchName}", churchName)}</p>
          <p className="legal-line">{legal.dgrThreshold}</p>
        </>
      )}
      {format === "newZealand" && <p className="legal-line">{legal.donation}</p>}
      <p className="legal-eligible">{legal.eligibleAmount}: {CurrencyHelper.formatCurrencyWithLocale(eligibleTotal, currency)}</p>
      {nonEligibleTotal > 0 && (
        <p className="legal-line">{legal.nonEligible}: {CurrencyHelper.formatCurrencyWithLocale(nonEligibleTotal, currency)}</p>
      )}
      {format !== "australia" && (
        <div className="legal-signature">{statementSettings?.signatory} — {legal.signature}</div>
      )}
      {format === "canada" && <p className="legal-line" style={{ marginTop: "12px" }}>{legal.cra}</p>}
    </div>
  );

  return (
    <div className={showPageBreak ? "page-break" : ""}>
      {showStyles && <style>{styleBlock}</style>}
      <div className="print-container">
        <div className="header-bar"></div>

        <div className="title-section">
          {logoUrl && <img src={logoUrl} alt={churchName} data-testid="print-church-logo" style={{ display: "block", maxHeight: 60, maxWidth: 240, objectFit: "contain", margin: "0 auto 16px" }} />}
          <h1 className="page-title">{labels.annualStatementTitle.replace("{year}", yearLabel)}</h1>
          <p className="subtitle" data-testid="statement-period">{periodText()}</p>
          <p className="meta-text">{labels.issued} {`${DateHelper.prettyDate(new Date())} ${DateHelper.prettyTime(new Date())}`}</p>
        </div>

        <div className="gradient-divider"></div>

        <div className="info-section">
          <div className="info-column">
            <h2 className="section-label">{labels.donorInformation}</h2>
            <div className="info-card">
              <p className="info-name">{donorName}</p>
              {person?.contactInfo?.address1 && <p className="info-detail">{person.contactInfo.address1}</p>}
              {person?.contactInfo?.address2 && <p className="info-detail">{person.contactInfo.address2}</p>}
              {person?.contactInfo?.mobilePhone && <p className="info-detail">{person.contactInfo.mobilePhone}</p>}
              {person?.contactInfo?.email && <p className="info-detail">{person.contactInfo.email}</p>}
              {person?.donorNumber && <p className="info-detail">{labels.donorNumber} {person.donorNumber}</p>}
            </div>
          </div>

          <div className="info-column">
            <h2 className="section-label">{labels.organization}</h2>
            <div className="info-card">
              <p className="info-name">{church?.name}</p>
              {standardOrgAddress ? (
                <p className="info-detail" data-testid="statement-org-address" style={{ whiteSpace: "pre-line" }}>{standardOrgAddress}</p>
              ) : (
                <>
                  {church?.address1 && <p className="info-detail">{church.address1}</p>}
                  {church?.address2 && <p className="info-detail">{church.address2}</p>}
                  {(church?.city || church?.country || church?.zip) && (
                    <p className="info-detail">
                      {[church?.city, church?.country, church?.zip]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  )}
                </>
              )}
              {standardTaxId && <p className="info-detail" data-testid="statement-tax-id">{legal.taxId}: {standardTaxId}</p>}
            </div>
          </div>
        </div>

        {legalBlock}

        <div className="section-container">
          <h2 className="section-title">{labels.statementSummary}</h2>
          <div className="summary-grid">
            <div className="summary-column">
              <p className="section-label">{labels.totalContributions}</p>
              <div className="total-box">
                <div className="total-amount">{formattedTotal}</div>
              </div>
            </div>

            <div className="summary-column">
              <p className="section-label">{labels.fundBreakdown}</p>
              <table className="data-table">
                <thead className="table-header">
                  <tr>
                    <th>{labels.fund}</th>
                    <th className="align-right">{Locale.label("donations.donations.amt")}</th>
                  </tr>
                </thead>
                <tbody>
                  {fundTotals.filter((ft) => ft.total).map((ft, idx) => (
                    <tr key={idx} className={idx % 2 === 0 ? "table-row-even" : "table-row-odd"}>
                      <td className="table-cell">{ft.fund}</td>
                      <td className="table-cell align-right">{CurrencyHelper.formatCurrencyWithLocale(ft.total, currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="section-container">
          <h2 className="section-title">{labels.contributionDetails}</h2>
          <table className="data-table">
            <thead className="table-header">
              <tr>
                <th>{Locale.label("donations.donations.date")}</th>
                <th>{Locale.label("donations.donations.method")}</th>
                <th>{labels.fund}</th>
                {showMemo && <th>{labels.memo}</th>}
                <th className="align-right">{Locale.label("donations.donations.amt")}</th>
              </tr>
            </thead>
            <tbody>
              {contributions.map((detail, idx) => (
                <tr key={idx} className={idx % 2 === 0 ? "table-row-even" : "table-row-odd"}>
                  <td className="table-cell">
                    {DateHelper.prettyDate(new Date(detail.date.split("T")[0] + "T00:00:00")).toString()}
                  </td>
                  <td className="table-cell">{statementMethod(detail.method, detail.methodDetails, detail.amount, paymentMethodLabel(detail.method))}</td>
                  <td className="table-cell">{detail.fund}</td>
                  {showMemo && <td className="table-cell" data-testid="statement-memo">{detail.memo}</td>}
                  <td className="table-cell align-right">{isNoAmountInKind(detail.method, detail.amount) ? "" : CurrencyHelper.formatCurrencyWithLocale(detail.amount, currency)}</td>
                </tr>
              ))}
              <tr className="table-footer-row">
                <td colSpan={showMemo ? 3 : 2} className="table-footer-cell"></td>
                <td className="table-footer-cell" style={{ textAlign: "right" }}>{labels.totalContributionsLabel}</td>
                <td className="table-footer-cell" style={{ textAlign: "right" }}>{formattedTotal}</td>
              </tr>
            </tbody>
          </table>
        </div>

        {pledgeRows.length > 0 && (
          <div className="section-container">
            <h2 className="section-title">{labels.pledgeProgress}</h2>
            <table className="data-table">
              <thead className="table-header">
                <tr>
                  <th>{labels.campaign}</th>
                  <th className="align-right">{labels.pledged}</th>
                  <th className="align-right">{labels.given}</th>
                  <th>{labels.status}</th>
                </tr>
              </thead>
              <tbody>
                {pledgeRows.map((row, idx) => (
                  <tr key={idx} className={idx % 2 === 0 ? "table-row-even" : "table-row-odd"}>
                    <td className="table-cell">{row.campaignName}</td>
                    <td className="table-cell align-right">{row.pledgedAmount ? CurrencyHelper.formatCurrencyWithLocale(row.pledgedAmount, currency) : "-"}</td>
                    <td className="table-cell align-right">{CurrencyHelper.formatCurrencyWithLocale(row.givenAmount || 0, currency)}</td>
                    <td className="table-cell">{pledgeStatusLabel(row.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="footer-note">
          <p>
            <strong>{labels.noteLabel}</strong> {labels.noteText
              .replace("{churchName}", churchName)
              .replace("{year}", yearLabel)
              .replace("{date}", receiptDate)}
          </p>
          {showDisclaimer && (
            <p data-testid="statement-disclaimer" style={{ fontSize: "10px", marginTop: "4px", whiteSpace: "pre-line" }}>
              {disclaimerText}
            </p>
          )}
          {statementSettings?.note && <p data-testid="statement-giving-note" style={{ whiteSpace: "pre-line", marginTop: "8px" }}>{statementSettings.note}</p>}
        </div>
      </div>
    </div>
  );
};
