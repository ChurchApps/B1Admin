import { chunk, mapLimit } from "./batching.ts";
import type { PersonInterface } from "@churchapps/helpers";

// Large attendance, registration and donor lists can exceed the server's GET URL limit.
// Keep each chunk below 8 KiB even with UUIDs. Avoid queuing every request at once.
export const loadPeopleByIds = async (ids: (string | undefined | null)[], get: (path: string) => Promise<PersonInterface[]>) => {
  const unique = Array.from(new Set(ids.filter((id): id is string => !!id)));
  const pages = await mapLimit(chunk(unique, 200), 4, (ids) => get("/people/ids?ids=" + ids.map(encodeURIComponent).join(",")));
  const people = pages.flat();
  // The Api sorts each page by last then first name; sort again so the pages read as one list.
  return pages.length > 1 ? people.sort((a, b) => (a.name?.last || "").localeCompare(b.name?.last || "") || (a.name?.first || "").localeCompare(b.name?.first || "")) : people;
};
