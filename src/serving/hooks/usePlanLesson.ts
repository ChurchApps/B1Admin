import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { getProvider } from "@churchapps/content-providers";
import type { PlanInterface } from "../../helpers";
import { buildProviderMediaLookup, buildSectionLabels, getProviderInstructions } from "../components/planItemUtils";
import { editableLessonSections, lessonItems } from "../plans/lessonItems";

export function usePlanLesson({ id, providerId, providerPlanId, providerPlanName, ministryId }: PlanInterface) {
  const contentPath = providerId ? providerPlanId || undefined : undefined;
  const load = useCallback(async () => {
    if (!providerId || !contentPath) return null;
    const provider = getProvider(providerId);
    return provider ? getProviderInstructions(provider, contentPath, ministryId, providerId) : null;
  }, [providerId, contentPath, ministryId]);

  const { data } = useQuery({
    queryKey: ["planLesson", id, ministryId, providerId, contentPath],
    queryFn: load,
    enabled: !!contentPath,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });

  const contentName = data?.name || providerPlanName || "";
  const preview = useMemo(() => {
    const items = data?.items || [];
    return {
      previewLessonItems: providerId && contentPath ? lessonItems(items, providerId, contentPath) : [],
      mediaLookup: buildProviderMediaLookup(items),
      sectionLabels: buildSectionLabels(items)
    };
  }, [data, providerId, contentPath]);

  const loadSections = useCallback(async () => {
    if (!providerId || !contentPath) return [];
    const latest = await load();
    const items = lessonItems(latest?.items || [], providerId, contentPath);
    return editableLessonSections(items, latest?.name || contentName);
  }, [providerId, contentPath, load, contentName]);

  return { contentPath, contentName, loadSections, ...preview };
}
