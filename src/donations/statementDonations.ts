import type { DonationInterface, FundDonationInterface, FundInterface } from "@churchapps/helpers";
import type { ContributionRow } from "./components/GivingStatementDocument";

// Giving statements count tax-deductible giving only. Like the Api's per-donor statement query
// (GET /donations?personId=), a gift drops out when every fund it went to is marked non-deductible;
// a gift with no fund rows, or a fund that is no longer listed, stays in.
export const statementDonations = (donations: DonationInterface[], fundDonations: FundDonationInterface[], funds: FundInterface[]) => {
  const nonDeductible = new Set(funds.filter((f) => f.taxDeductible === false).map((f) => f.id));
  const fundsByDonation = new Map<string, string[]>();
  fundDonations.forEach((fd) => {
    const list = fundsByDonation.get(fd.donationId || "") || [];
    list.push(fd.fundId || "");
    fundsByDonation.set(fd.donationId || "", list);
  });
  return donations.filter((d) => {
    const fundIds = fundsByDonation.get(d.id || "") || [];
    return fundIds.length === 0 || fundIds.some((id) => !nonDeductible.has(id));
  });
};

export function groupByPerson<T extends { personId?: string }>(rows: T[]) {
  const result = new Map<string, T[]>();
  for (const row of rows) {
    if (!row.personId) continue;
    const group = result.get(row.personId);
    if (group) group.push(row);
    else result.set(row.personId, [row]);
  }
  return result;
}

// Index the selected gifts once. A ZIP keeps the original donation order within each
// donor and the original allocation order within each donation, even for split gifts.
export const indexStatementDonations = (donations: DonationInterface[], allocations: FundDonationInterface[]) => {
  const byPerson = groupByPerson(donations);
  const byDonation = new Map<string, FundDonationInterface[]>();
  for (const donation of donations) {
    if (donation.id) byDonation.set(donation.id, []);
  }
  let totalAmount = 0;
  for (const allocation of allocations) {
    const rows = allocation.donationId && byDonation.get(allocation.donationId);
    if (!rows) continue;
    rows.push(allocation);
    totalAmount += Number(allocation.amount) || 0;
  }
  return { byPerson, byDonation, totalAmount };
};

export function contributionRows(donations: DonationInterface[], allocations: FundDonationInterface[], funds: FundInterface[]) {
  const gifts = new Map(donations.map((donation) => [donation.id, donation]));
  const fundsById = new Map(funds.map((fund) => [fund.id, fund]));
  const rows: (ContributionRow & { personId?: string })[] = [];
  for (const allocation of allocations) {
    const donation = gifts.get(allocation.donationId);
    if (!donation) continue;
    const fund = allocation.fundId ? fundsById.get(allocation.fundId) : undefined;
    rows.push({
      personId: donation.personId,
      date: donation.donationDate || "",
      method: donation.method,
      methodDetails: donation.methodDetails,
      fund: fund?.name,
      memo: donation.memo,
      amount: allocation.amount || 0,
      taxDeductible: fund?.taxDeductible !== false
    });
  }
  return rows;
}

export function statementDetails(rows: ContributionRow[], order: "allocation" | "date" = "allocation") {
  const totals = new Map<string | undefined, number>();
  let totalContributions = 0;
  for (const { fund, amount } of rows) {
    totalContributions += amount;
    totals.set(fund, (totals.get(fund) || 0) + amount);
  }
  const fundTotals = Array.from(totals, ([fund, total]) => ({ fund, total }));
  const contributions = order === "date" ? [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()) : rows;
  return { contributions, fundTotals, totalContributions };
}

function csvField(value: string | number) {
  const text = String(value);
  return /[,"\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function statementCsv(donations: DonationInterface[], byDonation: ReadonlyMap<string, FundDonationInterface[]>, fundNames: ReadonlyMap<string, string | undefined>) {
  const rows = ["amount,donationDate,fundName,method,methodDetails,memo"];
  for (const gift of donations) {
    for (const allocation of byDonation.get(gift.id || "") || []) {
      const fund = fundNames.get(allocation.fundId || "");
      rows.push([allocation.amount || 0, gift.donationDate || "", fund || "", gift.method || "", gift.methodDetails || "", gift.memo || ""].map(csvField).join(","));
    }
  }
  return rows.join("\n");
}
