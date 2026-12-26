import { useMemo, type MouseEvent } from "react";
import type { Tree, TreeItem } from "@notemax/core";
import { Highlight, locationOf, parseQuery, searchPages } from "@/features/search/results";
import { indexedText, indexVersion } from "@/features/search/text-index";
import { clearSelection, createTarget, expand, sidebarQuery } from "./state";
import { isJournal } from "@/features/dates/journal";
import type { SidebarFilter } from "@/plugins/types";
import { registry } from "@/plugins/registry";
import { Icon } from "@/ui/Icon";

/** Every visible item, chapters included, in the order the sidebar shows them. */
function inOrder(items: TreeItem[], out: TreeItem[] = []): TreeItem[] {
  for (const item of items) {
    out.push(item);
    inOrder(item.children, out);
  }
  return out;
}

export function FilteredList({
  query,
  tree,
  filters,
  activeId,
  onSelect,
  onMenu,
}: {
  query: string;
  tree: Tree;
  filters: SidebarFilter[];
  activeId: string | null;
  onSelect(id: string): void;
  onMenu(id: string, event: MouseEvent): void;
}) {
  const version = indexVersion.use();
  const parsed = useMemo(() => parseQuery(query), [query]);
  const results = useMemo(() => query ? searchPages(tree, parsed, indexedText)
    : inOrder(tree.top).map((node) => ({ node, snippet: undefined })), [tree, query, parsed, version]);
  const matches = results.filter(({ node }) => filters.every((filter) => filter.matches(node)));
  const clear = () => {
    sidebarQuery.set(null);
    filters.forEach((filter) => filter.clear());
  };
  const choose = (item: TreeItem) => {
    if (item.kind !== "folder") return onSelect(item.id);
    clear();
    clearSelection();
    createTarget.set(item.id);
    for (let parent: TreeItem | undefined = item; parent; parent = tree.items.get(parent.parentId)) expand(parent);
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.sidebar .row[aria-selected="true"] .row-title')?.focus());
  };

  return (
    <>
      <div className="filter-bar" role="status">
        <span>
          {matches.length} {matches.length === 1 ? "result" : "results"}
          {filters.length > 0 && " with " + filters.map((filter) => filter.label).join(" ")}
        </span>
        <button className="icon-button" aria-label="Clear filter" title="Show everything" onClick={clear}>
          <Icon name="close" />
        </button>
      </div>
      <ul>
        {matches.map(({ node, snippet }) => {
          const where = locationOf(tree, node);
          return (
            <li key={node.id}>
              <div className="row" data-kind={node.kind} aria-current={node.id === activeId ? "page" : undefined} onContextMenu={(event) => onMenu(node.id, event)}>
                <button className="row-title result-title" onClick={() => choose(node)}>
                  <Icon name={isJournal(node) ? "calendar" : registry.iconOf(node.kind)} />
                  <span>
                    <strong><Highlight text={node.title || "Untitled"} words={parsed.words} /></strong>
                    {snippet && <small><Highlight text={snippet} words={parsed.words} /></small>}
                    {where && <small title={where}>{where}</small>}
                  </span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
