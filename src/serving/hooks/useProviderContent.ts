import { useState, useEffect } from "react";
import { getProvider, navigateToPath, type Instructions } from "@churchapps/content-providers";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { instructionContent, providerMediaType, type ProviderContent } from "../providerContent";
import { ContentProviderAuthHelper } from "../../helpers/ContentProviderAuthHelper";
import { findByRelatedId } from "../components/planItemUtils";
import { DIRECT_LINK_PROVIDER_IDS, resolvePlayableFile } from "../servingProviders";

interface UseProviderContentResult {
  content: ProviderContent | null;
  loading: boolean;
  error: string | null;
}

export interface ProviderContentProps {
  providerId?: string;
  providerPath?: string;
  providerContentPath?: string;
  /** Stable content id; preferred over the index-based providerContentPath, which goes stale when the provider edits content. */
  relatedId?: string;
  ministryId?: string;
  downloadUrl?: string;
}

function mediaTypeFromMime(mime?: string): "video" | "image" | "audio" | undefined {
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  if (mime?.startsWith("image/")) return "image";
  return undefined;
}

export function useProviderContent(params: ProviderContentProps): UseProviderContentResult {
  const { providerId, providerPath, providerContentPath, relatedId, ministryId, downloadUrl: fallbackUrl } = params;
  const [content, setContent] = useState<ProviderContent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Drive and OneDrive links need the church's sign-in, which an <img>/<video> cannot send; ask the Api for a playable link.
    if (fallbackUrl && providerId && relatedId && DIRECT_LINK_PROVIDER_IDS.includes(providerId)) {
      let cancelled = false;
      let objectUrl: string | null = null;
      setContent(null);
      setError(null);
      setLoading(true);
      const fileId = relatedId.replace(/-action$/, "");
      resolvePlayableFile(providerId, fileId, ministryId)
        .catch((): null => null)
        .then((file) => {
          if (file?.url.startsWith("blob:")) {
            if (cancelled) { URL.revokeObjectURL(file.url); return; }
            objectUrl = file.url;
          }
          if (cancelled) return;
          // Unresolved (not connected, no edit rights): keep the stored link; a picture that still fails shows "unable to load".
          setContent({ url: file?.url || fallbackUrl, mediaType: mediaTypeFromMime(file?.mediaType) || providerMediaType(fallbackUrl) });
          setLoading(false);
        });
      return () => {
        cancelled = true;
        if (objectUrl) URL.revokeObjectURL(objectUrl);
      };
    }

    // If we have a fallback URL, use it directly
    if (fallbackUrl) {
      setContent({
        url: fallbackUrl,
        mediaType: providerMediaType(fallbackUrl)
      });
      setLoading(false);
      setError(null);
      return;
    }

    // If we don't have provider data, we can't fetch
    if (!providerId || !providerPath || !providerContentPath) {
      // Legacy items without provider data will show "no preview available"
      setContent(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    const fetchContent = async () => {
      setLoading(true);
      setError(null);

      try {
        const provider = getProvider(providerId);
        if (!provider) {
          setError(Locale.label("plans.providerContent.providerNotFound").replace("{id}", providerId));
          return;
        }

        // Get auth if provider requires it
        let auth = null;
        if (ministryId && provider.requiresAuth) {
          auth = await ContentProviderAuthHelper.getValidAuth(ministryId, providerId);
        }

        // Fetch expanded instructions
        let instructions: Instructions | null = null;

        // Try to get instructions from provider directly (client-side)
        if (provider.capabilities.instructions && provider.getInstructions) {
          try {
            instructions = await provider.getInstructions(providerPath, auth);
          } catch (clientError) {
            if (!ministryId) throw clientError;
          }
        }

        // If client-side fails and we have ministryId, try the API proxy
        if (!instructions && ministryId) {
          try {
            instructions = await ApiHelper.post(
              "/providerProxy/getInstructions",
              { ministryId, providerId, path: providerPath },
              "DoingApi"
            );
          } catch (proxyError) {
            console.warn("API proxy failed, content may not be available:", proxyError);
          }
        }

        if (cancelled) return;
        if (!instructions) {
          setError(Locale.label("plans.providerContent.loadFromProviderFailed"));
          return;
        }

        // Prefer relatedId (stable across provider edits); fall back to the stored index path.
        const item = (relatedId && findByRelatedId(instructions.items || [], relatedId)?.item)
          || navigateToPath(instructions, providerContentPath);

        if (item) setContent(instructionContent(item));
        else setError(Locale.label("plans.providerContent.notFound"));
      } catch (err) {
        if (cancelled) return;
        console.error("Error fetching provider content:", err);
        setError(err instanceof Error ? err.message : Locale.label("plans.providerContent.loadFailed"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void fetchContent();
    return () => { cancelled = true; };
  }, [providerId, providerPath, providerContentPath, relatedId, ministryId, fallbackUrl]);

  return { content, loading, error };
}
