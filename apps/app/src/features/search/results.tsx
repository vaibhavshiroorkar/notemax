import { hasTags, normalizeTag, ROOT, type Tree, type TreeItem } from "@notemax/core";

export function parseQuery(input: string) {
  const words: string[] = [];
  const tags: string[] = [];
  for (const token of input.trim().toLowerCase().split(/\s+/)) {
    const tag = token.startsWith("#") && normalizeTag(token);
    if (tag) tags.push(tag);
    else if (token) words.push(token);
  }
  return { words: [...new Set(words)], tags };
}

export function locationOf(tree: Tree, node: TreeItem) {
  const path: string[] = [];
  let parent = tree.items.get(node.parentId);
  while (parent && parent.id !== ROOT) {
    path.unshift(parent.title || "Untitled");
    parent = tree.items.get(parent.parentId);
  }
  return path.join(" / ");
}

export function searchPages(tree: Tree, query: ReturnType<typeof parseQuery>, read: (tree: Tree, id: string) => string | undefined) {
  const { words, tags } = query;
  const phrase = words.join(" ");
  const results: { node: TreeItem; rank: number; snippet?: string }[] = [];
  for (const node of tree.items.values()) {
    if (!tree.visible.has(node.id) || !hasTags(node, tags)) continue;
    const title = (node.title || "Untitled").toLowerCase();
    const missing = words.filter((word) => !title.includes(word));
    if (!missing.length) {
      const rank = title === phrase ? 0 : title.startsWith(phrase) ? 1 : title.includes(phrase) ? 2 : 3;
      results.push({ node, rank });
      continue;
    }
    if (node.kind !== "note") continue;
    const body = read(tree, node.id);
    if (!body) continue;
    const lower = body.toLowerCase();
    if (!missing.every((word) => lower.includes(word))) continue;
    const exact = lower.indexOf(phrase);
    const at = exact >= 0 ? exact : lower.indexOf(missing[0]);
    const start = Math.max(0, at - 22);
    const end = Math.min(body.length, at + 100);
    const snippet = (start ? "..." : "") + body.slice(start, end).replace(/\s+/g, " ").trim() + (end < body.length ? "..." : "");
    results.push({ node, rank: missing.length < words.length ? 4 : exact >= 0 ? 5 : 6, snippet });
  }
  return results.sort((a, b) => a.rank - b.rank || b.node.editedAt - a.node.editedAt || a.node.title.localeCompare(b.node.title));
}

export function Highlight({ text, words }: { text: string; words: string[] }) {
  if (!words.length) return text;
  const terms = [...words].sort((a, b) => b.length - a.length).map((word) => word.replace(/[.*+?^$()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp('(' + terms.join("|") + ')', "iu")).map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part);
}
