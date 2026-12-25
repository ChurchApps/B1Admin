import { CurrencyHelper } from "@churchapps/apphelper";
import type { FundDonationInterface } from "@churchapps/helpers";
import { isReceived, type DonationRecord } from "./types";

export function batchTotals(donations: DonationRecord[], allocations: FundDonationInterface[], currency: string, rates: Record<string, number>) {
  const received = new Set<string>();
  const fundTotals = new Map<string, number>();
  const baseCurrency = currency.toLowerCase();
  let donationsTotal = 0;
  let isConverted = false;
  for (const donation of donations) {
    const from = donation.currency || currency;
    if (from.toLowerCase() !== baseCurrency && rates[from.toUpperCase()]) isConverted = true;
    if (!isReceived(donation)) continue;
    received.add(donation.id || "");
    donationsTotal += CurrencyHelper.convertAmount(donation.amount || 0, from, currency, rates);
  }
  for (const allocation of allocations) {
    if (!received.has(allocation.donationId || "")) continue;
    const id = allocation.fundId || "";
    const amount = CurrencyHelper.convertAmount(allocation.amount || 0, allocation.currency || currency, currency, rates);
    fundTotals.set(id, (fundTotals.get(id) || 0) + amount);
  }
  return { donationsTotal, isConverted, fundTotals };
}
