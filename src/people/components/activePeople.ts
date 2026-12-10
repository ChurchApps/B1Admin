import type { PersonInterface, SearchCondition } from "@churchapps/helpers";
import type { ActiveFilter } from "./AdvancedPeopleSearch";
import type { ListRuleGroup } from "./listRules";

// Statuses the People page leaves out unless "Include inactive and deceased" is on.
const HIDDEN_STATUSES = ["inactive", "deceased"];

// A person with no status counts as active.
export const isActivePerson = (person: Pick<PersonInterface, "membershipStatus">) =>
  !HIDDEN_STATUSES.includes((person.membershipStatus || "").trim().toLowerCase());

const rulesNameStatus = (rules?: ListRuleGroup | null): boolean => {
  if (!rules) return false;
  if ((rules.conditions || []).some((c) => c.provider === "person" && c.field === "membershipStatus")) return true;
  return (rules.groups || []).some((g) => rulesNameStatus(g));
};

// A search that itself filters on membership status (a saved "Inactive" list, an advanced filter, a Demographics
// drill-down) already says which statuses it wants, so the default filter must not hide its results.
export const criteriaNameStatus = (criteria: Record<string, ActiveFilter> | SearchCondition[] | null | undefined, rules?: ListRuleGroup | null): boolean => {
  if (rulesNameStatus(rules)) return true;
  if (!criteria) return false;
  if (Array.isArray(criteria)) return criteria.some((c) => c.field === "membershipStatus");
  return Object.entries(criteria).some(([key, f]) => key === "membershipStatus" || f?.field === "membershipStatus");
};
