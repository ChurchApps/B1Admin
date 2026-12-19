import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Locale } from "@churchapps/apphelper";
import { HtmlEditor as Html, MarkdownEditor as Markdown } from "@churchapps/apphelper/markdown";

// AppHelper lazy-loads the editable surface and doesn't expose its ARIA props.
function EditorField({ label, children }: { label: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = root.current!;
    const nameControls = () => {
      const input = host.querySelector(".editor-input[contenteditable=true]");
      if (!input) return;
      input.setAttribute("aria-label", label);
      input.setAttribute("aria-multiline", "true");
      host.querySelector('[role="combobox"]:not([aria-label]):not([aria-labelledby])')?.setAttribute("aria-label", Locale.label("common.paragraphStyle"));
      // Use the visible style name as the button name as formatting changes.
      const format = host.querySelector("button.block-controls");
      if (format?.textContent?.trim() && format.hasAttribute("aria-label")) {
        format.setAttribute("title", format.getAttribute("aria-label")!);
        format.removeAttribute("aria-label");
      }
      observer.disconnect();
    };
    const observer = new MutationObserver(nameControls);
    observer.observe(host, { childList: true, subtree: true });
    nameControls();
    return () => observer.disconnect();
  }, [label]);
  return <div ref={root} style={{ display: "contents" }}>{children}</div>;
}

export function HtmlEditor(props: ComponentProps<typeof Html>) {
  return <EditorField label={props.placeholder || Locale.label("common.richText")}><Html {...props} /></EditorField>;
}

export function MarkdownEditor(props: ComponentProps<typeof Markdown>) {
  return <EditorField label={props.placeholder || Locale.label("common.richText")}><Markdown {...props} /></EditorField>;
}
