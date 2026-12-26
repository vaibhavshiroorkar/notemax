import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { addTag, createNode, readTree, ROOT, trashNode } from "@notemax/core";
import { locationOf, parseQuery, searchPages } from "@/features/search/results";

describe("page search", () => {
  it("ranks titles before text and returns each page once", () => {
    const doc = new Y.Doc();
    const body = createNode(doc, "note", ROOT, "Walk");
    const title = createNode(doc, "note", ROOT, "Blue harbor");
    const tree = readTree(doc);
    const read = vi.fn(() => "A blue harbor at dusk");
    const results = searchPages(tree, parseQuery("HARBOR blue"), read);
    expect(results.map((result) => result.node.id)).toEqual([title, body]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(results[1].snippet).toContain("blue harbor");
  });

  it("combines tag prefixes with title and text and gives the full path", () => {
    const doc = new Y.Doc();
    const folder = createNode(doc, "folder", ROOT, "Work");
    const book = createNode(doc, "book", folder, "Draft");
    const note = createNode(doc, "note", book, "Harbor");
    createNode(doc, "note", ROOT, "Harbor");
    addTag(doc, note, "coast");
    const tree = readTree(doc);
    const results = searchPages(tree, parseQuery("harbor #CO night"), () => "At night");
    expect(results).toHaveLength(1);
    expect(locationOf(tree, results[0].node)).toBe("Work / Draft");
  });

  it("skips trashed items and unavailable text", () => {
    const doc = new Y.Doc();
    trashNode(doc, createNode(doc, "note", ROOT, "Secret"));
    createNode(doc, "note", ROOT, "Locked");
    expect(searchPages(readTree(doc), parseQuery("secret"), () => undefined)).toEqual([]);
  });
});
