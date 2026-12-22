/** Renders the website editor's real element wrapper with church-authored HTML. No account or API. */
import { createRoot } from "react-dom/client";
import { DndProvider } from "react-dnd";
import { HTML5Backend } from "react-dnd-html5-backend";
import { ThemeProvider, createTheme } from "@mui/material";
import { ElementWrapper } from "../../../src/site/admin/ElementWrapper";
import type { ElementInterface } from "../../../src/helpers";

// Event handlers record themselves here; nothing should ever be added.
const fired: string[] = [];
const unsafeHtml = (name: string) => `<b>Bold ${name}</b> <a href="https://example.test/${name}">Link ${name}</a>`
  + `<script>window.editorElements.fired.push("script ${name}")</script>`
  + `<img src="data:image/png;base64,broken" alt="${name}" onerror="window.editorElements.fired.push('onerror ${name}')">`
  + `<span onclick="window.editorElements.fired.push('onclick ${name}')">Click ${name}</span>`;

const element = (elementType: string, answers: Record<string, unknown>, id = elementType) => ({ id, elementType, answers }) as ElementInterface;

const elements = [
  element("text", { text: unsafeHtml("text") }),
  element("textWithPhoto", { text: unsafeHtml("textWithPhoto"), photoPosition: "left" }),
  element("card", { title: "Card", text: unsafeHtml("card") }),
  element("faq", { title: "Question", description: unsafeHtml("faq") }),
  element("iconFeature", { title: "Feature", description: unsafeHtml("iconFeature") }),
  element("table", { markdown: true, contents: [[unsafeHtml("markdownTable"), "Second cell"]] }, "markdownTable"),
  element("table", { contents: [["Smith & Jones", "Tom & Ann <b>team</b>"]] }, "plainTable")
];

const answersOf = () => JSON.stringify(elements.map((e) => e.answers));
Object.assign(window, { editorElements: { fired, storedBefore: answersOf(), stored: answersOf } });

const churchSettings = {};
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={createTheme()}>
    <DndProvider backend={HTML5Backend}>
      {["display", "edit"].map((mode) => (
        <section key={mode} data-testid={mode}>
          {elements.map((e) => (
            <div key={e.id} data-testid={`${mode}-${e.id}`}>
              <ElementWrapper element={e} churchSettings={churchSettings} textColor="dark" onEdit={mode === "edit" ? () => {} : undefined} />
            </div>
          ))}
        </section>
      ))}
    </DndProvider>
  </ThemeProvider>
);
