import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  ROOT,
  addWorkspace,
  createMemoryStore,
  createNode,
  isRemoved,
  newKey,
  openLocalDoc,
  readTree,
  removeWorkspace,
  scopedId,
  seal,
  type DocStore,
  type KeyCheck,
  type RemoteEntry,
  type SyncRemote,
} from "@notemax/core";
import * as Y from "yjs";

// Joining the notes in Drive when the first workspace was deleted on one side.
// It has the same id on every device, so one device's could erase another's.

const PASSPHRASE = "correct horse";

let store: DocStore;
vi.mock("@/platform/platform", async (original) => ({
  ...(await original<typeof import("@/platform/platform")>()),
  getRawStore: async () => store,
  getSharedStore: async () => store,
}));

/** The Notemax folder, in memory. */
const files = new Map<string, { docId: string; device: string; data: Uint8Array }>();
let check: KeyCheck;
let failWrites = 0;
vi.mock("@/features/sync/drive", () => ({
  findFolder: async () => "folder",
  findFolderFor: async () => "folder",
  readKeyCheck: async () => check,
  writeKeyCheck: async () => {},
  folderHasDocs: async (_folder: string, device: string) => [...files.values()].some((file) => file.device !== device),
  driveRemote: (_folder: string, device: string): SyncRemote => ({
    changes: async () => ({ entries: [...files].map(([ref, file]): RemoteEntry => ({ ref, docId: file.docId, device: file.device })), cursor: "1" }),
    read: async (ref) => files.get(ref)!.data,
    write: async (docId, data) => {
      if (failWrites > 0) {
        failWrites--;
        throw new Error("network down");
      }
      files.set(`${docId}@${device}`, { docId, device, data });
    },
    remove: async (docId) => void files.delete(`${docId}@${device}`),
    listMine: async () => [...files.values()].filter((file) => file.device === device).map((file) => file.docId),
  }),
}));

let key: CryptoKey;

async function edit(docId: string, change: (doc: Y.Doc) => void) {
  const local = await openLocalDoc(store, docId);
  change(local.doc);
  await local.close();
}

/** Puts a doc in the folder as another device's. */
async function fromPhone(docId: string, change: (doc: Y.Doc) => void) {
  const doc = new Y.Doc();
  change(doc);
  files.set(`${docId}@phone`, { docId, device: "phone", data: await seal(key, Y.encodeStateAsUpdate(doc)) });
}

const mainIsRemoved = async () => {
  const local = await openLocalDoc(store, "workspaces");
  const removed = isRemoved(local.doc, "main");
  await local.close();
  return removed;
};
const titles = async (workspace: string) => {
  const local = await openLocalDoc(store, scopedId(workspace, "workspace"));
  const found = [...readTree(local.doc).byId.values()].map((node) => node.title);
  await local.close();
  return found;
};

beforeEach(async () => {
  vi.resetModules();
  localStorage.clear();
  files.clear();
  failWrites = 0;
  store = createMemoryStore();
  ({ key, check } = await newKey(PASSPHRASE, 1000));
});

describe("turning sync on", () => {
  it("keeps this device's first workspace when the others deleted theirs, even after a failed try", async () => {
    await edit("workspace", (doc) => createNode(doc, "note", ROOT, "Written here"));
    await fromPhone("workspaces", (doc) => {
      addWorkspace(doc, "Work", "", "work");
      removeWorkspace(doc, "main");
    });
    const { turnOnSync } = await import("@/features/sync/runtime");
    failWrites = 100;
    await expect(turnOnSync(PASSPHRASE)).rejects.toThrow("network down");
    failWrites = 0;
    await turnOnSync(PASSPHRASE);
    expect(await mainIsRemoved()).toBe(false);
    expect(await titles("main")).toContain("Written here");
  });

  it("does not delete the first workspace in Drive because this device deleted its own", async () => {
    await edit("workspaces", (doc) => {
      addWorkspace(doc, "Mine", "", "mine");
      removeWorkspace(doc, "main");
    });
    await edit(scopedId("mine", "workspace"), (doc) => createNode(doc, "note", ROOT, "Written here"));
    await fromPhone("workspace", (doc) => createNode(doc, "note", ROOT, "On the phone"));
    const { turnOnSync } = await import("@/features/sync/runtime");
    await turnOnSync(PASSPHRASE);
    expect(await mainIsRemoved()).toBe(false);
    expect(await titles("main")).toContain("On the phone");
    expect(await titles("mine")).toContain("Written here");
  });
});
