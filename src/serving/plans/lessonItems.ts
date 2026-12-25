import type { InstructionItem } from "@churchapps/content-providers";
import type { PlanItemInterface } from "../../helpers";

function planItemType(type?: string) {
  switch (type) {
    case "section": return "providerSection";
    case "action": return "providerPresentation";
    case "file": return "providerFile";
    default: return type || "item";
  }
}

export function lessonItems(items: InstructionItem[], providerId: string, providerPath: string, parentPath = ""): PlanItemInterface[] {
  return items.map((item, index) => {
    const path = parentPath ? `${parentPath}.${index}` : String(index);
    const children = item.children && lessonItems(item.children, providerId, providerPath, path);
    return {
      itemType: planItemType(item.itemType),
      actionType: item.actionType,
      relatedId: item.relatedId || item.id,
      label: item.label || "",
      description: item.content,
      seconds: item.seconds ?? 0,
      providerId,
      providerPath,
      providerContentPath: path,
      thumbnailUrl: item.thumbnail || children?.find(child => child.thumbnailUrl)?.thumbnailUrl,
      children
    };
  });
}

export function editableLessonSections(items: PlanItemInterface[], name: string): PlanItemInterface[] {
  if (!items.length) return [];
  const sections = items.some(item => item.itemType === "header") ? items : [{ itemType: "header", label: name, children: items }];
  return sections.map(item => ({
    ...item,
    children: item.children?.map(child => ({ ...child, children: undefined }))
  }));
}
