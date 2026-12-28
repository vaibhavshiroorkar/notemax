import { useRef, type CSSProperties, type ReactNode } from "react";
import type { Editor } from "@tiptap/react";
import { createNode, renameNode } from "@notemax/core";
import type * as Y from "yjs";
import { revealing } from "@/app/reveal";
import { focusBody } from "@/features/editor/focusBody";
import { Icon } from "@/ui/Icon";
import { LockedInline, useHidden } from "@/features/lock/LockedInline";
import { LazyMount } from "@/ui/LazyMount";
import type { TreeItem } from "@notemax/core";
import type { Subtopic } from "./reading";
import { BookItemMenu } from "./BookItemMenu";

const LOAD_AT_ONCE = 8;

/** A subtopic's text, or a lock in its place while it is locked. */
function Body({ item, children }: { item: TreeItem; children: ReactNode }) {
  return useHidden(item) ? <LockedInline /> : children;
}

type RenderNote = (id: string, onReady: (editor: Editor) => void) => ReactNode;

/** One subtopic: its number, its title and its text. Enter in the title moves to the text. */
function InlineSubtopic({ subtopic: { item, label, depth }, lazy, workspaceDoc, renderNote, onOpen }: { subtopic: Subtopic; lazy: boolean; workspaceDoc: Y.Doc; renderNote: RenderNote; onOpen(id: string): void }) {
  const editor = useRef<Editor | null>(null);
  // Enter came before the text loaded, so the cursor moves once it does.
  const focusWhenReady = useRef(false);
  const note = () =>
    renderNote(item.id, (ready) => {
      editor.current = ready;
      if (focusWhenReady.current) focusBody(ready);
    });
  return (
    <section className="inline-subtopic" data-reveal={item.id} style={{ "--depth": depth } as CSSProperties} aria-label={`${label} ${item.title || "Untitled"}`.trim()}>
      <header className="inline-subtopic-title">
        {label && <span className="chapter-number">{label}</span>}
        <input
          value={item.title}
          placeholder="Untitled"
          aria-label={label ? `Title of ${label}` : "Title"}
          onChange={(event) => renameNode(workspaceDoc, item.id, event.target.value)}
          // Leaving the title means the writer has gone elsewhere: the text must not pull the cursor back.
          onBlur={() => (focusWhenReady.current = false)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            // Locking a subtopic takes its editor away, and unlocking makes a new one.
            if (editor.current && !editor.current.isDestroyed) focusBody(editor.current);
            else focusWhenReady.current = true;
          }}
        />
        <BookItemMenu node={item} />
      </header>
      {item.kind === "note" ? (
        <Body item={item}>{lazy ? <LazyMount height={80}>{note()}</LazyMount> : note()}</Body>
      ) : (
        <button className="link-button" onClick={() => onOpen(item.id)}>
          Open this {item.kind === "board" ? "board" : "page"}
        </button>
      )}
    </section>
  );
}

/**
 * Subtopics in their page, after its text: a chapter's in a book, or those of
 * a note set to show its pages inside. Each has its number, a title and its
 * text to edit right there, and a ... menu to move or delete it. The sidebars
 * jump to each one by its data-reveal.
 */
export function InlineSubtopics({
  subtopics,
  hostId,
  workspaceDoc,
  renderNote,
  onOpen,
  adder,
  addFirst,
}: {
  subtopics: Subtopic[];
  /** The chapter or note whose page this is. */
  hostId: string;
  workspaceDoc: Y.Doc;
  /** The editor for a subtopic's text, given by the note page that holds this. */
  renderNote: RenderNote;
  onOpen(id: string): void;
  /** In place of Add subtopic, like a journal's Next date. */
  adder?: ReactNode;
  /** Above the subtopics, where the newest ones are. */
  addFirst?: boolean;
}) {
  // A few open at once. Past that each editor loads as it comes near, so a long chapter opens fast.
  const lazy = subtopics.length > LOAD_AT_ONCE;
  const add = adder ?? (
    // It shows on this page, so it is revealed, not opened: onOpen skips a page the tree does not have yet.
    <button className="add-subtopic" onClick={() => revealing.set(createNode(workspaceDoc, "note", hostId))}>
      <Icon name="plus" />
      <span>Add subtopic</span>
    </button>
  );
  return (
    <div className="inline-subtopics">
      {addFirst && add}
      {subtopics.map((subtopic) => (
        <InlineSubtopic key={subtopic.item.id} subtopic={subtopic} lazy={lazy} workspaceDoc={workspaceDoc} renderNote={renderNote} onOpen={onOpen} />
      ))}
      {!addFirst && add}
    </div>
  );
}
