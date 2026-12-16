import type { ComponentProps, MouseEvent } from "react";
import { Notes as SharedNotes } from "@churchapps/apphelper";

// apphelper hides the formatting row on textarea blur. A pointer press on Send
// would move the button up before mouseup, losing the click. Keep focus through
// the click for the composer's controls without changing keyboard navigation.
const keepComposerFocus = (event: MouseEvent<HTMLDivElement>) => {
  if (event.button !== 0 || !(event.target instanceof Element)) return;
  const editor = event.currentTarget.querySelector('textarea[name="noteText"]:focus');
  const button = event.target.closest("button");
  if (editor && button && editor.closest(".MuiPaper-root")?.contains(button)) event.preventDefault();
};

export const Notes = (props: ComponentProps<typeof SharedNotes>) => (
  <div style={{ display: "contents" }} onMouseDownCapture={keepComposerFocus}>
    <SharedNotes {...props} />
  </div>
);
