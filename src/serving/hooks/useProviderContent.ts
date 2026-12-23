import { useState, useEffect, useMemo } from "react";
import { getProvider, navigateToPath, type Instructions } from "@churchapps/content-providers";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { ContentProviderAuthHelper } from "../../helpers/ContentProviderAuthHelper";
import { findByRelatedId } from "../components/planItemUtils";
import { DIRECT_LINK_PROVIDER_IDS, resolvePlayableFile } from "../servingProviders";

export interface ProviderContentChild {
  id?: string;
  label?: string;
  description?: string;
  seconds?: number;
  downloadUrl?: string;
  thumbnailUrl?: string;
  actionType?: string;
}

export interface ProviderContent {
  url?: string;
  mediaType?: "video" | "image" | "audio" | "text" | "iframe";
  description?: string;
  label?: string;
  children?: ProviderContentChild[];
}

export interface UseProviderContentResult {
  content: ProviderContent | null;
  loading: boolean;
  error: string | null;
}

export interface UseProviderContentParams {
  providerId?: string;
  providerPath?: string;
  providerContentPath?: string;
  /** Stable content id; preferred over the index-based providerContentPath, which goes stale when the provider edits content. */
  relatedId?: string;
  ministryId?: string;
  fallbackUrl?: string;
}

// Helper to detect media type from URL
function detectMediaType(url: string): "video" | "image" | "audio" | "iframe" {
  const lowerUrl = url.toLowerCase();
  const audioExtensions = [".mp3", ".m4a", ".aac", ".wav", ".flac", ".oga"];
  const videoExtensions = [".mp4", ".webm", ".ogg", ".m3u8", ".mov", ".avi"];
  const imageExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp"];

  if (audioExtensions.some(ext => lowerUrl.includes(ext))) {
    return "audio";
  }
  if (videoExtensions.some(ext => lowerUrl.includes(ext))) {
    return "video";
  }
  if (imageExtensions.some(ext => lowerUrl.includes(ext))) {
    return "image";
  }
  // If URL contains /embed/, treat as iframe
  if (lowerUrl.includes("/embed/")) {
    return "iframe";
  }
  // Default to image for unknown types
  return "image";
}

function mediaTypeFromMime(mime?: string): "video" | "image" | "audio" | undefined {
  if (mime?.startsWith("video/")) return "video";
  if (mime?.startsWith("audio/")) return "audio";
  if (mime?.startsWith("image/")) return "image";
  return undefined;
}

export function useProviderContent(params: UseProviderContentParams): UseProviderContentResult {
  const { providerId, providerPath, providerContentPath, relatedId, ministryId, fallbackUrl } = params;
  const [content, setContent] = useState<ProviderContent | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // If fallbackUrl is provided, use it immediately
  const hasFallback = useMemo(() => !!fallbackUrl, [fallbackUrl]);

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
          setContent({ url: file?.url || fallbackUrl, mediaType: mediaTypeFromMime(file?.mediaType) || detectMediaType(fallbackUrl) });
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
        mediaType: detectMediaType(fallbackUrl)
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
    const setContentIfCurrent: typeof setContent = (v) => { if (!cancelled) setContent(v); };
    const setErrorIfCurrent: typeof setError = (v) => { if (!cancelled) setError(v); };
    const setLoadingIfCurrent: typeof setLoading = (v) => { if (!cancelled) setLoading(v); };

    // Fetch content from provider
    const fetchContent = async () => {
      setLoadingIfCurrent(true);
      setErrorIfCurrent(null);

      try {
        const provider = getProvider(providerId);
        if (!provider) {
          setErrorIfCurrent(Locale.label("plans.providerContent.providerNotFound").replace("{id}", providerId));
          setLoadingIfCurrent(false);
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

        if (!instructions) {
          setErrorIfCurrent(Locale.label("plans.providerContent.loadFromProviderFailed"));
          setLoadingIfCurrent(false);
          return;
        }

        // Prefer relatedId (stable across provider edits); fall back to the stored index path.
        const item = (relatedId && findByRelatedId(instructions.items || [], relatedId)?.item)
          || navigateToPath(instructions, providerContentPath);

        if (item) {
          // Look for downloadUrl on the item itself, or on the first child with a downloadUrl
          let downloadUrl = item.downloadUrl;

          // For sections, we want to show the children list, not find a URL to display
          const isSection = item.itemType === "section";

          // If item doesn't have downloadUrl, check children (actions often have file children with the actual URL)
          // But skip this for sections - they should show children as a list
          if (!isSection && !downloadUrl && item.children && item.children.length > 0) {
            const childWithUrl = item.children.find(child => child.downloadUrl);
            if (childWithUrl) {
              downloadUrl = childWithUrl.downloadUrl;
            }
          }

          if (downloadUrl && !isSection) {
            setContentIfCurrent({
              url: downloadUrl,
              mediaType: detectMediaType(downloadUrl),
              description: item.content,
              label: item.label
            });
          } else if (item.children && item.children.length > 0) {
            // Item has children (e.g., a section with actions) - return them for display
            const children: ProviderContentChild[] = item.children.map(child => {
              // Look for downloadUrl on the child itself, or on its first child with a downloadUrl
              let childDownloadUrl = child.downloadUrl;
              let childThumbnail = child.thumbnail;
              if (!childDownloadUrl && child.children && child.children.length > 0) {
                const grandchildWithUrl = child.children.find(gc => gc.downloadUrl);
                if (grandchildWithUrl) {
                  childDownloadUrl = grandchildWithUrl.downloadUrl;
                  childThumbnail = childThumbnail || grandchildWithUrl.thumbnail;
                }
              }
              return {
                id: child.relatedId || child.id,
                label: child.label,
                description: child.content,
                seconds: child.seconds,
                downloadUrl: childDownloadUrl,
                thumbnailUrl: childThumbnail,
                actionType: child.actionType
              };
            });
            setContentIfCurrent({
              description: item.content,
              label: item.label,
              children
            });
          } else {
            // Item exists but has no downloadUrl and no children - show as text content
            setContentIfCurrent({
              description: item.content,
              label: item.label,
              mediaType: "text"
            });
          }
        } else {
          setErrorIfCurrent(Locale.label("plans.providerContent.notFound"));
        }
      } catch (err) {
        console.error("Error fetching provider content:", err);
        setErrorIfCurrent(err instanceof Error ? err.message : Locale.label("plans.providerContent.loadFailed"));
      } finally {
        setLoadingIfCurrent(false);
      }
    };

    fetchContent();
    return () => { cancelled = true; };
  }, [providerId, providerPath, providerContentPath, relatedId, ministryId, fallbackUrl, hasFallback]);

  return { content, loading, error };
}
