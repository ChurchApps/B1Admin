import { ApiHelper, UniqueIdHelper } from "@churchapps/apphelper";
import type { PersonInterface } from "@churchapps/helpers";
import type { DonationRecord } from "./types";

const CHUNK = 200;

// One call returns display name and photo for every id. Callers that need address or phone stay on /people/ids.
export function loadPeopleNames(ids: string[]): Promise<PersonInterface[]> {
  const unique = [...new Set(ids.filter((id) => !!id))];
  if (unique.length === 0) return Promise.resolve([]);
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += CHUNK) chunks.push(unique.slice(i, i + CHUNK));
  return Promise.all(chunks.map((peopleIds) => ApiHelper.post("/people/names", { peopleIds }, "MembershipApi") as Promise<PersonInterface[]>)).then((batches) => batches.flat().sort((a, b) => (a.name?.last || "").localeCompare(b.name?.last || "") || (a.name?.first || "").localeCompare(b.name?.first || "")));
}

export async function populateDonationPeople(donations: DonationRecord[]) {
  const ids = new Set<string>();
  for (const { personId, enteredBy } of donations) {
    if (personId && !UniqueIdHelper.isMissing(personId)) ids.add(personId);
    if (enteredBy && !UniqueIdHelper.isMissing(enteredBy)) ids.add(enteredBy);
  }
  if (!ids.size) return;
  const people = await loadPeopleNames([...ids]);
  const byId = new Map(people.map((person) => [person.id, person]));
  for (const donation of donations) {
    if (!UniqueIdHelper.isMissing(donation.personId)) donation.person = byId.get(donation.personId);
    const name = byId.get(donation.enteredBy)?.name?.display;
    if (name) donation.enteredByName = name;
  }
}
