import { useQuery } from "@tanstack/react-query";
import { UserHelper, Permissions } from "@churchapps/apphelper";
import { type EventInterface, type GroupJoinRequestInterface } from "@churchapps/helpers";
import { type EventBookingInterface } from "../calendars/interfaces";
import { canResolveApprovals } from "../helpers/calendarAccess";
import { canSeeBatches, isBatchClosed, type BatchWithStatus } from "../donations/batchAccess";

// The always-open batch online gifts land in (Api DonationBatchRepo.getOrCreateCurrent); it is never "waiting" on anyone.
const ONLINE_BATCH_NAME = "Online Donation";

export const usePendingApprovalsCount = (): number => {
  const canResolve = canResolveApprovals();
  const bookings = useQuery<EventBookingInterface[]>({ queryKey: ["/eventBookings/pending", "ContentApi"], placeholderData: [], enabled: canResolve });
  const events = useQuery<EventInterface[]>({ queryKey: ["/events/pending", "ContentApi"], placeholderData: [], enabled: canResolve });
  if (!canResolve) return 0;
  return (bookings.data?.length || 0) + (events.data?.length || 0);
};

export const usePendingJoinRequestsCount = (): number => {
  const canApprove = UserHelper.checkAccess(Permissions.membershipApi.groupMembers.edit);
  const requests = useQuery<GroupJoinRequestInterface[]>({ queryKey: ["/groupjoinrequests/pending", "MembershipApi"], placeholderData: [], enabled: canApprove });
  return canApprove ? (requests.data?.length || 0) : 0;
};

// Batches can only be closed since October 2026, so older batches all read as open and never will be closed.
// Count only batches dated in the last 30 days: the ones someone is still entering gifts into.
const RECENT_BATCH_DAYS = 30;

const isRecentOpenBatch = (b: BatchWithStatus, now = new Date()) => {
  if (isBatchClosed(b) || b.name === ONLINE_BATCH_NAME || !b.batchDate) return false;
  const batchTime = new Date(b.batchDate).getTime();
  return !isNaN(batchTime) && batchTime >= now.getTime() - RECENT_BATCH_DAYS * 24 * 60 * 60 * 1000;
};

// Open batches still being worked on. The extra day covers time zones; isRecentOpenBatch makes the exact cut.
export const useOpenBatchesCount = (): number => {
  const canSee = canSeeBatches();
  const since = new Date(new Date().getTime() - (RECENT_BATCH_DAYS + 1) * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
  const batches = useQuery<BatchWithStatus[]>({ queryKey: ["/donationbatches?startDate=" + since, "GivingApi"], placeholderData: [], enabled: canSee });
  if (!canSee) return 0;
  return (batches.data || []).filter((b) => isRecentOpenBatch(b)).length;
};
