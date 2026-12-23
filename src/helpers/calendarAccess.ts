import { UserHelper } from "@churchapps/apphelper";
import { Permissions, type IApiPermission } from "@churchapps/helpers";

export const CALENDARS_ADMIN: IApiPermission = { api: "ContentApi", contentType: "Calendars", action: "Admin" };
export const REGISTRATIONS_VIEW: IApiPermission = { api: "ContentApi", contentType: "Registrations", action: "View" };
export const REGISTRATIONS_EDIT: IApiPermission = { api: "ContentApi", contentType: "Registrations", action: "Edit" };

export const canEditContent = () => UserHelper.checkAccess(Permissions.contentApi.content.edit);
export const canResolveApprovals = () => canEditContent() || UserHelper.checkAccess(CALENDARS_ADMIN);
export const canEditRegistrations = () => UserHelper.checkAccess(REGISTRATIONS_EDIT);
// The registration pages; reading the names on a roster needs Registrations View itself.
export const canOpenRegistrations = () => canEditContent() || UserHelper.checkAccess(REGISTRATIONS_VIEW) || canEditRegistrations();
