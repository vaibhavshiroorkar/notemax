import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, type DragEvent, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ROOT, canMove, childrenOf, moveNodes, renameNode, type Tree } from "@notemax/core";
import { sidebarOpens } from "@/platform/behavior";
import { registry } from "@/plugins/registry";
import { formatShortcut, shortcutFor, shortcutOverrides } from "@/plugins/shortcuts";
import type { AppContext } from "@/plugins/types";
import { useSelect } from "@/platform/store";
import { contextMenuHandler, pageMenu } from "@/ui/ContextMenu";
import { Icon } from "@/ui/Icon";
import { Safe } from "@/ui/Safe";
import { AddMenu } from "./AddMenu";
import { OpenMenu } from "./OpenMenu";
import { dragged, endDrag, useDragging } from "./drag";
import { FilteredList } from "./FilteredList";
import {
  clearSelection,
  createTarget,
  dropTarget,
  editingId,
  expand,
  markedId,
  plainClick,
  selectRange,
  selectedInOrder,
  selection,
  sidebarView,
  sidebarQuery,
  toggleSelected,
  topGroups,
} from "./state";
import { Rows, type RowContext } from "./TreeRows";
import { useLockedOut } from "@/features/lock/lock";
import { LockScreen } from "@/features/lock/LockScreen";
import { nameOf, workspaceList } from "@/features/workspaces/list";
import { FilterMenu } from "./FilterMenu";
import { TrashBox } from "./TrashBox";
import "./sidebar.css";
import { isTypingTarget } from "@/ui/typing";
import { createInside } from "./creation";

/**
 * Arrow keys between rows, as in a file explorer: up and down, Right opens a
 * row with pages inside, Left closes it or goes up to the row it sits in.
 */
function moveWithArrows(event: ReactKeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const row = (event.target as Element).closest(".row");
  if (!row || !(event.target as Element).matches(".row-title, .row-fold")) return;
  const rows = [...event.currentTarget.querySelectorAll<HTMLElement>(".row")].filter((r) => r.querySelector(":scope > .row-title"));
  const at = rows.indexOf(row as HTMLElement);
  const focus = (target: Element | null | undefined) => target?.querySelector<HTMLElement>(":scope > .row-title")?.focus();
  const fold = row.querySelector<HTMLButtonElement>(":scope > .row-fold");
  const open = fold?.getAttribute("aria-expanded") === "true";
  switch (event.key) {
    case "ArrowDown":
      focus(rows[at + 1]);
      break;
    case "ArrowUp":
      focus(rows[at - 1]);
      break;
    case "Home":
      focus(rows[0]);
      break;
    case "End":
      focus(rows.at(-1));
      break;
    case "ArrowRight":
      if (!fold) return;
      if (open) focus(rows[at + 1]);
      else fold.click();
      break;
    case "ArrowLeft":
      if (open) fold!.click();
      else focus(row.parentElement?.parentElement?.closest("li")?.querySelector(":scope > .row"));
      break;
    default:
      return;
  }
  event.preventDefault();
}

/** The folders above an item, nearest first. A chapter's book counts, so its folders open too. */
function foldersAbove(tree: Tree, id: string): string[] {
  const out: string[] = [];
  for (let parentId = tree.items.get(id)?.parentId; parentId && parentId !== ROOT; parentId = tree.items.get(parentId)?.parentId) {
    out.push(parentId);
  }
  return out;
}

export function Sidebar({ app }: { app: AppContext }) {
  const { tree, doc, activeId } = app;
  const dragging = useDragging();
  const headerActive = useSelect(dropTarget, (target) => target?.id === ROOT && target.zone === "inside");
  const endActive = useSelect(dropTarget, (target) => target?.id === ROOT && target.zone === "after");
  // The list of hooks never changes while the app runs, so they are called in the same order every time.
  const filters = registry.sidebarFilterHooks().flatMap((useFilter) => useFilter() ?? []);
  const naming = editingId.use();
  useLayoutEffect(() => {
    if (!naming) return;
    sidebarQuery.set(null);
    filters.forEach((filter) => filter.clear());
    for (const id of foldersAbove(tree, naming)) expand(tree.items.get(id));
  }, [naming]);
  const overrides = shortcutOverrides.use();
  const settingsShortcut = registry.allCommands().find((command) => command.id === "settings.open");
  const settingsKeys = settingsShortcut && shortcutFor(settingsShortcut, overrides);
  const settingsTitle = settingsKeys ? `Settings (${formatShortcut(settingsKeys)})` : "Settings";
  const footerItems = registry.sidebarFooter();
  const sections = registry.sidebarSections();
  const query = sidebarQuery.use();
  const targetId = createTarget.use();
  const target = targetId ? tree.items.get(targetId) : undefined;
  // Read so a new sort or grouping redraws the list.
  sidebarView.use();

  // The row actions read the latest app through this, so they can stay one object for good.
  const appRef = useRef(app);
  appRef.current = app;
  const ctx = useMemo<RowContext>(
    () => ({
      tree: () => appRef.current.tree,
      rename: (id, title) => renameNode(doc, id, title),
      select(id, newTab) {
        appRef.current.open(id, newTab || sidebarOpens.get() === "new-tab" ? { newTab: true } : undefined);
        createTarget.set(id);
      },
      pick(item, event) {
        createTarget.set(null);
        if (event.ctrlKey || event.metaKey) toggleSelected(item.id, markedId.get());
        else if (event.shiftKey) selectRange(appRef.current.tree, item.id, markedId.get());
        else {
          plainClick(item.id);
          if (item.kind === "folder") createTarget.set(item.id);
          return false;
        }
        return true;
      },
      add(kind, parentId, setup) {
        createInside(appRef.current, kind, parentId, setup);
      },
      menu(id, event) {
        const tree = appRef.current.tree;
        // A right click on one of several picked rows acts on all of them.
        if (selection.get().size > 1 && selection.get().has(id)) {
          const nodes = selectedInOrder(tree).flatMap((picked) => tree.byId.get(picked) ?? []);
          return contextMenuHandler(() => ({ type: "pages", nodes }))(event);
        }
        pageMenu(tree.byId.get(id))(event);
      },
      drop({ parentId, index }) {
        const moving = dragged.get();
        if (!moving) return;
        const tree = appRef.current.tree;
        // Dragging one of several picked rows moves them all, in the order they are shown.
        const group = selection.get().size > 1 && selection.get().has(moving.id) ? selectedInOrder(tree) : [moving.id];
        const nextId = childrenOf(tree, parentId).filter((item) => item.id !== moving.id)[index]?.id ?? null;
        moveNodes(doc, group, parentId, nextId);
        expand(appRef.current.tree.items.get(parentId));
        endDrag();
      },
      move(id, parentId, nextId) {
        moveNodes(doc, [id], parentId, nextId);
      },
    }),
    [doc],
  );

  // Delete moves the picked rows to the trash, or the row the keyboard is on.
  // Never while typing, and Undo is offered as with the menu.
  const appNow = useRef(app);
  appNow.current = app;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Delete" || event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (isTypingTarget(target)) return;
      const picked = [...selection.get()];
      const row = target?.closest<HTMLElement>(".sidebar .row[data-id]")?.dataset.id;
      const ids = picked.length ? picked : row ? [row] : [];
      if (!ids.length) return;
      event.preventDefault();
      appNow.current.trash(ids);
      clearSelection();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Esc lets go of picked rows. Only while there are some, so Esc elsewhere is left alone.
  const picked = selection.use().size > 0;
  useEffect(() => {
    if (!picked) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && clearSelection(); // Clear multi-selection.
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [picked]);

  // A drag that started in the book panel may end there, so clear any marker left here.
  useEffect(() => {
    if (!dragging) dropTarget.set(null);
  }, [dragging]);

  // While a chapter is open, its book is marked, since the chapter has no row here.
  const parent = activeId ? tree.items.get(tree.items.get(activeId)?.parentId ?? "") : undefined;
  const marked = parent?.kind === "book" ? parent.id : activeId;
  useLayoutEffect(() => markedId.set(marked), [marked]);

  // Show the open page, wherever it was opened from: a link, Ctrl+K or Back.
  // Only when the page changes, so closing a folder by hand is left alone.
  useEffect(() => {
    if (!activeId) return;
    const tree = appRef.current.tree;
    for (const id of foldersAbove(tree, activeId)) expand(tree.items.get(id));
    requestAnimationFrame(() => document.querySelector('.sidebar .row[aria-current="page"]')?.scrollIntoView({ block: "nearest" }));
  }, [activeId]);

  // Dropping on the section heading, or on empty space below the list, moves
  // the item to the end of the top level. Without the empty space, nothing
  // could be dropped after a folder that is open at the bottom.
  const endDrop = (zone: "inside" | "after") => ({
    onDragOver(event: DragEvent) {
      const moving = dragged.get();
      // Rows and the heading handle their own drops.
      if (zone === "after" && (event.target as Element).closest(".row, .section-header")) return;
      if (!moving || canMove(tree, moving.id, ROOT)) return;
      event.preventDefault();
      const current = dropTarget.get();
      if (current?.id !== ROOT || current.zone !== zone) dropTarget.set({ id: ROOT, zone });
    },
    onDrop(event: DragEvent) {
      if (zone === "after" && (event.target as Element).closest(".row, .section-header")) return;
      event.preventDefault();
      ctx.drop({ parentId: ROOT, index: Infinity });
    },
  });
  const headerDrop = endDrop("inside");
  const spaceDrop = endDrop("after");
  const lockedOut = useLockedOut(app.workspace);
  const workspace = workspaceList.use().find((w) => w.id === app.workspace);

  return (
    <aside className="sidebar">
      <div className="sidebar-scroll" onKeyDown={moveWithArrows} onContextMenu={contextMenuHandler(() => ({ type: "sidebar" }))} onDragOver={spaceDrop.onDragOver} onDrop={spaceDrop.onDrop}>
        {sections
          .filter((section) => section.order < 0)
          .map(({ id, component: Section }) => (
            <Section key={id} app={app} />
          ))}
        {lockedOut ? (
          <LockScreen title={workspace ? nameOf(workspace) : "This workspace"} app={app} compact />
        ) : (
          <>
            <section className="section">
              <header className="section-header" data-drop={headerActive ? "inside" : undefined} onDragOver={headerDrop.onDragOver} onDrop={headerDrop.onDrop}>
                <span>Notes</span>
                <div className="section-actions">
                  <button
                    className="icon-button"
                    aria-label="Search pages"
                    aria-pressed={query !== null}
                    title="Search pages"
                    onClick={() => sidebarQuery.set(query === null ? "" : null)}
                  >
                    <Icon name="search" />
                  </button>
                  <FilterMenu app={app} filtered={filters.length > 0} />
                  <OpenMenu app={app} />
                  <AddMenu tree={tree} target={target} onAdd={ctx.add} />
                </div>
              </header>
              {query !== null && (
                <label className="settings-search sidebar-search">
                  <Icon name="search" />
                  <input
                    type="search"
                    placeholder="Titles, text or #tag"
                    aria-label="Search pages"
                    autoFocus
                    value={query}
                    onChange={(event) => sidebarQuery.set(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.nativeEvent.isComposing) return;
                      if (event.key === "Escape") sidebarQuery.set(null);
                      if (event.key === "ArrowDown" || event.key === "Enter") {
                        const first = event.currentTarget.closest("section")?.querySelector<HTMLButtonElement>(".result-title");
                        if (!first) return;
                        event.preventDefault();
                        if (event.key === "Enter") first.click();
                        else first.focus();
                      }
                    }}
                  />
                </label>
              )}
              {filters.length || query?.trim() ? (
                <FilteredList query={query?.trim() ?? ""} tree={tree} filters={filters} activeId={activeId} onSelect={ctx.select} onMenu={(id, event) => pageMenu(tree.byId.get(id))(event)} />
              ) : tree.top.length ? (
                topGroups(tree).map((group) => (
                  <Fragment key={group.label ?? "all"}>
                    {group.label && <p className="group-label">{group.label}</p>}
                    <Rows items={group.items} depth={0} ctx={ctx} />
                  </Fragment>
                ))
              ) : (
                <p className="empty">No notes yet</p>
              )}
              {endActive && <div className="drop-end" />}
            </section>
            {sections
              .filter((section) => section.order >= 0)
              .map(({ id, component: Section }) => (
                <Section key={id} app={app} />
              ))}
          </>
        )}
      </div>
      <footer className="sidebar-footer">
        {footerItems.length ? (
          <>
            {footerItems.map(({ id, component: Item }) => (
              <Safe key={id} name={id}>
                <Item app={app} />
              </Safe>
            ))}
            <TrashBox tree={tree} doc={doc} onOpenAll={() => app.openView("trash")} />
            <button className="footer-icon footer-button" aria-label="Settings" onClick={() => app.openSettings()} title={settingsTitle}>
              <Icon name="gear" />
            </button>
          </>
        ) : (
          <>
            <button className="footer-button" onClick={() => app.openSettings()} title={settingsTitle}>
              <Icon name="gear" />
              <span>Settings</span>
            </button>
            <TrashBox tree={tree} doc={doc} onOpenAll={() => app.openView("trash")} />
          </>
        )}
      </footer>
    </aside>
  );
}
