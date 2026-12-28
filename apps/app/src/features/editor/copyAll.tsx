import type { Tree, TreeNode } from "@notemax/core";
import { peekDoc } from "@/data/docCache";
import { subtopicsIn } from "@/features/books/reading";
import { loadBody, resolver } from "@/features/export/content";
import { toHtml, toPlainText, type DocNode } from "@/features/export/serialize";
import type { AppContext } from "@/plugins/types";
import { Icon } from "@/ui/Icon";
import { registry } from "@/plugins/registry";
import { writeClipboard } from "@/ui/clipboard";
import { messageOf } from "@/ui/format";
import { noteSubtopics } from "./subtopics";

const textBlock = (type: string, text: string, attrs?: DocNode["attrs"]): DocNode => ({ type, attrs, content: [{ type: "text", text }] });

/** A note's text as its page shows it: its own, then each subtopic under its title. */
export async function pageBody(tree: Tree, id: string, load: (id: string) => Promise<DocNode>, locked: (node: TreeNode) => boolean): Promise<DocNode> {
  // Only one of the two has any: a chapter's come from its book, others from the note's own setting.
  const subtopics = [...subtopicsIn(tree, id), ...noteSubtopics(tree, id)];
  const parts = await Promise.all(
    subtopics.map(async ({ item, label, depth }) => {
      const title = textBlock("heading", `${label} ${item.title || "Untitled"}`.trim(), { level: Math.min(6, depth + 1) });
      if (item.kind !== "note") return [title];
      const node = tree.byId.get(item.id);
      if (!node || locked(node)) return [title, textBlock("paragraph", "This page is locked.")];
      return [title, ...((await load(item.id)).content ?? [])];
    }),
  );
  return { type: "doc", content: [...((await load(id)).content ?? []), ...parts.flat()] };
}

/**
 * Puts a whole note on the clipboard: as formatted text for apps that take it,
 * like Word or an email, and as plain text for the rest. Links to other pages
 * become their titles.
 */
export async function copyAll(app: AppContext, id: string) {
  const node = app.tree.byId.get(id);
  if (registry.hidesText(node)) return app.notify("This page is locked. Open it first.");
  try {
    // Edits are saved in batches; the last keystrokes may not be stored yet.
    await peekDoc(id, app.workspace)?.flush();
    const body = await pageBody(app.tree, id, (page) => loadBody(page, app.workspace), registry.hidesText);
    const r = resolver(app.tree);
    await writeClipboard(toPlainText(body, r), toHtml(body.content ?? [], r));
    app.notify(`Copied all of "${node?.title || "Untitled"}"`);
  } catch (error) {
    app.notify(`Could not copy: ${messageOf(error)}`);
  }
}

/** At the top right of a note, and on a phone too, where selecting a long note by hand is slow. */
export function CopyAllButton({ node, app }: { node: TreeNode; app: AppContext }) {
  return (
    <button className="icon-button copy-all-button" aria-label="Copy all" title="Copy all of this note" onClick={() => void copyAll(app, node.id)}>
      <Icon name="copy" />
    </button>
  );
}
