import React from "react";
import { StatusChip } from "../../components/ui";
import { membershipStatusLabel, resolveBaseStatus, useMembershipStatusConfig } from "../helpers/MembershipStatusOptions";

// A membership status chip; a church's own status shows its name in its base status's color.
export const MembershipStatusChip: React.FC<{ status: string }> = ({ status }) => {
  const config = useMembershipStatusConfig();
  return <StatusChip status={membershipStatusLabel(status)} toneStatus={resolveBaseStatus(status, config)} />;
};
