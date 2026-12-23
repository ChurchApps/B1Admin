import { type DonationInterface, type DonationStatus } from "@churchapps/helpers";

// A donation as the GivingApi returns it: the status can also be "refunded", and the UI adds the display name of whoever entered it.
export type DonationRecord = Omit<DonationInterface, "status"> & {
  status?: DonationStatus | "refunded";
  enteredByName?: string;
  entryTime?: string;
};

// A refunded or failed gift brought no money in, so totals leave it out.
export const isReceived = (d: { status?: string }) => d.status !== "refunded" && d.status !== "failed";

// Part of a gift given back online: the Api lowers the gift's amount and adds a negative fund row for the difference.
export const isRefundRow = (fd: { amount?: number }) => (fd.amount || 0) < 0;

// A payment gateway event from GivingApi's /eventLog.
export interface GatewayEventLogInterface {
  id: string;
  churchId?: string;
  customerId?: string;
  personId?: string;
  provider?: string;
  providerId?: string;
  status?: string;
  eventType?: string;
  message?: string;
  resolved: boolean;
  created: Date;
}
