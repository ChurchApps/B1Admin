"use client";

import React, { useContext, useRef } from "react";
import { ArrayHelper, type PersonInterface, type ReportInterface, type ReportResultInterface } from "@churchapps/helpers";
import { DisplayBox, ExportLink, Loading, PrintStyles } from "../";
import { PrintChurchHeader } from "../PrintChurchHeader";
import { CurrencyHelper } from "@churchapps/apphelper";
import { ApiHelper, Locale } from "../../helpers";
import { withBase } from "../../helpers/basePath";
import { loadPeopleByIds } from "../../helpers/loadPeopleByIds";
import { useReactToPrint } from "react-to-print";
import { TableReport } from "./TableReport";
import { ChartReport } from "./ChartReport";
import { TreeReport } from "./TreeReport";
import { GivingKpiCards, type GivingKpis } from "./GivingKpiCards";
import { Box, Button, Menu, MenuItem, Typography } from "@mui/material";
import { Download as DownloadIcon, Print as PrintIcon, Description as DescriptionIcon } from "@mui/icons-material";
import { useMountedState } from "@churchapps/apphelper";
import { ErrorState } from "../ui";
import { AppIconButton } from "../ui/AppIconButton";
import UserContext from "../../UserContext";
import { serverLabel } from "../../helpers/serverLabels";

// One person's row from /donations/summary?type=person; personId is null for anonymous gifts.
interface PersonDonationSummary {
  personId: string | null;
  totalAmount: number;
  funds: Record<string, number>[];
}

type SummaryExportRow = Record<string, string | number>;

interface Props {
  keyName: string;
  report: ReportInterface | null;
}

export const ReportOutput = (props: Props) => {
  const [reportResult, setReportResult] = React.useState<ReportResultInterface | null>(null);
  const [detailedPersonSummary, setDetailedPersonSummary] = React.useState<SummaryExportRow[] | null>(null);
  const [customHeaders, setCustomHeaders] = React.useState<{ label: string; key: string }[]>([]);
  const [anchorEl, setAnchorEl] = React.useState<null | HTMLElement>(null);
  const [downloadData, setDownloadData] = React.useState<ReportResultInterface | null>(null);
  const [kpis, setKpis] = React.useState<GivingKpis | null>(null);
  const [currency, setCurrency] = React.useState<string>("usd");

  const churchName = useContext(UserContext)?.userChurch?.church?.name || "";

  const open = Boolean(anchorEl);
  const contentRef = useRef<HTMLDivElement>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const isMounted = useMountedState();
  // Hoisted: the compiler merges optional member deps (reportResult?.table) into a
  // non-optional guard read that crashes while reportResult is still null.
  const reportTable = reportResult ? reportResult.table : null;

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => {
      if (result && isMounted()) setCurrency(result);
    });
  }, [isMounted]);

  const handlePrint = useReactToPrint({ contentRef });

  const populatePeople = async (data: PersonDonationSummary[]) => {
    const result: SummaryExportRow[] = [];
    const headers: { label: string; key: string }[] = [];
    const peopleIds = ArrayHelper.getIds(data, "personId");
    if (peopleIds.length > 0) {
      const people: PersonInterface[] = await loadPeopleByIds(peopleIds, (path) => ApiHelper.get(path, "MembershipApi"));
      const rank = new Map<string | null | undefined, number>(people.map((p, i) => [p.id, i]));
      const filteredData = data.filter((d) => d.personId !== null).sort((a, b) => (rank.get(a.personId) ?? Infinity) - (rank.get(b.personId) ?? Infinity));
      filteredData.forEach((d) => {
        const person: PersonInterface = ArrayHelper.getOne(people, "id", d.personId);
        if (!person) return;
        const funds = Object.assign({}, ...d.funds);
        const obj = {
          firstName: person?.name?.first || "",
          lastName: person?.name?.last || "",
          email: person?.contactInfo?.email || "",
          address: (person?.contactInfo?.address1 || "") + (person?.contactInfo?.address2 ? `, ${person.contactInfo.address2}` : ""),
          city: person?.contactInfo?.city || "",
          state: person?.contactInfo?.state || "",
          zip: person?.contactInfo?.zip || "",
          totalDonation: d.totalAmount,
          ...funds
        };
        result.push(obj);
      });
    }

    //for anonymous donations
    const anonDonations = ArrayHelper.getOne(data, "personId", null);
    if (anonDonations) {
      const funds = Object.assign({}, ...anonDonations.funds);
      const obj = {
        firstName: Locale.label("donations.donations.anon"),
        totalDonation: anonDonations.totalAmount,
        ...funds
      };
      result.push(obj);
    }

    // Collect all unique keys across all objects
    const allKeys = new Set<string>();
    result.forEach((obj) => {
      if (obj) Object.keys(obj).forEach((key) => allKeys.add(key));
    });

    // Create headers for all unique keys
    allKeys.forEach((key) => headers.push({ label: key, key: key }));

    setCustomHeaders(headers);
    setDetailedPersonSummary(result);
  };

  // Any output column formatted "person" carries a raw personId; resolve it to a display
  // name in place so TableReport/CSV export need no per-report special-casing.
  const resolvePeopleColumn = async (data: ReportResultInterface) => {
    const personColumn = data.outputs?.flatMap((o) => o.columns).find((c) => c.formatter === "person");
    if (!personColumn || !data.table?.length) return;
    const ids = ArrayHelper.getUniqueValues(data.table, personColumn.value).filter((id: string) => !!id);
    if (ids.length === 0) return;
    const people = await loadPeopleByIds(ids, (path) => ApiHelper.get(path, "MembershipApi"));
    data.table.forEach((row) => {
      const person: PersonInterface = ArrayHelper.getOne(people, "id", row[personColumn.value]);
      row[personColumn.value] = person?.name?.display || Locale.label("donations.donations.anon");
    });
  };

  const runReport = () => {
    if (props.report) {
      setDetailedPersonSummary(null);
      setLoadFailed(false);
      const queryParams: string[] = [];
      props.report.parameters.forEach((p) => {
        if (p.value && p.value.trim() !== "") queryParams.push(p.keyName + "=" + encodeURIComponent(p.value));
      });
      let url = "/reports/" + props.report.keyName + "/run";
      if (queryParams.length > 0) url += "?" + queryParams.join("&");

      ApiHelper.get(url, "ReportingApi").then(async (data: ReportResultInterface) => {
        await resolvePeopleColumn(data);
        if (isMounted()) {
          setReportResult(data);
        }
      }).catch(() => { if (isMounted()) setLoadFailed(true); });

      if (props.keyName === "donationSummary") {
        const donationUrl = "/donations/summary?type=person&" + queryParams.join("&");
        ApiHelper.get(donationUrl, "GivingApi").then((data: PersonDonationSummary[] | null) => {
          if (Array.isArray(data)) populatePeople(data);
        }).catch(() => {});
      }

      if (props.keyName === "groupAttendance") {
        let url = "/reports/groupAttendanceDownload/run";
        if (queryParams) url += "?" + queryParams.join("&");
        ApiHelper.get(url, "ReportingApi").then((data: ReportResultInterface) => {
          setDownloadData(data);
        }).catch(() => {});
      }

      if (props.keyName.startsWith("donationDashboard")) {
        const kpiParams = queryParams.filter((p) => !p.startsWith("churchId="));
        const kpiUrl = "/donations/kpis?" + kpiParams.join("&");
        ApiHelper.get(kpiUrl, "GivingApi").then((data: GivingKpis) => {
          if (isMounted()) setKpis(data);
        }).catch(() => {});
      }
    }
  };

  const getExportMenu = () => {
    const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
      setAnchorEl(event.currentTarget);
    };

    const handleClose = () => {
      setAnchorEl(null);
    };
    return (
      <React.Fragment key="export-menu">
        <Button size="small" variant="outlined" startIcon={<DownloadIcon />} title={Locale.label("reporting.downloadOptions")} onClick={handleClick}>
          {Locale.label("reporting.downloadOptions")}
        </Button>
        <Menu anchorEl={anchorEl} open={open} onClose={handleClose}>
          {(reportTable?.length || 0) > 0 && (
            <MenuItem sx={{ padding: "5px" }} onClick={handleClose}>
              <ExportLink
                data={(props.keyName === "groupAttendance" ? downloadData?.table : reportTable) || []}
                filename={(props.report?.displayName || "").replace(" ", "_") + ".csv"}
                customHeaders={props.keyName === "groupAttendance" && downloadData?.table?.length ? Object.keys(downloadData.table[0]).map((key) => ({ label: key, key })) : undefined}
                text={Locale.label("reporting.summary")}
                icon={props.keyName === "attendanceTrend" ? "calendar_month" : "volunteer_activism"}
              />
            </MenuItem>
          )}
          {props.keyName === "donationSummary" && (detailedPersonSummary?.length || 0) > 0 && (
            <MenuItem sx={{ padding: "5px" }} onClick={handleClose}>
              <ExportLink
                data={detailedPersonSummary || []}
                filename="Detailed_Donation_Summary.csv"
                text={Locale.label("reporting.detailed")}
                icon="person"
                customHeaders={customHeaders}
                spaceAfter={true}
              />
            </MenuItem>
          )}
          {props.keyName === "donationSummary" && (detailedPersonSummary?.length || 0) > 0 && (
            <MenuItem sx={{ padding: "5px" }} onClick={handleClose}>
              <Button
                startIcon={<DescriptionIcon />}
                onClick={() => {
                  window.open(withBase("/downloads/DonationTemplate.docx"));
                }}>
                {Locale.label("reporting.sampleTemplate")}
              </Button>
            </MenuItem>
          )}
        </Menu>
      </React.Fragment>
    );
  };

  React.useEffect(runReport, [props.report, isMounted]);

  const getEditContent = () => {
    const result: React.ReactElement[] = [];

    if (reportResult) {
      result.push(
        <AppIconButton key="print" label={Locale.label("common.print")} icon={<PrintIcon />} tone="card" onClick={handlePrint} />
      );
    }
    if ((reportTable?.length || 0) > 0 || (detailedPersonSummary?.length || 0) > 0) {
      result.push(getExportMenu());
    }
    return result;
  };

  const getOutputs = () => {
    const result: React.ReactElement[] = [];
    if (!reportResult) return result;
    reportResult.outputs.forEach((o) => {
      if (o.outputType === "table") result.push(<TableReport key={o.outputType} reportResult={reportResult} output={o} />);
      else if (o.outputType === "tree") result.push(<TreeReport key={o.outputType} reportResult={reportResult} output={o} />);
      else if (o.outputType === "barChart" || o.outputType === "lineChart") result.push(<ChartReport key={o.outputType} reportResult={reportResult} output={o} />);
    });

    return result;
  };

  const getResults = () => {
    if (!props.report) {
      return (
        <DisplayBox ref={contentRef} id="reportsBox" headerIcon="summarize" headerText={Locale.label("reporting.runReport")} editContent={getEditContent()}>
          <p>{Locale.label("reporting.useFilter")}</p>
        </DisplayBox>
      );
    } else if (loadFailed) return <ErrorState onRetry={runReport} />;
    else if (!reportResult) return <Loading />;
    else {
      return (
        <>
          <style dangerouslySetInnerHTML={{
            __html: `
            @media print {
              @page {
                size: portrait;
                margin: 20mm 15mm 20mm 15mm;
              }
              body {
                margin: 0 !important;
                padding: 0 !important;
              }
              #display-box-actions {
                display: none !important;
              }
              #reportsBox {
                padding-left: 24px !important;
                padding-right: 24px !important;
                margin: 0 auto !important;
                width: auto !important;
                box-shadow: none !important;
                border: none !important;
                background: transparent !important;
              }
              .report-chart-container {
                display: block !important;
                margin: 0 auto 30px auto !important;
                width: 800px !important;
                transform: scale(0.85) !important;
                transform-origin: left top !important;
                margin-left: calc((100% - 680px) / 2) !important;
                page-break-inside: avoid !important;
              }
              .report-chart-container svg text {
                fill: #333 !important;
              }
              .MuiTable-root {
                width: 100% !important;
                margin-top: 20px !important;
              }
              .MuiTableCell-root {
                padding: 12px 16px !important;
                font-size: 14px !important;
                border-bottom: 1px solid #ddd !important;
              }
              .MuiTableRow-root {
                page-break-inside: avoid !important;
              }
            }
          `
          }} />
          <PrintStyles />
          {kpis && <GivingKpiCards kpis={kpis} currency={currency} />}
          <DisplayBox ref={contentRef} id="reportsBox" headerIcon="summarize" headerText={serverLabel(props.report.displayName)} editContent={getEditContent()}>
            <Box className="print-only" sx={{ mb: 2, textAlign: "center" }}>
              <PrintChurchHeader churchName={churchName} style={{ margin: "0 auto 8px", maxHeight: 70 }}>
                {churchName && <Typography variant="subtitle1" sx={{ fontWeight: 600 }} data-testid="print-church-name">{churchName}</Typography>}
              </PrintChurchHeader>
            </Box>
            {getOutputs()}
          </DisplayBox>
        </>
      );
    }
  };

  return <>{getResults()}</>;
};
