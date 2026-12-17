import type React from "react";

const BODY_MERGE_TARGET_SELECTOR = "p, div, li, h1, h2, h3, h4, h5, h6, blockquote, td, th";

// Parsing moves a leading <style> into the head, and a full document keeps its own html/body tags.
const serialize = (doc: Document, source: string) => {
  if (/<html|<body|<!doctype/i.test(source)) return (doc.doctype ? "<!DOCTYPE html>" : "") + doc.documentElement.outerHTML;
  return doc.head.innerHTML + doc.body.innerHTML;
};

export const appendMergeFieldToHtml = (html: string, field: string) => {
  const currentHtml = html?.trim() || "";
  if (!currentHtml) return `<p>${field}</p>`;
  if (typeof DOMParser === "undefined") return `${currentHtml}${field}`;

  const doc = new DOMParser().parseFromString(currentHtml, "text/html");
  const targetElements = Array.from(doc.body.querySelectorAll(BODY_MERGE_TARGET_SELECTOR));
  const target = targetElements[targetElements.length - 1];

  if (target) {
    target.appendChild(doc.createTextNode(field));
    return serialize(doc, currentHtml);
  }

  const paragraph = doc.createElement("p");
  paragraph.innerHTML = doc.body.innerHTML;
  paragraph.appendChild(doc.createTextNode(field));
  doc.body.replaceChildren(paragraph);
  return serialize(doc, currentHtml);
};

// Types into the focused body editor (visual or HTML Source) so it lands at the caret; false when neither is focused.
export const insertIntoFocusedEditor = (field: string) => {
  const active = document.activeElement as HTMLElement | null;
  if (!active?.closest(".editor-container")) return false;
  if (!active.isContentEditable && !(active instanceof HTMLTextAreaElement)) return false;
  return document.execCommand("insertText", false, field);
};

// Keeps focus (and the caret) in the field being edited when a chip is clicked.
export const keepFocus = (ev: React.MouseEvent) => ev.preventDefault();
