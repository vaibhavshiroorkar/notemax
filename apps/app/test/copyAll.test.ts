import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createNode, readTree, ROOT, setProp } from "@notemax/core";
import { pageBody } from "@/features/editor/copyAll";
import { EDITOR_MENU } from "@/features/editor/menu";
import { toPlainText, type DocNode } from "@/features/export/serialize";
import { writeClipboard } from "@/ui/clipboard";

const paragraph = (text: string): DocNode => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const resolve = { title: () => null, image: () => null };

describe("copy all: what it copies", () => {
  const copied = async (doc: Y.Doc, id: string, texts: Record<string, string>, locked: string[] = []) => {
    const body = await pageBody(readTree(doc), id, async (page) => paragraph(texts[page]), (node) => locked.includes(node.id));
    return toPlainText(body, resolve);
  };

  it("includes the subtopics a chapter shows, in order and numbered", async () => {
    const doc = new Y.Doc();
    const book = createNode(doc, "book", ROOT, "Book");
    const chapter = createNode(doc, "note", book, "Chapter");
    const first = createNode(doc, "note", chapter, "Harbor");
    const second = createNode(doc, "note", chapter, "Night");
    expect(await copied(doc, chapter, { [chapter]: "Intro", [first]: "Boats", [second]: "Dark" })).toBe("Intro\n\n1.1 Harbor\n\nBoats\n\n1.2 Night\n\nDark\n");
  });

  it("includes pages inside a note only when the note shows them", async () => {
    const doc = new Y.Doc();
    const note = createNode(doc, "note", ROOT, "Note");
    const inside = createNode(doc, "note", note, "Inside");
    const texts = { [note]: "Top", [inside]: "Below" };
    expect(await copied(doc, note, texts)).toBe("Top\n");
    setProp(doc, note, "subtopics", "inline");
    expect(await copied(doc, note, texts)).toBe("Top\n\n1 Inside\n\nBelow\n");
  });

  it("never copies the text of a locked subtopic", async () => {
    const doc = new Y.Doc();
    const note = createNode(doc, "note", ROOT, "Note");
    const inside = createNode(doc, "note", note, "Inside");
    setProp(doc, note, "subtopics", "inline");
    const text = await copied(doc, note, { [note]: "Top", [inside]: "Secret" }, [inside]);
    expect(text).not.toContain("Secret");
    expect(text).toContain("This page is locked.");
  });
});

it("a right click inside a note offers Copy all", () => {
  expect(EDITOR_MENU.map((item) => item.id)).toContain("editor.copy-all");
});

describe("writing to the clipboard", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    Reflect.deleteProperty(document, "execCommand");
  });

  const refuse = () => {
    const refused = () => Promise.reject(new Error("Write permission denied."));
    vi.stubGlobal("navigator", { clipboard: { write: refused, writeText: refused } });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  };

  it("copies through a copy event when the browser refuses the clipboard", async () => {
    refuse();
    const set = new Map<string, string>();
    document.execCommand = () => {
      const event = new Event("copy", { bubbles: true, cancelable: true });
      Object.assign(event, { clipboardData: { setData: (type: string, value: string) => set.set(type, value) } });
      return !document.body.dispatchEvent(event);
    };
    await writeClipboard("plain", "<p>rich</p>");
    expect([...set]).toEqual([["text/plain", "plain"], ["text/html", "<p>rich</p>"]]);
  });

  it("fails when both ways are refused", async () => {
    refuse();
    document.execCommand = () => false;
    await expect(writeClipboard("plain")).rejects.toThrow("Write permission denied.");
  });
});
