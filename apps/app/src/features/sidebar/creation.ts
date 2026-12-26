import { addPage } from "@/data/addPage";
import type { AppContext, KindInfo, PageSetup } from "@/plugins/types";
import { clearSelection, createTarget, editingId, expand, sidebarQuery } from "./state";
import { holds, type NodeKind, type Tree, type TreeNode } from "@notemax/core";
import { bookOf, chapterNoun } from "@/features/books/reading";

export function creationLabel(parent: TreeNode | null | undefined, info: KindInfo) {
  return parent?.kind === "book" && info.kind === "note" && !info.setup ? "New " + chapterNoun(parent) : info.label;
}

export function fitsInside(tree: Tree, parent: TreeNode, kind: NodeKind) {
  if (!holds(parent.kind, kind)) return false;
  return (kind !== "book" && kind !== "folder") || !bookOf(tree, parent.id);
}

export function createInside(app: Pick<AppContext, "tree" | "doc" | "open">, kind: NodeKind, parentId?: string, setup?: PageSetup) {
  const parent = parentId ? app.tree.items.get(parentId) : undefined;
  const id = addPage(app.doc, kind, parent?.id, "", setup);
  clearSelection();
  sidebarQuery.set(null);
  for (let ancestor = parent; ancestor; ancestor = app.tree.items.get(ancestor.parentId)) expand(ancestor);
  if (kind === "folder") {
    createTarget.set(id);
    editingId.set(id);
  } else {
    app.open(id);
  }
}
