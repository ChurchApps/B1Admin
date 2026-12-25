import React from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { useProviderContent, type ProviderContentProps } from "../hooks/useProviderContent";
import { ContentRenderer } from "./ContentRenderer";

interface Props extends ProviderContentProps {
  contentName?: string;
  onClose: () => void;
}

export const ActionDialog: React.FC<Props> = (props) => {
  const { content, loading, error } = useProviderContent(props);

  // Provider download links often carry no file extension, so URL sniffing wrongly
  // defaults videos to "image". The item name still has the extension — trust it.
  const nameSaysVideo = /\.(mp4|webm|mov|m4v|avi|mkv)\s*$/i.test(props.contentName || "");
  const effectiveMediaType = nameSaysVideo && (!content?.mediaType || content.mediaType === "image")
    ? "video"
    : content?.mediaType;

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
        />
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={props.onClose}>{Locale.label("common.close")}</Button>
      </DialogActions>
    </Dialog>
  );
};
