import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import {
  Box, Typography, Button, FormControl,
  InputLabel, Select, MenuItem, Alert, CircularProgress, Stack, Divider, Grid
} from "@mui/material";
import {
  DownloadOutlined as DownloadIcon,
  PrintOutlined as PrintIcon,
  SettingsOutlined as SettingsIcon
} from "@mui/icons-material";
import { Locale, CurrencyHelper, UserHelper, Permissions, UniqueIdHelper } from "@churchapps/apphelper";
import { type DonationInterface, type FundDonationInterface, type FundInterface } from "@churchapps/helpers";
import JSZip from "jszip";
import { useStatementPeople } from "./useStatementPeople";
import { indexStatementDonations, statementDonations } from "./statementDonations";
import { currentStatementYear, parseStartMonth, statementPeriodLabel, statementRange, statementYearLabel, statementYearOf } from "./statementPeriod";
import UserContext from "../UserContext";
import { withBase } from "../helpers/basePath";
import { EmptyState, PageHeader, PageContainer, Surface, HeaderTextButton } from "../components/ui";
import { PermissionDenied } from "../components/PermissionDenied";

export const BatchGivingStatementsPage = () => {
  const navigate = useNavigate();
  const churchId = React.useContext(UserContext)?.userChurch?.church?.id;
  const churchSettings = useQuery<Record<string, string>>({
    queryKey: ["/settings/public/" + churchId, "MembershipApi"],
    placeholderData: {},
    enabled: !UniqueIdHelper.isMissing(churchId)
  });
  const startMonth = parseStartMonth(churchSettings.data?.statementYearStartMonth);
  const settingsReady = !churchSettings.isPlaceholderData && !churchSettings.isError;
  const currentYear = currentStatementYear(startMonth);
  // undefined until chosen, so the default follows the church's statement year once the settings load.
  const [chosenYear, setChosenYear] = useState<number | undefined>(undefined);
  const selectedYear = chosenYear ?? currentYear;
  const selectedYearLabel = statementYearLabel(selectedYear, startMonth);
  const [currency, setCurrency] = useState<string>("usd");

  // One year only: a church's full giving history can be too large for one response.
  const { startDate, endDate } = statementRange(selectedYear, startMonth);
  const yearRange = `startDate=${startDate}&endDate=${endDate}`;
  const allDonations = useQuery<DonationInterface[]>({
    queryKey: ["/donations?" + yearRange, "GivingApi"],
    placeholderData: [],
    enabled: settingsReady
  });

  const allFundDonations = useQuery<FundDonationInterface[]>({
    queryKey: ["/fundDonations?" + yearRange, "GivingApi"],
    placeholderData: [],
    enabled: settingsReady
  });

  const funds = useQuery<FundInterface[]>({
    queryKey: ["/funds", "GivingApi"],
    placeholderData: []
  });

  const giftsReady = !allDonations.isPlaceholderData && !allFundDonations.isPlaceholderData && !funds.isPlaceholderData;
  const yearDonations = useMemo(() => {
    if (!giftsReady) return [];
    const inYear = allDonations.data?.filter((don) => statementYearOf(don.donationDate, startMonth) === selectedYear) || [];
    return statementDonations(inYear, allFundDonations.data || [], funds.data || []);
  }, [allDonations.data, allFundDonations.data, funds.data, giftsReady, selectedYear, startMonth]);

  const { byPerson, byDonation, totalAmount } = useMemo(
    () => indexStatementDonations(yearDonations, allFundDonations.data || []),
    [yearDonations, allFundDonations.data]
  );
  const personIds = useMemo(() => Array.from(byPerson.keys()).sort(), [byPerson]);
  const people = useStatementPeople(churchId, personIds);

  const handlePrintAll = () => {
    const url = withBase(`/donations/print-all?year=${selectedYear}`);
    window.location.href = url;
  };

  const handleDownloadZip = async () => {
    const zip = new JSZip();

    const peopleById = new Map(people.data?.map((p) => [p.id, p]));
    const fundsById = new Map(funds.data?.map((f) => [f.id, f]));
    byPerson.forEach((personDonations, personId) => {
      const person = peopleById.get(personId);
      const csvRows: string[] = [];
      csvRows.push("amount,donationDate,fundName,method,methodDetails,memo"); // Header

      personDonations.forEach((donation) => {
        byDonation.get(donation.id || "")?.forEach((fd) => {
          const fund = fundsById.get(fd.fundId || "");
          const amount = fd.amount || 0;
          const donationDate = donation.donationDate || "";
          const fundName = fund?.name || "";
          const method = donation.method || "";
          const methodDetails = donation.methodDetails || "";
          const memo = donation.memo || "";

          const escapeCsv = (value: unknown) => {
            const str = String(value);
            if (str.includes(",") || str.includes('"') || str.includes("\n") || str.includes("\r")) {
              return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
          };

          csvRows.push(
            `${escapeCsv(amount)},${escapeCsv(donationDate)},${escapeCsv(fundName)},${escapeCsv(method)},${escapeCsv(methodDetails)},${escapeCsv(memo)}`
          );
        });
      });

      const csvContent = csvRows.join("\n");
      const lastName = person?.name?.last || "Unknown";
      const firstName = person?.name?.first || "Unknown";
      const filename = `${lastName}_${firstName}_${personId}_${selectedYear}_donations.csv`.replace(/[^a-zA-Z0-9_.-]/g, "_");

      zip.file(filename, csvContent);
    });

    const blob = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `giving_statements_${selectedYear}.zip`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const totalDonors = personIds.length;
  const totalDonations = yearDonations.length;

  const failed = churchSettings.isError || allDonations.isError || allFundDonations.isError || funds.isError || people.isError;
  const isLoading = !giftsReady || (personIds.length > 0 && people.isPlaceholderData);

  const yearOptions = Array.from({ length: 6 }, (_, i) => currentYear - i);

  React.useEffect(() => {
    CurrencyHelper.loadCurrency().then((result) => {
      setCurrency(result);
    });
  }, []);

  if (!UserHelper.checkAccess(Permissions.givingApi.donations.viewSummary)) return <PermissionDenied permissions={[Permissions.givingApi.donations.viewSummary]} />;

  return (
    <>
      <PageHeader
        title={Locale.label("donations.batchStatements.title")}
        subtitle={Locale.label("donations.batchStatements.subtitle")}
      >
        <HeaderTextButton
          startIcon={<SettingsIcon />}
          onClick={() => navigate("/settings#giving")}
          data-testid="statement-format-settings-link">
          {Locale.label("donations.batchStatements.statementFormat")}
        </HeaderTextButton>
      </PageHeader>

      <PageContainer>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, lg: 4 }}>
            <Stack spacing={3}>
              <Surface>
                <Typography variant="h3" component="h2" gutterBottom>
                  {Locale.label("donations.batchStatements.selectYear")}
                </Typography>
                <FormControl fullWidth sx={{ mt: 1 }}>
                  <InputLabel>{Locale.label("donations.batchStatements.year")}</InputLabel>
                  <Select inputProps={{ "aria-label": Locale.label("donations.batchStatements.year") }}
                    value={selectedYear}
                    label={Locale.label("donations.batchStatements.year")}
                    onChange={(e) => setChosenYear(Number(e.target.value))}
                  >
                    {yearOptions.map((year) => (
                      <MenuItem key={year} value={year}>
                        {statementPeriodLabel(year, startMonth)}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
              </Surface>

              {!failed && !isLoading && (
                <Surface>
                  <Typography variant="h3" component="h2">
                    {Locale.label("donations.batchStatements.summary")} ({selectedYearLabel})
                  </Typography>
                  <Divider sx={{ my: 2 }} />
                  <Stack spacing={2}>
                    <Box display="flex" justifyContent="space-between">
                      <Typography variant="body1" color="text.secondary">
                        {Locale.label("donations.batchStatements.totalDonors")}
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {totalDonors}
                      </Typography>
                    </Box>
                    <Box display="flex" justifyContent="space-between">
                      <Typography variant="body1" color="text.secondary">
                        {Locale.label("donations.batchStatements.totalDonations")}
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {totalDonations}
                      </Typography>
                    </Box>
                    <Box display="flex" justifyContent="space-between">
                      <Typography variant="body1" color="text.secondary">
                        {Locale.label("donations.batchStatements.totalAmount")}
                      </Typography>
                      <Typography variant="body1" sx={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
                        {CurrencyHelper.formatCurrencyWithLocale(totalAmount, currency)}
                      </Typography>
                    </Box>
                  </Stack>
                </Surface>
              )}
            </Stack>
          </Grid>

          <Grid size={{ xs: 12, lg: 8 }}>
            <Surface sx={{ height: "100%" }}>
              <Typography variant="h3" component="h2">
                {Locale.label("donations.batchStatements.downloadOptions")}
              </Typography>
              <Divider sx={{ my: 2 }} />
              {failed ? (
                <Alert severity="error">{Locale.label("dashboard.loadError", "Couldn’t load this. Refresh to try again.")}</Alert>
              ) : isLoading ? (
                <Box display="flex" justifyContent="center" alignItems="center" minHeight="200px">
                  <CircularProgress />
                </Box>
              ) : totalDonors > 0 ? (
                <Grid container spacing={3}>
                  <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="body1" sx={{ fontWeight: 600 }} gutterBottom>
                      {Locale.label("donations.batchStatements.csvDownload")}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      {Locale.label("donations.batchStatements.csvDescription")}
                    </Typography>
                    <Button variant="contained" startIcon={<DownloadIcon />} onClick={handleDownloadZip}>
                      {Locale.label("donations.batchStatements.downloadZip").replace("{count}", totalDonors.toString())}
                    </Button>
                    <Alert severity="info" sx={{ mt: 2 }}>
                      {Locale.label("donations.batchStatements.zipInfo").replace("{count}", totalDonors.toString())}
                    </Alert>
                  </Grid>

                  <Grid size={{ xs: 12, md: 6 }}>
                    <Typography variant="body1" sx={{ fontWeight: 600 }} gutterBottom>
                      {Locale.label("donations.batchStatements.printStatements")}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                      {Locale.label("donations.batchStatements.printDescription")}
                    </Typography>
                    <Button variant="outlined" startIcon={<PrintIcon />} onClick={handlePrintAll}>
                      {Locale.label("donations.batchStatements.printAllStatements").replace("{count}", totalDonors.toString())}
                    </Button>
                    <Alert severity="info" sx={{ mt: 2 }}>
                      {Locale.label("donations.batchStatements.printAllInfo").replace("{count}", totalDonors.toString())}
                    </Alert>
                  </Grid>
                </Grid>
              ) : (
                <EmptyState variant="plain" title={Locale.label("donations.batchStatements.noDonations").replace("{year}", selectedYearLabel)} />
              )}
            </Surface>
          </Grid>
        </Grid>
      </PageContainer>
    </>
  );
};
