import { chunk, mapLimit } from "./batching.ts";
import type { PersonInterface } from "@churchapps/helpers";

// Large attendance, registration and donor lists can exceed the server's GET URL limit.
// Keep each chunk below 8 KiB even with UUIDs. Avoid queuing every request at once.
export const loadPeopleByIds = async (ids: (string | undefined | null)[], get: (path: string) => Promise<PersonInterface[]>) => {
  const unique = Array.from(new Set(ids.filter((id): id is string => !!id)));
  const pages = await mapLimit(chunk(unique, 200), 4, (ids) => get("/people/ids?ids=" + ids.map(encodeURIComponent).join(",")));
  return pages.flat();
};
