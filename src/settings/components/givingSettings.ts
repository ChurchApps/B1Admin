import type { GenericSettingInterface } from "@churchapps/helpers";

const defaults = {
  flatRateCC: "0.30",
  transFeeCC: "2.9",
  flatRateACH: "0.8",
  hardLimitACH: "5",
  flatRatePayPal: "0.30",
  transFeePayPal: "2.9",
  flatRateKF: "0.30",
  transFeeKF: "2.9",
  flatRateKFACH: "",
  transFeeKFACH: "",
  statementFormat: "",
  statementRegistrationNumber: "",
  statementOrgAddress: "",
  statementSignatory: "",
  statementCityOfIssue: "",
  memberGivingYears: "",
  givingNote: "",
  statementYearStartMonth: "",
  statementDisclaimer: ""
};

const keys = Object.keys(defaults) as (keyof typeof defaults)[];
export type ChurchSettings = ReadonlyMap<string, GenericSettingInterface>;
export type GivingFormValues = typeof defaults & {
  provider: string;
  publicKey: string;
  privateKey: string;
  webhookKey: string;
  payFees: boolean;
  currency: string;
};

export function givingValues(settings: ChurchSettings, fees?: { fixed: number; percent: number }) {
  const values = { ...defaults };
  for (const key of keys) values[key] = settings.get(key)?.value ?? defaults[key];
  if (fees && !settings.has("flatRateCC")) values.flatRateCC = String(fees.fixed);
  if (fees && !settings.has("transFeeCC")) values.transFeeCC = String(fees.percent);
  return values;
}

export function givingSettingsToSave(churchId: string, settings: ChurchSettings, values: GivingFormValues) {
  const rows: GenericSettingInterface[] = [];
  const currency = (values.currency || "usd").toLowerCase();
  const current = settings.get("currency");
  if (current?.value !== currency) rows.push({ ...(current ?? { churchId, public: 1, keyName: "currency" }), value: currency });
  for (const keyName of keys) {
    const existing = settings.get(keyName);
    const value = values[keyName] ?? "";
    if ((keyName === "flatRateKFACH" || keyName === "transFeeKFACH") && !existing && !value) continue;
    rows.push({ ...(existing ?? { churchId, public: 1, keyName }), value });
  }
  return rows;
}
