import { type PersonInterface } from "@churchapps/helpers";
import { ApiHelper } from "@churchapps/apphelper";
import { queryClient } from "../../queryClient";
import { invalidateCustomValues } from "../../customizations/hooks/useCustomFields";

// Moves everything that belongs to loser onto winner, saves winner, then deletes loser. The server does it in one
// step, so a failure leaves both people as they were.
export const mergePeople = async (winner: PersonInterface, loser: PersonInterface) => {
  await ApiHelper.post("/people/merge", { winnerId: winner.id, loserId: loser.id, person: winner }, "MembershipApi");
  // The winner may have taken over the loser's custom values; cached ones are stale for both records.
  invalidateCustomValues(queryClient, "person");
};
