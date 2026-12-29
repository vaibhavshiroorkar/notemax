import { beforeEach, describe, expect, it, vi } from "vitest";
import { WORKSPACES_DOC_ID, createMemoryStore, openLocalDoc, packBackup, removeWorkspace, type DocStore } from "@notemax/core";

let store: DocStore;
vi.mock("@/platform/platform", async (original) => ({
  ...(await original<typeof import("@/platform/platform")>()),
  getRawStore: async () => store,
  getSharedStore: async () => store,
}));

/** The modules as a window that just opened has them. */
async function openWindow() {
  vi.resetModules();
  const list = await import("@/features/workspaces/list");
  const prefs = await import("@/platform/prefs");
  const { fontFile } = await import("@/ui/appearance");
  await list.openList();
  return { ...list, ...prefs, fontFile };
}

const ids = (app: { workspaceList: { get(): { id: string }[] } }) => app.workspaceList.get().map((w) => w.id);
const bytes = new Uint8Array([0, 0]);

beforeEach(() => {
  localStorage.clear();
  store = createMemoryStore();
});

describe("deleting the first workspace", () => {
  it("erases its pages only, and shows another workspace", async () => {
    const app = await openWindow();
    const work = await app.createWorkspace("Work");
    await store.append("page", bytes);
    await store.append("settings", bytes);
    await store.append(`ws:${work}:page`, bytes);
    await app.deleteWorkspace("main");
    expect(app.workspaceNow()).toBe(work);
    expect(ids(app)).toEqual([work]);
    expect((await store.list()).sort()).toEqual(["settings", "workspaces", `ws:${work}:page`].sort());
  });

  it("keeps the loaded font file, which every workspace uses", async () => {
    const app = await openWindow();
    await app.createWorkspace("Work");
    app.fontFile.set({ name: "Mine", asset: "font1" });
    await store.append("asset:font1", bytes);
    await store.append("asset:picture", bytes);
    await app.deleteWorkspace("main");
    expect(await store.list()).toContain("asset:font1");
    expect(await store.list()).not.toContain("asset:picture");
  });

  it("starts an empty workspace when it was the only one", async () => {
    const app = await openWindow();
    await store.append("page", bytes);
    await app.deleteWorkspace("main");
    expect(ids(app)).toHaveLength(1);
    expect(ids(app)).not.toContain("main");
    expect(app.workspaceNow()).toBe(ids(app)[0]);
    expect(await store.list()).not.toContain("page");
  });

  it("moves a window off a workspace another device deleted, but not off one it has not heard of", async () => {
    const app = await openWindow();
    const work = await app.createWorkspace("Work");
    const local = await app.openList();
    app.setWorkspace("not-synced-yet");
    app.workspaceList.set([]);
    await app.recolor(work, "#1c7ed6");
    expect(app.workspaceNow()).toBe("not-synced-yet");
    app.setWorkspace("main");
    removeWorkspace(local.doc, "main");
    expect(app.workspaceNow()).toBe(work);
  });

  it("comes back from a backup made before", async () => {
    const app = await openWindow();
    await app.createWorkspace("Work");
    // The tree, so the backup holds this workspace's pages.
    const tree = await openLocalDoc(store, "workspace");
    tree.doc.getMap("nodes").set("made", 1);
    await tree.close();
    const backup = await packBackup(store, { app: "test", made: 1 });
    await app.deleteWorkspace("main");
    expect(ids(app)).not.toContain("main");
    const { restoreFromFile } = await import("@/features/backup/backup");
    await restoreFromFile(new File([backup as Uint8Array<ArrayBuffer>], "b.notemax"));
    const list = await openLocalDoc(store, WORKSPACES_DOC_ID);
    const { readWorkspaces } = await import("@notemax/core");
    expect(readWorkspaces(list.doc).map((w) => w.id)).toContain("main");
    await list.close();
  });

  it("is back on the list before a backup's pages are, so sync does not erase them as they arrive", async () => {
    const app = await openWindow();
    await app.createWorkspace("Work");
    const tree = await openLocalDoc(store, "workspace");
    tree.doc.getMap("nodes").set("made", 1);
    await tree.close();
    const backup = await packBackup(store, { app: "test", made: 1 });
    await app.deleteWorkspace("main");
    const { isRemoved } = await import("@notemax/core");
    const append = store.append;
    const removedWhenPagesCame: boolean[] = [];
    store.append = async (docId, update) => {
      if (docId === "workspace") {
        const list = await openLocalDoc(store, WORKSPACES_DOC_ID);
        removedWhenPagesCame.push(isRemoved(list.doc, "main"));
        await list.close();
      }
      await append(docId, update);
    };
    const { restoreFromFile } = await import("@/features/backup/backup");
    await restoreFromFile(new File([backup as Uint8Array<ArrayBuffer>], "b.notemax"));
    expect(removedWhenPagesCame).toEqual([false]);
  });

  it("really comes back when it stands in for an empty list, so its new pages are not erased later", async () => {
    const app = await openWindow();
    const work = await app.createWorkspace("Work");
    const local = await app.openList();
    removeWorkspace(local.doc, "main");
    removeWorkspace(local.doc, work);
    const { isRemoved } = await import("@notemax/core");
    expect(ids(app)).toEqual(["main"]);
    expect(isRemoved(local.doc, "main")).toBe(false);
  });
});
