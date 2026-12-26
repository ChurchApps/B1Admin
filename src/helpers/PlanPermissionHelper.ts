import { Permissions, UserHelper } from "@churchapps/apphelper";

// Plans/Edit moved from the MembershipApi bucket to DoingApi server-side; check both
// until the legacy MembershipApi grant is retired.
export const hasPlansEditAccess = (): boolean => UserHelper.checkAccess(Permissions.membershipApi.plans.edit) || UserHelper.checkAccess({ api: "DoingApi", contentType: "Plans", action: "Edit" });

/** Leaders of a ministry edit its plans without the Plans Edit permission; its other members only view them. */
export const leadsMinistry = (ministryId?: string): boolean => !!ministryId && !!UserHelper.currentUserChurch?.groups?.some((g) => g.id === ministryId && g.leader);
