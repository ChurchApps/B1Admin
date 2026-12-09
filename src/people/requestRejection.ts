// #1748: the reason staff give when rejecting a request is not stored on the event or booking.
// It is the tail of the decision notification sent to the requester ("... was rejected: <reason>"),
// the same place the member's Requests page reads it from (#1585).

export interface DecisionNotification { contentType?: string; contentId?: string; message?: string }

export const rejectionReason = (message?: string): string | undefined => {
  const m = /was rejected:\s*([\s\S]+)$/.exec(message || "");
  const reason = m ? m[1].trim() : "";
  return reason || undefined;
};

// Notifications come newest first, so the first match is the latest decision; an older reason is never used.
export const reasonFor = (notifications: DecisionNotification[] | undefined, contentType: string, contentId?: string): string | undefined => {
  if (!contentId) return undefined;
  return rejectionReason((notifications || []).find((n) => n.contentType === contentType && n.contentId === contentId)?.message);
};
