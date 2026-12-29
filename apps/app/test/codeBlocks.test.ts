// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Editor as TiptapEditor } from "@tiptap/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { runnable } from "@/features/code/languages";
import { codePlugin } from "@/features/code/plugin";
import { Editor } from "@/features/editor/Editor";
import { notesPlugin } from "@/features/editor/plugin";
import { LinkHub } from "@/features/links/link-hub";
import { BLOCK_ITEMS, filterSlashItems } from "@/features/slash/slash-items";
import { registerPlugin, registry } from "@/plugins/registry";

registerPlugin(notesPlugin);
registerPlugin(codePlugin);

/** Stands in for a worker, which the test environment does not have. The test answers for it. */
class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: { data: object }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  sent: { code: string; page: string; stdin: string; reset?: boolean }[] = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(message: FakeWorker["sent"][number]) {
    this.sent.push(message);
  }
  terminate() {
    this.terminated = true;
  }
  say(data: object) {
    return act(async () => this.onmessage?.({ data }));
  }
}
const alive = () => FakeWorker.all.filter((worker) => !worker.terminated);

let root: Root;
let doc: Y.Doc;
let editor: TiptapEditor;

const block = (language: string, code: string) => ({ type: "codeBlock", attrs: { language }, content: [{ type: "text", text: code }] });

async function open(blocks: object[], editable = true) {
  doc = new Y.Doc();
  await act(async () => root.render(createElement(Editor, { doc, noteId: "note-1", hub: new LinkHub(() => {}), editable, onReady: (ready) => (editor = ready) })));
  await act(async () => void editor.commands.setContent({ type: "doc", content: blocks }));
  await act(() => new Promise((done) => setTimeout(done, 60)));
}
const buttons = (label: string) => [...document.querySelectorAll("button")].filter((button) => button.textContent === label);
const click = (label: string, at = 0) => act(async () => buttons(label)[at].click());
const outputs = () => [...document.querySelectorAll(".code-output")].map((output) => output.textContent);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("Worker", FakeWorker);
  URL.createObjectURL ??= () => "blob:test";
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  // Ends what still runs, so the next test gets workers of its own.
  for (const button of buttons("Stop")) await act(async () => button.click());
  await act(async () => root.unmount());
  for (const worker of alive()) worker.onerror?.({ message: "over" });
  FakeWorker.all = [];
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("the / menu", () => {
  it.each([
    ["python", "Python", "python"],
    ["js", "JavaScript", "javascript"],
    ["sql", "SQL", "sql"],
    ["c++", "C++", "cpp"],
    ["java", "Java", "java"],
  ])("/%s offers a %s block first", async (typed, title, language) => {
    const [first] = filterSlashItems(registry.slashItems(), typed);
    expect(first.title).toBe(title);
    await open([{ type: "paragraph" }]);
    await act(async () => void first.apply(editor.chain()).run());
    expect(editor.getJSON().content?.[0]).toMatchObject({ type: "codeBlock", attrs: { language } });
  });
});

describe("the / menu, by first letter", () => {
  it("still offers the plain blocks before the languages", () => {
    const first = (typed: string) => filterSlashItems([...registry.slashItems(), ...BLOCK_ITEMS], typed)[0].title;
    expect(first("t")).toBe("Text");
    expect(first("c")).toBe("Code block");
  });
});

describe("the language of a block", () => {
  it("runs under the short names used after ``` too", () => {
    expect(["py", "JS", "ts", "c++", "python"].map(runnable)).toEqual(["python", "javascript", "typescript", "cpp", "python"]);
    expect(["", "json", "bash", "constructor"].map(runnable)).toEqual([null, null, null, null]);
  });
});

describe("running a block in a note", () => {
  it("shows what it printed under it, and leaves the note as it was", async () => {
    await open([block("python", "print(1)")]);
    const before = JSON.stringify(editor.getJSON());
    await click("Run");
    const [worker] = alive();
    expect(worker.sent).toMatchObject([{ code: "print(1)", page: "note-1" }]);
    await worker.say({ kind: "out", text: "1" });
    await worker.say({ kind: "done" });
    expect(outputs()).toEqual([expect.stringMatching(/^1Done in \d+ ms\.$/)]);
    expect(JSON.stringify(editor.getJSON())).toBe(before);
  });

  it("runs with Ctrl+Enter, and adds no line", async () => {
    await open([block("python", "print(1)")]);
    await act(async () => void editor.commands.setTextSelection(3));
    await act(async () => void editor.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true, cancelable: true })));
    expect(alive()[0]?.sent).toHaveLength(1);
    expect(editor.getJSON().content?.[0]).toMatchObject(block("python", "print(1)"));
  });

  it("has no Run for a language that does not run, or in a page you can only read", async () => {
    await open([block("json", "{}")]);
    expect(buttons("Run")).toHaveLength(0);
    await open([block("python", "print(1)")], false);
    expect(buttons("Run")).toHaveLength(0);
  });

  it("lets a second Python block wait for the first", async () => {
    await open([block("python", "first"), block("python", "second")]);
    await click("Run");
    await click("Run"); // the first shows Stop now, so this is the second's
    const [worker] = alive();
    expect(worker.sent.map((message) => message.code)).toEqual(["first"]);
    await worker.say({ kind: "out", text: "one" });
    await worker.say({ kind: "done" });
    expect(worker.sent.map((message) => message.code)).toEqual(["first", "second"]);
    await worker.say({ kind: "out", text: "two" });
    await worker.say({ kind: "done" });
    expect(outputs()[0]).toMatch(/^oneDone/);
    expect(outputs()[1]).toMatch(/twoDone/);
  });

  it("keeps the third waiting for the first when the second is stopped", async () => {
    await open([block("python", "first"), block("python", "second"), block("python", "third")]);
    await click("Run");
    await click("Run");
    await click("Run");
    await click("Stop", 1);
    expect(alive()[0].sent.map((message) => message.code)).toEqual(["first"]);
    await alive()[0].say({ kind: "done" });
    expect(alive()[0].sent.map((message) => message.code)).toEqual(["first", "third"]);
  });

  it("stops the code when the note closes, so it cannot hold up the next", async () => {
    await open([block("python", "while True: pass")]);
    await click("Run");
    const [worker] = alive();
    await act(async () => root.unmount());
    expect(worker.terminated).toBe(true);
    root = createRoot(document.body.appendChild(document.createElement("div")));
  });

  it("starts afresh after the runtime failed to load, as it does offline", async () => {
    await open([block("python", "print(1)")]);
    await click("Run");
    const [broken] = alive();
    await act(async () => broken.onerror?.({ message: "no network" }));
    expect(outputs()[0]).toContain("no network");
    await click("Run");
    expect(broken.sent).toHaveLength(1);
    expect(alive()[0]?.sent).toHaveLength(1);
  });
});

describe("text put in all at once, as phone keyboards do", () => {
  // A browser splits a div at each line break. The new pieces land outside the
  // element the editor reads, so every line but the first was lost.
  it("goes into an inline element, which the browser does not split", async () => {
    await open([block("python", "print(1)")]);
    expect(document.querySelector("[data-node-view-content-react]")?.tagName).toBe("SPAN");
  });
});
