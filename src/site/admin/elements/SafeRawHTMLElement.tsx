import DOMPurify from "dompurify";
import { Typography } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { getElementRenderer, registerElementRenderer } from "@churchapps/apphelper/website";
import type { ElementInterface } from "../../../helpers";

// Church-authored HTML/JS must never execute on the admin origin, so the editor renders a sanitized copy.
const sanitize = (html: string) => DOMPurify.sanitize(html, {
  FORCE_BODY: true,
  ADD_TAGS: ["iframe"],
  ADD_ATTR: ["target", "allow", "allowfullscreen", "frameborder", "scrolling"]
});

const SafeRawHTMLElement = ({ element, editing }: { element: ElementInterface; editing: boolean }) => {
  const rawHTML = (element.answers?.rawHTML as string | undefined) || "";
  const hasScript = !!(element.answers?.javascript as string | undefined)?.trim() || /<script/i.test(rawHTML);
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: sanitize(rawHTML) }} style={editing ? { minHeight: 50 } : {}} />
      {editing && hasScript && <Typography variant="caption" color="text.secondary">{Locale.label("site.elements.scriptsPublishedOnly")}</Typography>}
    </>
  );
};

registerElementRenderer("rawHTML", (p) => <SafeRawHTMLElement key={p.element.id} element={p.element} editing={!!p.onEdit} />);

const sanitizeValue = (value: unknown): unknown => {
  if (typeof value === "string") return sanitize(value);
  return Array.isArray(value) ? value.map(sanitizeValue) : value;
};

// These built-in renderers print the named answer as HTML. Give them a sanitized copy; the stored answer is left alone.
const HTML_ANSWERS: Record<string, string> = { text: "text", textWithPhoto: "text", card: "text", faq: "description", iconFeature: "description", table: "contents" };

Object.entries(HTML_ANSWERS).forEach(([elementType, answer]) => {
  const render = getElementRenderer(elementType);
  if (!render) return;
  registerElementRenderer(elementType, (p) => {
    // A plain table prints its cells as text, so escaping them here would show up on screen.
    const printsHtml = elementType !== "table" || p.element.answers?.markdown;
    if (!printsHtml || !p.element.answers?.[answer]) return render(p);
    return render({ ...p, element: { ...p.element, answers: { ...p.element.answers, [answer]: sanitizeValue(p.element.answers[answer]) } } });
  });
});
