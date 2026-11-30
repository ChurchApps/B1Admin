import React from "react";
import { useQuery } from "@tanstack/react-query";
import type { EntityType } from "@churchapps/customizations";
import type { PersonInterface } from "@churchapps/helpers";
import { loadPeopleNames } from "../../donations/loadPeopleNames";
import { currentChurchId } from "../scope";

/** A name lookup a table provides for its entityLink cells: `undefined` means "not covered, look it up yourself". */
export type EntityNameLookup = (entityType: EntityType | undefined, id: string) => { name: string; loading: boolean } | undefined;

export const EntityNameContext = React.createContext<EntityNameLookup | null>(null);

/** Ids accepted in entity paths: what the API issues (no slashes, dots or other path characters). */
export const SAFE_ENTITY_ID = /^[A-Za-z0-9_-]{1,36}$/;

const LIST_QUERIES: Partial<Record<EntityType, [string, string]>> = {
  group: ["/groups", "MembershipApi"],
  fund: ["/funds", "GivingApi"],
  campaign: ["/campaigns", "GivingApi"]
};

const FIVE_MINUTES = 5 * 60 * 1000;

const useListNames = (entityType: "group" | "fund" | "campaign", enabled: boolean) => {
  const [path, api] = LIST_QUERIES[entityType] as [string, string];
  const q = useQuery<{ id?: string; name?: string }[]>({ queryKey: [path, api], enabled, staleTime: FIVE_MINUTES, retry: false });
  const map = React.useMemo(() => {
    const m = new Map<string, string>();
    (q.data || []).forEach((x) => { if (x?.id) m.set(x.id, x.name || ""); });
    return m;
  }, [q.data]);
  const loading = enabled && q.isLoading;
  return React.useMemo(() => ({ map, loading }), [map, loading]);
};

/**
 * Names for every entityLink a table shows, in a handful of requests: people by POST /people/names (200 ids each),
 * groups / funds / campaigns from their cached lists. Without this each cell fetched its own record.
 */
export const useEntityNameCache = (refs: Partial<Record<EntityType, string[]>>): EntityNameLookup => {
  const personIds = React.useMemo(() => [...new Set((refs.person || []).filter((id) => SAFE_ENTITY_ID.test(id)))].sort(), [refs.person]);
  const people = useQuery<PersonInterface[]>({
    queryKey: ["entity-names-person", personIds.join(","), currentChurchId()],
    enabled: personIds.length > 0,
    staleTime: FIVE_MINUTES,
    retry: false,
    queryFn: () => loadPeopleNames(personIds)
  });
  const personMap = React.useMemo(() => {
    const m = new Map<string, string>();
    (people.data || []).forEach((p) => { if (p?.id) m.set(p.id, p.name?.display || ""); });
    return m;
  }, [people.data]);
  const groups = useListNames("group", !!refs.group?.length);
  const funds = useListNames("fund", !!refs.fund?.length);
  const campaigns = useListNames("campaign", !!refs.campaign?.length);

  return React.useCallback<EntityNameLookup>((entityType, id) => {
    switch (entityType) {
      case "person": return refs.person?.length ? { name: personMap.get(id) || "", loading: people.isLoading } : undefined;
      case "group": return refs.group?.length ? { name: groups.map.get(id) || "", loading: groups.loading } : undefined;
      case "fund": return refs.fund?.length ? { name: funds.map.get(id) || "", loading: funds.loading } : undefined;
      case "campaign": return refs.campaign?.length ? { name: campaigns.map.get(id) || "", loading: campaigns.loading } : undefined;
      default: return undefined;
    }
  }, [refs, personMap, people.isLoading, groups, funds, campaigns]);
};
