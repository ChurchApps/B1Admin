import { usePublicSettings } from "../hooks/usePublicSettings";
import { useContext, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { UniqueIdHelper } from "@churchapps/apphelper";
import type { DonationInterface, FundDonationInterface, FundInterface } from "@churchapps/helpers";
import UserContext from "../UserContext";
import type { PledgeProgressRowInterface } from "../helpers";
import { parseStatementSettings } from "./components/GivingStatementDocument";
import { useStatementPeople } from "./useStatementPeople";
import { statementDonations } from "./statementDonations";
import { currentStatementYear, statementRange, statementYearOf } from "./statementPeriod";

export function useStatementSettings() {
  const churchId = useContext(UserContext)?.userChurch?.church?.id;
  const settings = usePublicSettings(churchId, !UniqueIdHelper.isMissing(churchId));
  const statementSettings = useMemo(() => parseStatementSettings(settings.data), [settings.data]);
  return { churchId, statementSettings, ready: settings.isSuccess, failed: settings.isError };
}

export function usePledgeProgress() {
  return useQuery<PledgeProgressRowInterface[]>({
    queryKey: ["/campaigns/progress/people", "GivingApi"],
    placeholderData: []
  });
}

export function useStatementFunds() {
  return useQuery<FundInterface[]>({ queryKey: ["/funds", "GivingApi"], placeholderData: [] });
}

export function useStatementGifts(query: string, year: number, startMonth: number, enabled = true) {
  const donations = useQuery<DonationInterface[]>({
    queryKey: ["/donations?" + query, "GivingApi"],
    placeholderData: [],
    enabled
  });
  const allocations = useQuery<FundDonationInterface[]>({
    queryKey: ["/fundDonations?" + query, "GivingApi"],
    placeholderData: [],
    enabled
  });
  const funds = useStatementFunds();
  const inYear = useMemo(() => donations.data?.filter((gift) => statementYearOf(gift.donationDate, startMonth) === year) || [], [donations.data, startMonth, year]);
  return {
    donations: inYear,
    allocations: allocations.data || [],
    funds: funds.data || [],
    ready: !donations.isPlaceholderData && !allocations.isPlaceholderData && !funds.isPlaceholderData,
    failed: donations.isError || allocations.isError || funds.isError
  };
}

export function useAnnualStatements(chosenYear?: number) {
  const settings = useStatementSettings();
  const startMonth = settings.statementSettings.yearStartMonth;
  const currentYear = currentStatementYear(startMonth);
  const year = chosenYear ?? currentYear;
  const { startDate, endDate } = statementRange(year, startMonth);
  const gifts = useStatementGifts(`startDate=${startDate}&endDate=${endDate}`, year, startMonth, settings.ready);
  const { allocations, funds } = gifts;
  const donations = useMemo(() => gifts.ready ? statementDonations(gifts.donations, allocations, funds) : [], [gifts.ready, gifts.donations, allocations, funds]);
  const personIds = useMemo(() => [...new Set(donations.flatMap((gift) => gift.personId ? [gift.personId] : []))].sort(), [donations]);
  const people = useStatementPeople(settings.churchId, personIds);

  return {
    year,
    currentYear,
    startMonth,
    statementSettings: settings.statementSettings,
    donations,
    allocations,
    funds,
    people: people.data || [],
    totalDonors: personIds.length,
    failed: settings.failed || gifts.failed || people.isError,
    isLoading: !gifts.ready || (personIds.length > 0 && people.isPlaceholderData)
  };
}
