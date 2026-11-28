import { ApiHelper } from "@churchapps/apphelper";
import {
  getAvailableProviders,
  getProvider,
  type ContentItem,
  type Instructions,
  type ProviderInfo
} from "@churchapps/content-providers";
import { ContentProviderAuthHelper } from "../helpers/ContentProviderAuthHelper";
import { CustomProvidersHelper } from "../helpers/CustomProvidersHelper";

/** Content providers offered in B1Admin's serving/plans UI. Curation only — all provider behavior comes from the registry. */
export const SERVING_PROVIDER_IDS = [
  "lessonschurch", "signpresenter", "bibleproject", "dropbox", "googledrive", "onedrive", "jesusfilm", "gocurriculum"
];

/**
 * Returns the serving content providers in curated order, followed by any newly synced official providers
 * and any custom providers configured for the current church.
 */
export function getServingProviders(providerFilter: string[] = SERVING_PROVIDER_IDS): ProviderInfo[] {
  const all = getAvailableProviders();
  const byId = new Map(all.map((p) => [p.id, p]));
  const result: ProviderInfo[] = [];
  const seen = new Set<string>();

  for (const id of providerFilter) {
    const info = byId.get(id);
    if (info && !seen.has(id)) {
      result.push(info);
      seen.add(id);
    }
  }

  for (const info of all) {
    if (seen.has(info.id)) continue;
    if (CustomProvidersHelper.isCustomProvider(info.id) || (info.implemented && !CustomProvidersHelper.isBundledProvider(info.id))) {
      result.push(info);
      seen.add(info.id);
    }
  }

  return result;
}

/**
 * Browse a provider path. Built-in providers use DoingApi's server proxy when a ministryId is supplied;
 * church-custom and newly synced providers run directly client-side against the manifest engine.
 */
export async function browseServingProvider(providerId: string, path: string | null, ministryId?: string): Promise<ContentItem[]> {
  const provider = getProvider(providerId);
  if (!provider) return [];

  if (ministryId && !CustomProvidersHelper.shouldRunClientSide(providerId)) {
    return await ApiHelper.post("/providerProxy/browse", { ministryId, providerId, path: path || null }, "DoingApi");
  }

  const auth = ministryId && provider.requiresAuth
    ? await ContentProviderAuthHelper.getValidAuth(ministryId, providerId)
    : null;
  return await provider.browse(path || null, auth);
}

/**
 * Fetch instructions from a provider. Built-in auth providers proxy through DoingApi;
 * church-custom and newly synced providers run directly client-side.
 */
export async function fetchServingProviderInstructions(providerId: string, path: string, ministryId?: string): Promise<Instructions | null> {
  const provider = getProvider(providerId);
  if (!provider) return null;

  if (ministryId && !CustomProvidersHelper.shouldRunClientSide(providerId)) {
    return await ApiHelper.post("/providerProxy/getInstructions", { ministryId, providerId, path }, "DoingApi");
  }

  if (!provider.capabilities.instructions || !provider.getInstructions) return null;
  const auth = ministryId && provider.requiresAuth
    ? await ContentProviderAuthHelper.getValidAuth(ministryId, providerId)
    : null;
  return await provider.getInstructions(path, auth);
}
