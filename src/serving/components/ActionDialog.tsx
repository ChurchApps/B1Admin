import React, { useEffect, useState } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { useProviderContent } from "../hooks/useProviderContent";
import { ContentRenderer } from "./ContentRenderer";

interface Props {
  contentName?: string;
  onClose: () => void;
  providerId?: string;
  /** Download URL from provider - either iframe URL or direct media URL */
  downloadUrl?: string;
  /** Provider path for fetching content dynamically */
  providerPath?: string;
  /** Dot-notation path to specific content item */
  providerContentPath?: string;
  /** Stable content id, preferred over the index-based path */
  relatedId?: string;
  /** Ministry ID for auth */
  ministryId?: string;
}

export const ActionDialog: React.FC<Props> = (props) => {
  const [iframeHeight, setIframeHeight] = useState(window.innerHeight * 0.7);

  const { content, loading, error } = useProviderContent({
    providerId: props.providerId,
    providerPath: props.providerPath,
    providerContentPath: props.providerContentPath,
    relatedId: props.relatedId,
    ministryId: props.ministryId,
    fallbackUrl: props.downloadUrl
  });

  // Provider download links often carry no file extension, so URL sniffing wrongly
  // defaults videos to "image". The item name still has the extension — trust it.
  const nameSaysVideo = /\.(mp4|webm|mov|m4v|avi|mkv)\s*$/i.test(props.contentName || "");
  const effectiveMediaType = nameSaysVideo && (!content?.mediaType || content.mediaType === "image")
    ? "video"
    : content?.mediaType;

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (typeof event.data?.height === "number") {
        const contentHeight = event.data.height + 20;
        const minHeight = window.innerHeight * 0.7;
        setIframeHeight(Math.max(contentHeight, minHeight));
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  return (
    <Dialog open={true} onClose={props.onClose} fullWidth maxWidth="lg">
      <DialogTitle>{props.contentName || Locale.label("plans.actionDialog.fallbackTitle")}</DialogTitle>
      <DialogContent sx={{ p: 0, overflowY: "auto" }}>
        <ContentRenderer
          url={content?.url}
          mediaType={effectiveMediaType}
          title={props.contentName}
          description={content?.description}
          loading={loading}
          error={error || undefined}
          iframeHeight={iframeHeight}
        />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={props.onClose}>{Locale.label("common.close")}</Button>
      </DialogActions>
    </Dialog>
  );
};
