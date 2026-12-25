import type { DonationInterface } from "@churchapps/helpers";
import { statementYearOf } from "./statementPeriod.ts";

export const personGiftsKey = (personId?: string) => ["/donations?personId=" + personId + "&includeNonDeductible=1", "GivingApi"] as const;

export const giftAmount = (gift: DonationInterface) => gift.fund?.amount ?? gift.amount ?? 0;

export function personLedger(gifts: DonationInterface[], startMonth: number) {
  const byYear = new Map<number, DonationInterface[]>();
  let lifetime = 0;
  for (const gift of gifts) {
    lifetime += giftAmount(gift);
    const year = statementYearOf(gift.donationDate, startMonth);
    if (year === null) continue;
    const rows = byYear.get(year);
    if (rows) rows.push(gift);
    else byYear.set(year, [gift]);
  }
  return { byYear, dataYears: [...byYear.keys()].sort((a, b) => b - a), lifetime };
}
