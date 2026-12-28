import type { Editor } from "@tiptap/react";

/**
 * Puts the cursor at the start of a note's text, like after Enter in its title.
 * Tiptap's focus() waits for the next animation frame, so keys typed right after
 * Enter would still land in the title. Focusing the view directly is immediate;
 * focus("start") then places the cursor.
 */
export function focusBody(editor: Editor) {
  editor.view.focus();
  editor.commands.focus("start");
}
