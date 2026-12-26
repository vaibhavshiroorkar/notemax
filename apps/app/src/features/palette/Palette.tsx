import { useMemo, useRef, useState } from "react";
import type { TreeItem } from "@notemax/core";
import { Highlight, locationOf, parseQuery, searchPages } from "@/features/search/results";
import { recentPages } from "@/data/recent";
import { indexVersion, indexedText } from "@/features/search/text-index";
import { registry } from "@/plugins/registry";
import { formatShortcut, shortcutFor } from "@/plugins/shortcuts";
import type { AppContext, Command } from "@/plugins/types";
import { Dialog } from "@/ui/Dialog";
import { Icon } from "@/ui/Icon";
import { SuggestionList, type SuggestionListHandle } from "@/ui/suggestion/SuggestionList";
import "./palette.css";

type PaletteItem =
  | { type: "page"; node: TreeItem; snippet?: string }
  | { type: "command"; command: Command };

/** Same rule as the / menu: the query matches the start of any word in the title or keywords. */
function matchesCommand(command: Command, q: string): boolean {
  if (!q) return true;
  const title = command.title.toLowerCase();
  return title.includes(q) || [...title.split(/\s+/), ...(command.keywords ?? [])].some((word) => word.startsWith(q));
}

/** Ctrl+K: jump to any note or book, or run any command a plugin registered. */
export function Palette({ app, onClose }: { app: AppContext; onClose(): void }) {
  const [query, setQuery] = useState("");
  const list = useRef<SuggestionListHandle>(null);
  // The list resets its selection whenever `items` changes, so only rebuild it when the inputs do.
  // The index fills in the background; results update as it does.
  const indexed = indexVersion.use();
  const commandsOnly = query.trimStart().startsWith(">");
  const q = query.trim().replace(/^>/, "").trim().toLowerCase();
  const parsed = useMemo(() => parseQuery(q), [q]);
  const items = useMemo<PaletteItem[]>(() => {
    const pages: PaletteItem[] = commandsOnly ? [] : q
      ? searchPages(app.tree, parsed, indexedText).filter(({ node }) => node.kind !== "folder")
          .slice(0, 80).map(({ node, snippet }) => ({ type: "page", node, snippet }))
      : recentPages.get().flatMap((id): PaletteItem[] => {
          const node = app.tree.items.get(id);
          return node && id !== app.activeId && node.kind !== "folder" ? [{ type: "page", node }] : [];
        }).slice(0, 8);
    if (!commandsOnly && parsed.tags.length) return pages;
    const commands = registry.commands(app)
      .filter((command) => command.id !== "palette.open" && parsed.words.every((word) => matchesCommand(command, word)))
      .map((command): PaletteItem => ({ type: "command", command }));
    return [...pages, ...commands];
  }, [q, commandsOnly, parsed, app.tree, app.activeId, indexed]);

  const pick = (item: PaletteItem) => {
    onClose();
    if (item.type === "page") app.open(item.node.id);
    else item.command.run(app);
  };

  return (
    <Dialog label="Search notes and commands" onClose={onClose} className="palette">
      <input
        className="palette-input"
        aria-label="Search"
        placeholder="Search titles and text, #tag, > commands"
        autoFocus
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (list.current?.onKeyDown(event.nativeEvent)) event.preventDefault();
        }}
      />
      <SuggestionList
        ref={list}
        items={items}
        command={pick}
        label="Results"
        className="palette-list"
        empty="No matches"
        groupOf={(item) => item.type === "command" ? "Commands" : !q ? "Recent" : item.snippet ? "Note text" : "Pages"}
        itemKey={(item) => (item.type === "command" ? item.command.id : `${item.type}:${item.node.id}`)}
        renderItem={(item) =>
          item.type === "page" ? (
            <>
              <span className="palette-item">
                <Icon name={registry.iconOf(item.node.kind)} />
                <span className="palette-text">
                  <span className="suggest-title"><Highlight text={item.node.title || "Untitled"} words={parsed.words} /></span>
                  {item.snippet && <span className="palette-snippet"><Highlight text={item.snippet} words={parsed.words} /></span>}
                </span>
              </span>
              <span className="suggest-detail">{locationOf(app.tree, item.node)}</span>
            </>
          ) : (
            <>
              <span className="palette-item">
                <Icon name="command" />
                <span className="suggest-title">{item.command.title}</span>
              </span>
              {shortcutFor(item.command) && <kbd>{formatShortcut(shortcutFor(item.command))}</kbd>}
            </>
          )
        }
      />
    </Dialog>
  );
}
