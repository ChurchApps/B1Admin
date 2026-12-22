// Staff may record an In-Kind gift without a value: it is stored as amount 0, and statements name the item instead of printing a dollar figure.
export const isNoAmountInKind = (method?: string, amount?: number) => method === "In-Kind" && !amount;

export const statementMethod = (method?: string, methodDetails?: string, amount?: number) => (isNoAmountInKind(method, amount) ? [method, methodDetails].filter(Boolean).join(" - ") : method);
