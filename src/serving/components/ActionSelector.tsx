import { useState } from "react";
import { Button, DialogActions, Stack, Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import type { ContentFile, InstructionItem } from "@churchapps/content-providers";
import { selectionKey, type ActionSelectorProps, type ProviderItemSelection, type ProviderLocation } from "./ActionSelectorHelpers";
import { InstructionPicker } from "./InstructionPicker";

const instructionIdentity = (item: InstructionItem, location: ProviderLocation) => ({
  ...location,
  actionId: item.relatedId || item.id || "",
  itemType: item.itemType === "section" || item.itemType === "header" ? "providerSection" as const : "providerPresentation" as const
});

const fileIdentity = (file: ContentFile, location: ProviderLocation) => ({
  ...location,
  actionId: file.id,
  itemType: "providerFile" as const
});

export const ActionSelector = ({ open, onClose, onImport, contentPath, providerId, ministryId }: ActionSelectorProps) => {
  const [selections, setSelections] = useState(new Map<string, ProviderItemSelection>());

  const toggleSelection = (selection: ProviderItemSelection) => {
    setSelections(previous => {
      const next = new Map(previous);
      const key = selectionKey(selection);
      if (next.has(key)) next.delete(key);
      else next.set(key, selection);
      return next;
    });
  };

  const selectInstruction = (item: InstructionItem, location: ProviderLocation) => {
    const identity = instructionIdentity(item, location);
    if (identity.itemType === "providerSection") {
      toggleSelection({
        ...identity,
        actionName: item.label || Locale.label("plans.actionSelector.fallbackSection"),
        seconds: item.children?.reduce((sum, action) => sum + (action.seconds || 0), 0) || 0,
        image: item.thumbnail,
        mediaUrl: item.downloadUrl
      });
    } else {
      toggleSelection({
        ...identity,
        actionName: item.label || Locale.label("plans.actionSelector.fallbackAction"),
        seconds: item.seconds,
        image: item.thumbnail || item.children?.find(child => child.thumbnail)?.thumbnail,
        mediaUrl: item.downloadUrl || item.children?.find(child => child.downloadUrl)?.downloadUrl
      });
    }
  };

  const selectFile = (file: ContentFile, location: ProviderLocation) => {
    toggleSelection({
      ...fileIdentity(file, location),
      actionName: file.title,
      seconds: file.seconds,
      image: file.thumbnail,
      mediaUrl: file.downloadUrl || file.url
    });
  };

  const handleClose = () => {
    setSelections(new Map());
    onClose();
  };

  const handleImport = () => {
    if (!selections.size) return;
    onImport([...selections.values()]);
    handleClose();
  };

  const importActions = (
    <DialogActions sx={{ justifyContent: "space-between", px: 3 }}>
      <Typography variant="body2" color="text.secondary" data-testid="import-selected-count">
        {(Locale.label("plans.actionSelector.selectedCount") || "{count} selected").replace("{count}", String(selections.size))}
      </Typography>
      <Stack direction="row" spacing={1}>
        <Button onClick={handleClose}>{Locale.label("common.cancel")}</Button>
        <Button variant="contained" onClick={handleImport} disabled={!selections.size} data-testid="import-selected-button">
          {(Locale.label("plans.actionSelector.importCount") || "Import ({count})").replace("{count}", String(selections.size))}
        </Button>
      </Stack>
    </DialogActions>
  );

  return (
    <InstructionPicker
      open={open}
      onClose={handleClose}
      kind="actions"
      providerId={providerId}
      providerPath={contentPath}
      ministryId={ministryId}
      onInstruction={selectInstruction}
      onFile={selectFile}
      isSelected={(item, location) => selections.has(selectionKey(instructionIdentity(item, location)))}
      isFileSelected={(file, location) => selections.has(selectionKey(fileIdentity(file, location)))}
      actions={importActions}
    />
  );
};
