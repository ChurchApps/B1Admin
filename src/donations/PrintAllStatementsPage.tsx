import { Locale } from "@churchapps/apphelper";
import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Box, CircularProgress, Typography } from "@mui/material";
import { GivingStatementDocument } from "./components/GivingStatementDocument";
import { DonationPrintToolbar } from "./components/DonationPrintToolbar";
import { contributionRows, groupByPerson, statementDetails } from "./statementDonations";
import { useAnnualStatements, usePledgeProgress } from "./useStatementData";
import { useDonationPrint } from "./useDonationPrint";

export const PrintAllStatementsPage = () => {
  const [searchParams] = useSearchParams();
  const yearParam = searchParams.get("year");
  const { year, statementSettings, donations, allocations, funds, people, failed, isLoading } = useAnnualStatements(yearParam ? parseInt(yearParam, 10) : undefined);
  const pledges = usePledgeProgress();
  const pledgesByPerson = useMemo(() => groupByPerson(pledges.data || []), [pledges.data]);
  const statements = useMemo(() => {
    const rows = groupByPerson(contributionRows(donations, allocations, funds));
    return people.map((person) => ({ person, details: statementDetails(rows.get(person.id || "") || [], "date") }));
  }, [donations, allocations, funds, people]);
  const { church, currency, logoUrl } = useDonationPrint(!failed && !isLoading && people.length > 0 && !pledges.isPlaceholderData);

  if (failed) return <Alert severity="error">{Locale.label("dashboard.loadError", "Couldn’t load this. Refresh to try again.")}</Alert>;

  if (isLoading) {
    return (
      <Box display="flex" justifyContent="center" alignItems="center" minHeight="100vh" flexDirection="column" gap={2}>
        <CircularProgress />
        <Typography>{Locale.label("donations.printAllStatementsPage.loadingStatements")}</Typography>
      </Box>
    );
  }

  return (
    <>
      <DonationPrintToolbar />
      {statements.map(({ person, details }, index) => (
        <GivingStatementDocument
          key={person.id}
          labelPrefix="donations.printAllStatementsPage"
          person={person}
          church={church}
          year={year}
          currency={currency}
          {...details}
          pledgeRows={pledgesByPerson.get(person.id || "") || []}
          showPageBreak={index < statements.length - 1}
          showStyles={index === 0}
          statementSettings={statementSettings}
          logoUrl={logoUrl}
        />
      ))}
    </>
  );
};
