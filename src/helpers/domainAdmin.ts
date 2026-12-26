import type { IApiPermission } from "@churchapps/helpers";

// Held only through the Domain Admins role; no other role can be given it from the Roles screen.
export const DOMAIN_ADMIN: IApiPermission = { api: "MembershipApi", contentType: "Domain", action: "Admin" };
