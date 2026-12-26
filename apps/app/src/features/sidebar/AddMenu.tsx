import { createPortal } from "react-dom";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ROOT, type Tree, type TreeItem, type NodeKind } from "@notemax/core";
import { creationLabel, fitsInside } from "./creation";
import { registry } from "@/plugins/registry";
import type { KindInfo, PageSetup } from "@/plugins/types";
import { Icon } from "@/ui/Icon";
import { isNarrow } from "@/ui/layout";
import { useDismiss } from "@/ui/useDismiss";

/**
 * Create, the + at the top. Notes, folders and books are listed; the other kinds,
 * like boards and code, sit in an Others flyout so the list stays short.
 *
 * The flyout opens past the sidebar's edge, where the sidebar would cut it
 * off, so it is drawn as a popover above everything. A phone shows it inside
 * the menu instead.
 */
export function AddMenu({ tree, target, onAdd }: { tree: Tree; target?: TreeItem; onAdd(kind: NodeKind, parentId: string, setup?: PageSetup): void }) {
  const [open, setOpen] = useState(false);
  const [atRoot, setAtRoot] = useState(false);
  const parent = atRoot ? undefined : target;
  const [others, setOthers] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const othersButton = useRef<HTMLButtonElement>(null);
  const flyout = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  const narrow = isNarrow();

  useEffect(() => {
    if (!open) return setOthers(false);
    first.current?.focus();
  }, [open]);
  // The flyout is drawn outside the menu's box, so it counts as inside too.
  useDismiss(open, () => setOpen(false), wrapper, flyout);

  // Beside the menu, on whichever side has room, and up when it would run off the bottom.
  useLayoutEffect(() => {
    if (!others || narrow) return setPlace(null);
    const el = flyout.current;
    const button = othersButton.current;
    const menu = button?.closest(".menu")?.getBoundingClientRect();
    if (!el || !button || !menu) return;
    el.showPopover?.();
    const { width, height } = el.getBoundingClientRect();
    const margin = 6;
    const left = menu.right + 4 + width <= innerWidth - margin ? menu.right + 4 : Math.max(margin, menu.left - width - 4);
    const top = Math.min(button.getBoundingClientRect().top - 5, innerHeight - height - margin);
    setPlace({ left, top: Math.max(margin, top) });
    if (document.activeElement === button) el.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [others, narrow]);

  const pick = ({ kind, setup }: KindInfo) => {
    setOpen(false);
    onAdd(kind, parent?.id ?? ROOT, setup);
  };
  const kinds = registry.kinds().filter(({ kind }) => !parent || fitsInside(tree, parent, kind));
  const main = kinds.filter((info) => !info.other);
  const rest = kinds.filter((info) => info.other);

  return (
    <div className="add-menu" ref={wrapper}>
      <button className="icon-button" aria-label="Create" aria-haspopup="menu" aria-expanded={open} title="Create" onClick={() => { setAtRoot(false); setOpen(!open); }}>
        <Icon name="plus" />
      </button>
      {open && (
        <div className="menu" role="menu">
          {target && (
            <label className="menu-item create-location" onMouseEnter={() => setOthers(false)}>
              <input type="checkbox" checked={!atRoot} onChange={(event) => setAtRoot(!event.target.checked)} />
              <span>Inside {target.title || "Untitled"}</span>
            </label>
          )}
          {main.map((info, i) => (
            <button key={info.id ?? info.kind} ref={i === 0 ? first : undefined} role="menuitem" className="menu-item" onClick={() => pick(info)} onMouseEnter={() => setOthers(false)}>
              <Icon name={info.icon} />
              <span>{creationLabel(parent, info)}</span>
            </button>
          ))}
          {rest.length > 0 && (
            <div className="menu-others" onMouseEnter={() => setOthers(true)}>
              <button
                ref={othersButton}
                role="menuitem"
                className="menu-item"
                aria-haspopup="menu"
                aria-expanded={others}
                onClick={() => setOthers(true)}
                onKeyDown={(event) => event.key === "ArrowRight" && setOthers(true)}
              >
                <Icon name="more" />
                <span>Others</span>
                <Icon name="chevron-right" />
              </button>
              {others &&
                (() => {
                  const list = (
                    <div
                      ref={flyout}
                      className={narrow ? "menu menu-flyout" : "menu menu-flyout menu-floating"}
                      role="menu"
                      aria-label="Other kinds of page"
                      popover={narrow ? undefined : "manual"}
                      style={narrow ? undefined : { left: place?.left ?? 0, top: place?.top ?? 0, visibility: place ? "visible" : "hidden" }}
                      onKeyDown={(event) => {
                        if (event.key !== "ArrowLeft" && event.key !== "Escape") return;
                        event.stopPropagation();
                        setOthers(false);
                        othersButton.current?.focus();
                      }}
                    >
                      {rest.map((info) => (
                        <button key={info.id ?? info.kind} role="menuitem" className="menu-item" onClick={() => pick(info)}>
                          <Icon name={info.icon} />
                          <span>{creationLabel(parent, info)}</span>
                        </button>
                      ))}
                    </div>
                  );
                  return narrow ? list : createPortal(list, document.body);
                })()}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
