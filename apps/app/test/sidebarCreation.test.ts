// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createNode, readTree, ROOT } from "@notemax/core";
import { createInside, fitsInside } from "@/features/sidebar/creation";
import { makeJournal } from "@/features/dates/journal";
import { openJournals, sidebarQuery, toggleCollapsed } from "@/features/sidebar/state";

it("starts a journal closed and reveals an entry created inside it", () => {
  const doc = new Y.Doc();
  const journal = createNode(doc, "note", ROOT, "Journal");
  makeJournal(doc, journal);
  const tree = readTree(doc);
  const open = vi.fn();
  expect(openJournals.get().has(journal)).toBe(false);
  sidebarQuery.set("Journal");
  createInside({ doc, tree, open }, "note", journal);
  expect(readTree(doc).items.get(open.mock.calls[0][0])?.parentId).toBe(journal);
  expect(sidebarQuery.get()).toBeNull();
  expect(openJournals.get().has(journal)).toBe(true);
  toggleCollapsed(tree.items.get(journal)!);
  expect(openJournals.get().has(journal)).toBe(false);
});

it("keeps folders and books out of chapters", () => {
  const doc = new Y.Doc();
  const book = createNode(doc, "book", ROOT, "Book");
  const chapter = createNode(doc, "note", book, "One");
  const tree = readTree(doc);
  const parent = tree.items.get(chapter)!;
  expect(fitsInside(tree, parent, "folder")).toBe(false);
  expect(fitsInside(tree, parent, "book")).toBe(false);
  expect(fitsInside(tree, parent, "note")).toBe(true);
});
