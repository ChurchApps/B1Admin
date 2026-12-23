import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Locale } from "@churchapps/apphelper";
import { UserHelper } from "../../helpers";

interface MembershipStatusDefinition {
  value: string;
  labelKey: string;
}

export interface MembershipStatusOption {
  value: string;
  label: string;
}

export interface CustomMembershipStatus { name: string; base: string }
export interface MembershipStatusConfig { custom: CustomMembershipStatus[]; hidden: string[] }

export const membershipStatusDefinitions: MembershipStatusDefinition[] = [
  { value: "Visitor", labelKey: "person.visitor" },
  { value: "Guest", labelKey: "person.guest" },
  { value: "Regular Attendee", labelKey: "person.regularAttendee" },
  { value: "Member", labelKey: "person.member" },
  { value: "Staff", labelKey: "person.staff" },
  { value: "Inactive", labelKey: "person.inactive" },
  { value: "Deceased", labelKey: "person.deceased" }
];

// Church statuses (the public membershipStatuses setting). Same rules as the Api's MembershipStatusHelper.
export const MEMBERSHIP_STATUSES_KEY = "membershipStatuses";
export const BUILT_IN_STATUSES = membershipStatusDefinitions.map((d) => d.value);
export const BASE_STATUSES = ["Guest", "Visitor", "Regular Attendee", "Member", "Staff", "Inactive"];
export const NEVER_HIDDEN_STATUSES = ["Guest", "Visitor"];
export const MEMBERSHIP_STATUS_MAX_LENGTH = 30;
export const MAX_CUSTOM_STATUSES = 30;

export const isBuiltInStatus = (name: string): boolean => {
  const lower = (name || "").trim().toLowerCase();
  return BUILT_IN_STATUSES.some((b) => b.toLowerCase() === lower);
};

export function parseMembershipStatuses(raw: unknown): MembershipStatusConfig {
  const result: MembershipStatusConfig = { custom: [], hidden: [] };
  let data: unknown = raw;
  if (typeof raw === "string") {
    if (!raw.trim()) return result;
    try { data = JSON.parse(raw); } catch { return result; }
  }
  if (!data || typeof data !== "object") return result;
  const obj = data as { custom?: unknown; hidden?: unknown };
  if (Array.isArray(obj.custom)) {
    const seen = new Set<string>();
    obj.custom.forEach((entry) => {
      if (result.custom.length >= MAX_CUSTOM_STATUSES || !entry || typeof entry !== "object") return;
      const e = entry as Partial<CustomMembershipStatus>;
      const name = typeof e.name === "string" ? e.name.trim() : "";
      if (!name || name.length > MEMBERSHIP_STATUS_MAX_LENGTH || isBuiltInStatus(name)) return;
      if (typeof e.base !== "string" || !BASE_STATUSES.includes(e.base)) return;
      if (seen.has(name.toLowerCase())) return;
      seen.add(name.toLowerCase());
      result.custom.push({ name, base: e.base });
    });
  }
  if (Array.isArray(obj.hidden)) {
    obj.hidden.forEach((h) => {
      if (typeof h !== "string" || !BUILT_IN_STATUSES.includes(h) || NEVER_HIDDEN_STATUSES.includes(h)) return;
      if (!result.hidden.includes(h)) result.hidden.push(h);
    });
  }
  return result;
}

// Built-in or unknown → unchanged; a church status → the built-in it behaves like.
export function resolveBaseStatus(status: string | undefined | null, config?: MembershipStatusConfig): string {
  const value = status || "";
  if (!config?.custom.length) return value;
  const lower = value.trim().toLowerCase();
  return config.custom.find((c) => c.name.toLowerCase() === lower)?.base || value;
}

// The text for a stored status: built-in ones are translated, a church's own shows as named.
export const membershipStatusLabel = (value?: string): string => {
  if (value === "Unknown") return Locale.label("person.unknown");
  const builtIn = membershipStatusDefinitions.find((d) => d.value === value);
  return builtIn ? Locale.label(builtIn.labelKey) : value || "";
};

export const getMembershipStatusOptions = (): MembershipStatusOption[] =>
  membershipStatusDefinitions.map((status) => ({
    value: status.value,
    label: Locale.label(status.labelKey)
  }));

export function buildMembershipStatusOptions(config: MembershipStatusConfig, opts: { includeHidden?: boolean; current?: string } = {}): MembershipStatusOption[] {
  const result = getMembershipStatusOptions().filter((o) => opts.includeHidden || !config.hidden.includes(o.value));
  config.custom.forEach((c) => result.push({ value: c.name, label: c.name }));
  const current = opts.current?.trim();
  if (current && !result.some((o) => o.value === current)) {
    const builtIn = getMembershipStatusOptions().find((o) => o.value === current);
    result.push(builtIn || { value: current, label: current });
  }
  return result;
}

// Reads the church's public settings (people editors may lack Settings access).
export function useMembershipStatusConfig(): MembershipStatusConfig {
  const churchId = UserHelper.currentUserChurch?.church?.id || "";
  const publicSettings = useQuery<Record<string, string>>({ queryKey: ["/settings/public/" + churchId, "MembershipApi"], enabled: !!churchId });
  const raw = publicSettings.data?.[MEMBERSHIP_STATUSES_KEY];
  return React.useMemo(() => parseMembershipStatuses(raw), [raw]);
}

// Pick-lists that set a status leave hidden built-ins out (except the person's current one);
// pick-lists that filter pass includeHidden, since people may still have a hidden status.
export function useMembershipStatusOptions(opts: { includeHidden?: boolean; current?: string } = {}): MembershipStatusOption[] {
  const config = useMembershipStatusConfig();
  return React.useMemo(() => buildMembershipStatusOptions(config, opts), [config, opts.includeHidden, opts.current]);
}
