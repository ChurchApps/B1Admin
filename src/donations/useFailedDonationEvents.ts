import { useQuery } from "@tanstack/react-query";
import type { GatewayEventLogInterface } from "./types";

export const failedEventsKey = ["/eventLog/type/failed", "GivingApi"] as const;

function summarizeEvents(events: GatewayEventLogInterface[]) {
  return { events, unresolved: events.reduce((count, event) => event.resolved ? count : count + 1, 0) };
}

export function useFailedDonationEvents(enabled = true) {
  const { data } = useQuery({
    staleTime: 5_000,
    queryKey: failedEventsKey,
    enabled,
    select: summarizeEvents
  });
  return data ?? { events: [], unresolved: 0 };
}
