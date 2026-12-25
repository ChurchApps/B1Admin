import type { InstructionItem, ContentFile } from "@churchapps/content-providers";
import type { PlanItemInterface } from "../../helpers";
import type { ProviderLocation } from "./ActionSelectorHelpers";
import { InstructionPicker } from "./InstructionPicker";
import { findThumbnailRecursive } from "./planItemUtils";

interface LessonHeaderSelectorProps {
  open: boolean;
  onClose: () => void;
  onSelect: (items: PlanItemInterface[]) => void;
  providerId?: string;
  providerPath?: string;
  ministryId?: string;
}

export const LessonHeaderSelector = ({ open, onClose, onSelect, providerId, providerPath, ministryId }: LessonHeaderSelectorProps) => {
  const selectInstruction = (section: InstructionItem, location: ProviderLocation) => {
    const isHeader = section.itemType === "header";
    if (!isHeader && section.itemType !== "section") return;
    const children: PlanItemInterface[] = [];
    section.children?.forEach((child, index) => {
      if (child.itemType !== (isHeader ? "section" : "action")) return;
      children.push({
        ...location,
        itemType: isHeader ? "providerSection" : "providerPresentation",
        relatedId: child.relatedId || child.id,
        label: child.label || "",
        description: child.content,
        seconds: child.seconds,
        providerContentPath: `${location.providerContentPath}.${index}`,
        thumbnailUrl: findThumbnailRecursive(child)
      });
    });

    onSelect([
      {
        ...location,
        itemType: "header",
        relatedId: section.relatedId || section.id,
        label: section.label || "",
        description: section.content,
        thumbnailUrl: findThumbnailRecursive(section),
        children
      }
    ]);
    onClose();
  };

  const selectFile = (file: ContentFile, location: ProviderLocation) => {
    onSelect([
      {
        ...location,
        itemType: "providerFile",
        relatedId: file.id,
        label: file.title,
        seconds: file.seconds || 0,
        link: file.downloadUrl || file.url,
        thumbnailUrl: file.thumbnail
      }
    ]);
    onClose();
  };

  return (
    <InstructionPicker
      open={open}
      onClose={onClose}
      kind="lesson"
      providerId={providerId}
      providerPath={providerId ? providerPath : undefined}
      ministryId={ministryId}
      onInstruction={selectInstruction}
      onFile={selectFile}
    />
  );
};
