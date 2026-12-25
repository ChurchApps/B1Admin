import { useQuery } from "@tanstack/react-query";

export const publicSettingsKey = (churchId?: string) => ["/settings/public/" + churchId, "MembershipApi"] as const;

export function usePublicSettings(churchId?: string, enabled = true) {
  return useQuery<Record<string, string>>({
    staleTime: 5_000,
    queryKey: publicSettingsKey(churchId),
    enabled: !!churchId && enabled
  });
}
