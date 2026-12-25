import type { InstructionItem } from "@churchapps/content-providers";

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

const isAudioUrl = (url: string) => /\.(mp3|m4a|aac|wav|flac|oga)/i.test(url);
const isVideoUrl = (url: string) => /\.(mp4|webm|ogg|m3u8|mov|avi)/i.test(url);

export function previewMediaType(url: string) {
  if (isAudioUrl(url)) return "audio";
  if (isVideoUrl(url)) return "video";
  return url.includes("/embed/") ? "iframe" : "image";
}

export function providerMediaType(url: string) {
  return isAudioUrl(url) ? "audio" : lessonMediaType(url);
}

export function lessonMediaType(url: string) {
  if (isVideoUrl(url)) return "video";
  if (/\.(jpg|jpeg|png|gif|webp|svg|bmp)/i.test(url)) return "image";
  return /\/embed\//i.test(url) ? "iframe" : "image";
}

const firstFile = (item: InstructionItem) => item.children?.find(child => child.downloadUrl);

function contentChild(child: InstructionItem): ProviderContentChild {
  const file = child.downloadUrl ? undefined : firstFile(child);
  return {
    id: child.relatedId || child.id,
    label: child.label,
    description: child.content,
    seconds: child.seconds,
    downloadUrl: file?.downloadUrl ?? child.downloadUrl,
    thumbnailUrl: file ? child.thumbnail || file.thumbnail : child.thumbnail,
    actionType: child.actionType
  };
}

export function instructionContent(item: InstructionItem): ProviderContent {
  const details = { description: item.content, label: item.label };
  if (item.itemType !== "section") {
    const url = item.downloadUrl || firstFile(item)?.downloadUrl;
    if (url) return { ...details, url, mediaType: providerMediaType(url) };
  }
  if (item.children?.length) return { ...details, children: item.children.map(contentChild) };
  return { ...details, mediaType: "text" };
}
