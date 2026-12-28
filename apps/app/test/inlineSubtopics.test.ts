// @vitest-environment happy-dom
import { act, createElement, useLayoutEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createNode, readTree, ROOT, watchTree } from "@notemax/core";
import { revealing, useReveal } from "@/app/reveal";
import { InlineSubtopics } from "@/features/books/InlineSubtopics";
import { subtopicsIn } from "@/features/books/reading";
import { Editor } from "@/features/editor/Editor";
import { notesPlugin } from "@/features/editor/plugin";
import { LinkHub } from "@/features/links/link-hub";
import { registerPlugin } from "@/plugins/registry";

// The editor reads its settings from this plugin.
registerPlugin(notesPlugin);

let root: Root;
let workspaceDoc: Y.Doc;
let chapter: string;
/** Lets the text load, as storage does a moment after the title shows. */
let loadText: () => void;

/** The chapter page as the app wires it: the hub learns of a new page only after React has drawn it. */
function Page() {
  const [tree, setTree] = useState(() => readTree(workspaceDoc));
  const [loaded, setLoaded] = useState(false);
  const [bodies] = useState(() => new Map<string, Y.Doc>());
  const [hub] = useState(() => new LinkHub((id) => revealing.set(id)));
  loadText = () => setLoaded(true);
  useLayoutEffect(() => watchTree(workspaceDoc, setTree), []);
  useLayoutEffect(() => hub.update(workspaceDoc, tree), [hub, tree]);
  useReveal();
  return createElement(InlineSubtopics, {
    subtopics: subtopicsIn(tree, chapter),
    hostId: chapter,
    workspaceDoc,
    onOpen: (id: string) => hub.open(id),
    renderNote: (id: string, onReady?: (editor: TiptapEditor) => void) => {
      if (!bodies.has(id)) bodies.set(id, new Y.Doc());
      return loaded ? createElement(Editor, { doc: bodies.get(id)!, noteId: id, hub, onReady }) : null;
    },
  });
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 60)));
const titles = () => [...document.querySelectorAll<HTMLInputElement>(".inline-subtopic-title input")];
const pressEnter = (on: Element) => act(async () => void on.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })));

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  workspaceDoc = new Y.Doc();
  chapter = createNode(workspaceDoc, "note", createNode(workspaceDoc, "book", ROOT, "Book"), "Chapter A");
  const box = document.body.appendChild(document.createElement("div"));
  root = createRoot(box);
  await act(async () => root.render(createElement(Page)));
  const add = document.querySelector<HTMLButtonElement>("button.add-subtopic")!;
  add.focus();
  await act(async () => add.click());
  await settle();
});

afterEach(async () => {
  await act(async () => root.unmount());
  revealing.set(null);
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

it("puts the cursor in the title of a subtopic added from the chapter page", () => {
  expect(titles()).toHaveLength(1);
  expect(document.activeElement).toBe(titles()[0]);
});

it("moves from a subtopic's title to its text on Enter", async () => {
  await act(async () => loadText());
  await settle();
  titles()[0].focus();
  await pressEnter(titles()[0]);
  expect(document.activeElement).toBe(document.querySelector(".inline-subtopic .ProseMirror"));
});

it("moves to the text once it loads when Enter came first", async () => {
  titles()[0].focus();
  await pressEnter(titles()[0]);
  await act(async () => loadText());
  await settle();
  expect(document.activeElement).toBe(document.querySelector(".inline-subtopic .ProseMirror"));
});

it("leaves the cursor alone when the reader has moved on before the text loads", async () => {
  titles()[0].focus();
  await pressEnter(titles()[0]);
  const elsewhere = document.body.appendChild(document.createElement("input"));
  elsewhere.focus();
  await act(async () => loadText());
  await settle();
  expect(document.activeElement).toBe(elsewhere);
});
