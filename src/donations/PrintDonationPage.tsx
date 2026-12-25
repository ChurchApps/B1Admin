import type { PersonInterface } from "@churchapps/helpers";
import { useMemo } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GivingStatementDocument } from "./components/GivingStatementDocument";
import { DonationPrintToolbar } from "./components/DonationPrintToolbar";
import { currentStatementYear } from "./statementPeriod";
import { contributionRows, statementDetails } from "./statementDonations";
import { usePledgeProgress, useStatementGifts, useStatementSettings } from "./useStatementData";
import { useDonationPrint } from "./useDonationPrint";

export const PrintDonationPage = () => {
  const { personId } = useParams();
  const [searchParams] = useSearchParams();
  const yearParam = searchParams.get("year");
  const settings = useStatementSettings();
  const startMonth = settings.statementSettings.yearStartMonth;
  const year = yearParam ? parseInt(yearParam, 10) : currentStatementYear(startMonth);
  const person = useQuery<PersonInterface>({ queryKey: ["/people/" + personId, "MembershipApi"] });
  const gifts = useStatementGifts("personId=" + personId, year, startMonth);
  const pledges = usePledgeProgress();
  const pledgeRows = useMemo(() => pledges.data?.filter((row) => row.personId === personId) || [], [pledges.data, personId]);
  const details = useMemo(() => statementDetails(contributionRows(gifts.donations, gifts.allocations, gifts.funds)), [gifts.donations, gifts.allocations, gifts.funds]);
  const { church, currency, logoUrl } = useDonationPrint(!!person.data && settings.ready && gifts.ready && !gifts.failed && !pledges.isPlaceholderData);

  return (
    <>
      <DonationPrintToolbar />
      <GivingStatementDocument
        labelPrefix="donations.printDonationPage"
        person={person.data}
        church={church}
        year={year}
        currency={currency}
        {...details}
        pledgeRows={pledgeRows}
        showPageBreak={false}
        statementSettings={settings.statementSettings}
        logoUrl={logoUrl}
      />
    </>
  );
};
