import { UserHelper } from "@churchapps/apphelper";
import { evalExprSafe, extractCustomFieldKeysFromBlocks, getNestedValue, type Scope, type SlotBlock } from "@churchapps/customizations";

/** The signed-in church; the trailing element of every customization query key so churches never share a cache entry. */
export const currentChurchId = (): string => UserHelper.currentUserChurch?.church?.id || "";

/** "<Api>.<ContentType>.<Action>" → UserHelper.checkAccess. Malformed strings deny. */
export const hasPermission = (permission: string): boolean => {
  if (typeof permission !== "string") return false;
  const parts = permission.split(".");
  if (parts.length < 3) return false;
  const api = parts[0];
  const action = parts[parts.length - 1];
  const contentType = parts.slice(1, -1).join(".");
  try {
    return UserHelper.checkAccess({ api, contentType, action });
  } catch {
    return false;
  }
};

export const hasAllPermissions = (permissions?: string[] | null): boolean => !permissions || permissions.length === 0 || permissions.every(hasPermission);

/** The signed-in user and church, as every expression sees them. */
export const baseScope = (): Scope => {
  const church = UserHelper.currentUserChurch?.church;
  const user = UserHelper.user;
  const person = UserHelper.person;
  return {
    user: {
      id: user?.id,
      firstName: user?.firstName,
      lastName: user?.lastName,
      email: user?.email,
      personId: person?.id,
      displayName: person?.name?.display || [user?.firstName, user?.lastName].filter(Boolean).join(" ")
    },
    church: { id: church?.id, name: church?.name, subDomain: church?.subDomain }
  };
};

/** showIf is optional: missing means visible; an expression that fails to evaluate hides the block. */
export const isVisible = (showIf: string | undefined, scope: Scope): boolean => {
  if (!showIf) return true;
  return !!evalExprSafe(showIf, scope, false);
};

/** The value a block shows: `bind` (a path) or `expr` (an expression). */
export const readValue = (block: { bind?: string; expr?: string }, scope: Scope): unknown => {
  if (block.expr) return evalExprSafe(block.expr, scope, undefined);
  if (block.bind) return getNestedValue(scope, block.bind);
  return undefined;
};

export const customKeyOf = (bind?: string): string | null => (bind && bind.startsWith("custom.") ? bind.split(".")[1] || null : null);

/** A block's own showIf/permissions; evaluated before anything renders so empty slots stay empty. */
export const blockIsVisible = (b: SlotBlock, scope: Record<string, unknown>) => {
  const r = b as { showIf?: string; permissions?: string[] };
  return hasAllPermissions(r.permissions) && isVisible(r.showIf, scope);
};

/** True when any block reads or writes a custom field, i.e. the screen needs /customfields and /customfieldvalues. */
export const blocksNeedCustom = (blocks: SlotBlock[] | undefined): boolean => !!blocks?.length && extractCustomFieldKeysFromBlocks(blocks).length > 0;
