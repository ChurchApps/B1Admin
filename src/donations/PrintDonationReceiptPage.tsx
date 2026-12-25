import { DateHelper, Permissions } from "@churchapps/apphelper";
import type { DonationInterface, FundDonationInterface, PersonInterface } from "@churchapps/helpers";
import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GivingStatementDocument } from "./components/GivingStatementDocument";
import { DonationPrintToolbar } from "./components/DonationPrintToolbar";
import { useStatementFunds, useStatementSettings } from "./useStatementData";
import { useDonationPrint } from "./useDonationPrint";
import { isNoAmountInKind } from "./components/inKindGift";
import { useRequirePermission } from "../hooks";
import { paymentMethodLabel } from "../helpers/enumLabels";

// One gift printed in the giving statement's style, for a cheque, event payment or visiting organization's donation.
export const PrintDonationReceiptPage = () => {
  const params = useParams();
  const denied = useRequirePermission(Permissions.givingApi.donations.view);

  const donation = useQuery<DonationInterface>({
    queryKey: ["/donations/" + params.donationId, "GivingApi"],
    placeholderData: undefined
  });

  const fundDonations = useQuery<FundDonationInterface[]>({
    queryKey: ["/fundDonations?donationId=" + params.donationId, "GivingApi"],
    placeholderData: []
  });

  const funds = useStatementFunds();
  const personId = donation.data?.personId;
  const person = useQuery<PersonInterface>({
    queryKey: ["/people/" + personId, "MembershipApi"],
    placeholderData: undefined,
    enabled: !!personId
  });

  const settings = useStatementSettings();
  const donationDate = useMemo(() => {
    const raw = donation.data?.donationDate;
    return raw ? new Date(raw.split("T")[0] + "T00:00:00") : new Date();
  }, [donation.data?.donationDate]);

  const dataLoaded = !!donation.data && !fundDonations.isPlaceholderData && !funds.isPlaceholderData && (!personId || !!person.data) && settings.ready;
  const { church, currency, logoUrl } = useDonationPrint(!denied && dataLoaded, { currency: donation.data?.currency });

  const contributions = useMemo(() => {
    const d = donation.data;
    if (!d) return [];
    const method = [paymentMethodLabel(d.method), d.methodDetails].filter(Boolean).join(" - ");
    const fundsById = new Map(funds.data?.map((fund) => [fund.id, fund]));
    return (fundDonations.data || []).map((fd) => {
      const fund = fd.fundId ? fundsById.get(fd.fundId) : undefined;
      // The document adds the item itself to an In-Kind gift with no amount; every other method is joined here.
      return { date: d.donationDate || "", method: isNoAmountInKind(d.method, fd.amount) ? d.method : method, methodDetails: d.methodDetails, fund: fund?.name, memo: d.memo, amount: fd.amount || 0, taxDeductible: fund?.taxDeductible !== false };
    });
  }, [donation.data, fundDonations.data, funds.data]);

  const fundTotals = useMemo(() => contributions.map((c) => ({ fund: c.fund, total: c.amount })), [contributions]);
  const totalContributions = useMemo(() => contributions.reduce((sum, c) => sum + c.amount, 0), [contributions]);

  if (denied) return denied;

  return (
    <>
      <DonationPrintToolbar />
      {dataLoaded && (
        <GivingStatementDocument
          labelPrefix="donations.receiptPage"
          variant="receipt"
          receiptNumber={donation.data?.id}
          receiptDate={DateHelper.prettyDate(donationDate).toString()}
          person={personId ? person.data : undefined}
          church={church}
          year={donationDate.getFullYear()}
          currency={currency}
          totalContributions={totalContributions}
          fundTotals={fundTotals}
          contributions={contributions}
          pledgeRows={[]}
          showPageBreak={false}
          statementSettings={settings.statementSettings}
          logoUrl={logoUrl}
        />
      )}
    </>
  );
};
