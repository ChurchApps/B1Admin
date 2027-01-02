// Staff may record an In-Kind gift without a value: it is stored as amount 0, and statements name the item instead of printing a dollar figure.
export const isNoAmountInKind = (method?: string, amount?: number) => method === "In-Kind" && !amount;

// A check prints its number so the donor can match it to their own records; card digits and transaction ids stay off.
export const statementMethod = (method?: string, methodDetails?: string, amount?: number, methodText = method) => {
  const details = method === "Check" ? methodDetails?.trim() : isNoAmountInKind(method, amount) ? methodDetails : "";
  return [methodText, details].filter(Boolean).join(" - ");
};
