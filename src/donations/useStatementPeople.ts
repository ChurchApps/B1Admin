import { useQuery } from "@tanstack/react-query";
import { ApiHelper } from "@churchapps/apphelper";
import { loadPeopleByIds } from "../helpers/loadPeopleByIds";
import type { PersonInterface } from "@churchapps/helpers";

// Both ZIP and Print All need the donors' names. Keep the GET query under URL limits.
export const useStatementPeople = (churchId: string | undefined, personIds: string[]) => useQuery<PersonInterface[]>({
  queryKey: ["statementPeople", churchId, personIds],
  queryFn: async () => {
    const people = await loadPeopleByIds(personIds, (path) => ApiHelper.get(path, "MembershipApi"));
    return people.sort((a, b) => (a.name?.last || "").localeCompare(b.name?.last || "") || (a.name?.first || "").localeCompare(b.name?.first || ""));
  },
  placeholderData: [],
  enabled: !!churchId && personIds.length > 0
});
