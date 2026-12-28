import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addWorkspace, isRemoved, landingWorkspace, moveWorkspace, openIdbStore, readWorkspaces, removeWorkspace, renameWorkspace, restoreWorkspace, scopedId, scopedStore, setWorkspaceLocked, setWorkspaceShared, splitScoped } from "../src";

describe("workspaces", () => {
  it("keeps the first workspace's ids as they were and prefixes the others", () => {
    expect(scopedId("main", "workspace")).toBe("workspace");
    expect(scopedId("w2", "workspace")).toBe("ws:w2:workspace");
    expect(splitScoped("ws:w2:history:abc")).toEqual({ workspace: "w2", docId: "history:abc" });
    expect(splitScoped("asset:123")).toEqual({ workspace: "main", docId: "asset:123" });
    expect(splitScoped("workspaces")).toEqual({ workspace: null, docId: "workspaces" });
    expect(splitScoped("settings")).toEqual({ workspace: null, docId: "settings" });
  });

  it("gives each workspace its own docs in one store", async () => {
    const store = await openIdbStore(`ws-${Math.random()}`);
    const main = scopedStore(store, "main");
    const other = scopedStore(store, "w2");
    await main.append("note", new Uint8Array([1]));
    await other.append("note", new Uint8Array([2]));
    expect((await main.load("note")).updates).toEqual([new Uint8Array([1])]);
    expect((await other.load("note")).updates).toEqual([new Uint8Array([2])]);
    expect(await other.list()).toEqual(["note"]);
    expect((await store.list()).sort()).toEqual(["note", "ws:w2:note"]);
  });

  it("marks a workspace as shared, with or without a link secret, and back", () => {
    const doc = new Y.Doc();
    const id = addWorkspace(doc, "Team");
    expect(readWorkspaces(doc).find((w) => w.id === id)?.shared).toBeNull();
    setWorkspaceShared(doc, id, { space: "s1", token: "t1" });
    expect(readWorkspaces(doc).find((w) => w.id === id)?.shared).toEqual({ space: "s1", token: "t1" });
    setWorkspaceShared(doc, id, { space: "s1", token: null });
    expect(readWorkspaces(doc).find((w) => w.id === id)?.shared).toEqual({ space: "s1", token: null });
    setWorkspaceShared(doc, "main", { space: "s2", token: null });
    expect(readWorkspaces(doc).find((w) => w.id === "main")?.shared).toEqual({ space: "s2", token: null });
    setWorkspaceShared(doc, id, null);
    expect(readWorkspaces(doc).find((w) => w.id === id)?.shared).toBeNull();
  });

  it("lists, names, arranges and removes workspaces", () => {
    const doc = new Y.Doc();
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["main"]);
    const work = addWorkspace(doc, "Work", "#1c7ed6", "work");
    const home = addWorkspace(doc, "Home", "", "home");
    renameWorkspace(doc, "main", "Writing");
    expect(readWorkspaces(doc).map((w) => w.name)).toEqual(["Writing", "Work", "Home"]);
    moveWorkspace(doc, home, 0);
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["home", "main", "work"]);
    removeWorkspace(doc, work);
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["home", "main"]);
  });

  it("removes main like any other, and brings it back when asked", () => {
    const doc = new Y.Doc();
    addWorkspace(doc, "Work", "", "work");
    expect(isRemoved(doc, "main")).toBe(false);
    removeWorkspace(doc, "main");
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["work"]);
    expect(isRemoved(doc, "main")).toBe(true);
    // Not on the list yet is not the same as removed.
    expect(isRemoved(doc, "elsewhere")).toBe(false);
    restoreWorkspace(doc, "main");
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["main", "work"]);
  });

  it("falls back to main when two devices removed each other's last workspace, and keeps it after", () => {
    const doc = new Y.Doc();
    addWorkspace(doc, "Work", "", "work");
    removeWorkspace(doc, "main");
    removeWorkspace(doc, "work");
    expect(readWorkspaces(doc).map((w) => w.id)).toEqual(["main"]);
    addWorkspace(doc, "Home", "", "home");
    expect(readWorkspaces(doc).map((w) => w.id).sort()).toEqual(["home", "main"]);
  });

  it("finds a private workspace on the list for pages that need one", () => {
    const doc = new Y.Doc();
    expect(landingWorkspace(doc)).toBe("main");
    addWorkspace(doc, "Team", "", "team");
    setWorkspaceShared(doc, "team", { space: "s1", token: null });
    addWorkspace(doc, "Work", "", "work");
    removeWorkspace(doc, "main");
    expect(landingWorkspace(doc)).toBe("work");
    removeWorkspace(doc, "work");
    // Only a shared one is left, where other people would see the pages.
    expect(landingWorkspace(doc)).toBe("main");
    expect(isRemoved(doc, "main")).toBe(false);
  });

  it("locks and unlocks a workspace, main included, and old lists read unlocked", () => {
    const doc = new Y.Doc();
    addWorkspace(doc, "Diary", "", "diary");
    expect(readWorkspaces(doc).every((w) => !w.locked)).toBe(true);
    setWorkspaceLocked(doc, "diary", true);
    setWorkspaceLocked(doc, "main", true);
    expect(readWorkspaces(doc).filter((w) => w.locked).map((w) => w.id).sort()).toEqual(["diary", "main"]);
    setWorkspaceLocked(doc, "diary", false);
    expect(readWorkspaces(doc).find((w) => w.id === "diary")!.locked).toBe(false);
  });
});
