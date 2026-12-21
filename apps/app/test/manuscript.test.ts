import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";
import { createNode, readTree, ROOT, setProp } from "@notemax/core";
import type { AppContext } from "@/plugins/types";
import { contents } from "@/features/export/formats";
import { defaults, prepare, verifyAccess } from "@/features/export/manuscript";
import { loadBody } from "@/features/export/content";

vi.mock("@/plugins/registry", () => ({ registry: { hidesText: (node: any) => node.props.locked } }));
vi.mock("@/features/export/content", () => ({
  loadPictures: async () => new Map(),
  resolver: (tree: any, image: any) => ({ title: (id: string) => tree.byId.get(id)?.title, image }),
  loadBody: vi.fn(async (id: string) => ({
    type: "doc", content: [{ type: "paragraph", content: [
      { type: "text", text: id === "one" ? "Beginning & end" : id },
      { type: "wikiLink", attrs: { targetId: "secret", label: "Spoiler" } }
    ] }, { type: "image", attrs: { asset: "missing" } }]
  }))
}));

function fixture() {
  const doc = new Y.Doc();
  const book = createNode(doc, "book", ROOT, "Story");
  createNode(doc, "note", book, "Intro", "intro");
  setProp(doc, "intro", "role", "front");
  createNode(doc, "note", book, "First", "one");
  createNode(doc, "note", "one", "Nested", "sub");
  createNode(doc, "note", "one", "Hidden scene title", "scene");
  setProp(doc, "scene", "role", "scene");
  createNode(doc, "note", book, "Spoiler", "secret");
  setProp(doc, "secret", "role", "research");
  createNode(doc, "note", "secret", "Hidden child", "hidden");
  createNode(doc, "note", book, "Second", "two");
  const tree = readTree(doc);
  const app = { doc, tree } as AppContext;
  const selection = { skip: new Set(["intro"]), subpages: false, description: false };
  return { app, book, node: tree.byId.get(book)!, selection };
}

describe("Manuscripts", () => {
  it("excludes descendants before reading bodies and preserves sample numbers", async () => {
    const { app, book, selection, node } = fixture();
    selection.skip.add("one");
    expect(contents(app.tree.items.get(book)!, selection).filter(row => !row.excluded).map(row => row.title)).toEqual(["Chapter 2 Second"]);
    vi.mocked(loadBody).mockClear();
    const result = await prepare(node, app, selection, defaults, "Sample");
    expect(vi.mocked(loadBody).mock.calls.map(args => args[0])).toEqual(["two"]);
    setProp(app.doc, "two", "locked", true);
    expect(() => verifyAccess(app, book, result.ids, selection)).toThrow();
  });

  it("keeps the EPUB outline, metadata and public text", async () => {
    const { app, node, selection } = fixture();
    const result = await prepare(node, app, selection, { ...defaults, language: "fr", author: "A & B" }, "Test");
    const zip = new TextDecoder().decode(await result.blob!.arrayBuffer());
    expect(zip).toContain("<dc:creator>A &amp; B</dc:creator>");
    expect(zip).toContain("<dc:language>fr</dc:language>");
    expect(zip).toContain('Chapter 1 First</a><ol><li><a href="chapter-2.xhtml#s2">1.1 Nested');
    expect(zip).toContain('<h2 id="s2">1.1 Nested</h2>');
    expect(zip).toContain("Beginning &amp; end");
    expect(zip).toContain("[reference]");
    expect(zip).not.toMatch(/Spoiler|Hidden|secret|chapter-4/);
    expect([...result.warnings.get("one")!].join(" ")).toContain("omitted");
  });

  it("writes editable Word headings, spacing and a numbered footer", async () => {
    const { app, node, selection } = fixture();
    const result = await prepare(node, app, selection, { ...defaults, format: "docx" }, "Test");
    const zip = new TextDecoder().decode(await result.blob!.arrayBuffer());
    expect(zip).toContain('w:line="480"');
    expect(zip).toContain('w:instr="PAGE"');
    expect(zip).toContain('<w:pStyle w:val="Heading2"/>');
    expect(zip).not.toContain("Spoiler");
  });

  it("prints the reviewed selection and rejects empty copies", async () => {
    const { app, node, selection } = fixture();
    const result = await prepare(node, app, selection, { ...defaults, format: "pdf", paper: "Letter" }, "Proof");
    expect(result.html).toContain("@page{size:Letter;margin:20mm}");
    expect(result.html).not.toContain("Spoiler");
    selection.skip.add("one");
    selection.skip.add("two");
    await expect(prepare(node, app, selection, defaults, "")).rejects.toThrow("Select");
  });
});
