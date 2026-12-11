import React from "react";
import { Box, Typography, CircularProgress } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { MarkdownPreviewLight } from "@churchapps/apphelper/markdown";

interface ContentRendererProps {
  url?: string;
  mediaType?: "video" | "image" | "audio" | "text" | "iframe";
  title?: string;
  description?: string;
  loading?: boolean;
  error?: string;
  iframeHeight?: number;
  onIframeLoad?: (iframe: HTMLIFrameElement) => void;
}

// Helper to detect if a URL is a video
function isVideoUrl(url: string): boolean {
  const videoExtensions = [".mp4", ".webm", ".ogg", ".m3u8", ".mov", ".avi"];
  const lowerUrl = url.toLowerCase();
  return videoExtensions.some(ext => lowerUrl.includes(ext));
}

// Helper to detect if a URL is audio (.ogg stays in the video list; provider content already relies on it)
export function isAudioUrl(url: string): boolean {
  const audioExtensions = [".mp3", ".m4a", ".aac", ".wav", ".flac", ".oga"];
  const lowerUrl = url.toLowerCase();
  return audioExtensions.some(ext => lowerUrl.includes(ext));
}

// Helper to detect if a URL is an iframe embed URL
function isIframeUrl(url: string): boolean {
  return url.includes("/embed/");
}

// Helper to detect if URL is an image
function isImageUrl(url: string): boolean {
  const imageExtensions = [".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp"];
  const lowerUrl = url.toLowerCase();
  return imageExtensions.some(ext => lowerUrl.includes(ext));
}

// A picture that fails to load shows the "unable to load" text instead of the browser's broken-image icon.
const PreviewImage: React.FC<{ url: string; alt: string }> = ({ url, alt }) => {
  const [failedUrl, setFailedUrl] = React.useState<string | null>(null);
  if (failedUrl === url) {
    return <Typography color="text.secondary" sx={{ p: 2, textAlign: "center" }}>{Locale.label("plans.contentRenderer.unableToLoad")}</Typography>;
  }
  return <img src={url} alt={alt} onError={() => setFailedUrl(url)} style={{ maxWidth: "100%", maxHeight: "70vh", objectFit: "contain" }} />;
};

export const ContentRenderer: React.FC<ContentRendererProps> = ({
  url,
  mediaType,
  title,
  description,
  loading,
  error,
  iframeHeight = window.innerHeight * 0.7,
  onIframeLoad
}) => {
  // Loading state
  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", py: 4, minHeight: 200 }}>
        <CircularProgress />
      </Box>
    );
  }

  // Error state
  if (error) {
    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography color="error" gutterBottom>
          {error}
        </Typography>
        <Typography color="text.secondary" variant="body2">
          {Locale.label("plans.contentRenderer.unableToLoad")}
        </Typography>
      </Box>
    );
  }

  if (url && !/^(https?:\/\/|blob:)/i.test(url)) url = undefined;

  // No URL - show text content or "not available" message
  if (!url) {
    // If we have description/markdown content, show it
    if (description || mediaType === "text") {
      return (
        <Box sx={{ p: 3 }}>
          {description ? (
            <MarkdownPreviewLight value={description} />
          ) : (
            <Typography color="text.secondary" sx={{ textAlign: "center" }}>
              {Locale.label("plans.contentRenderer.noContent")}
            </Typography>
          )}
        </Box>
      );
    }

    return (
      <Box sx={{ p: 4, textAlign: "center" }}>
        <Typography color="text.secondary">
          {Locale.label("plans.contentRenderer.previewUnavailable")}
        </Typography>
      </Box>
    );
  }

  // Determine content type from URL if not explicitly provided
  let effectiveMediaType = mediaType;
  if (!effectiveMediaType) {
    if (isAudioUrl(url)) {
      effectiveMediaType = "audio";
    } else if (isVideoUrl(url)) {
      effectiveMediaType = "video";
    } else if (isIframeUrl(url)) {
      effectiveMediaType = "iframe";
    } else if (isImageUrl(url)) {
      effectiveMediaType = "image";
    } else {
      // Default to image for unknown types
      effectiveMediaType = "image";
    }
  }

  // Render based on media type
  switch (effectiveMediaType) {
    case "video":
      return (
        <Box sx={{ width: "100%", display: "flex", justifyContent: "center", bgcolor: "black" }}>
          <video
            controls
            autoPlay={false}
            style={{ maxWidth: "100%", maxHeight: "70vh" }}
            src={url}
          >
            {Locale.label("plans.contentRenderer.videoUnsupported")}
          </video>
        </Box>
      );

    case "audio":
      return (
        <Box sx={{ width: "100%", p: 2 }}>
          <audio controls preload="metadata" style={{ width: "100%" }} src={url}>
            {Locale.label("plans.contentRenderer.audioUnsupported")}
          </audio>
        </Box>
      );

    case "iframe":
      return (
        <iframe
          src={url}
          title={title || Locale.label("plans.contentRenderer.fallbackTitle")}
          style={{
            width: "100%",
            height: iframeHeight,
            border: "none",
            display: "block"
          }}
          ref={(iframe) => {
            if (iframe && onIframeLoad) {
              onIframeLoad(iframe);
            }
          }}
        />
      );

    case "text":
      return (
        <Box sx={{ p: 3 }}>
          {description ? (
            <MarkdownPreviewLight value={description} />
          ) : (
            <Typography color="text.secondary" sx={{ textAlign: "center" }}>
              {Locale.label("plans.contentRenderer.noTextContent")}
            </Typography>
          )}
        </Box>
      );

    case "image":
    default:
      return (
        <Box sx={{ width: "100%", display: "flex", justifyContent: "center", p: 2 }}>
          <PreviewImage url={url} alt={title || Locale.label("plans.contentRenderer.fallbackPreview")} />
        </Box>
      );
  }
};
