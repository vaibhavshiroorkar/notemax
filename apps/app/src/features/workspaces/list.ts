import {
  MAIN_WORKSPACE,
  WORKSPACES_DOC_ID,
  WORKSPACE_DOC_ID,
  addWorkspace,
  assetDocId,
  isRemoved,
  moveWorkspace,
  openLocalDoc,
  readTree,
  readWorkspaces,
  removeWorkspace,
  restoreWorkspace,
  renameWorkspace,
  scopedId,
  setWorkspaceColor,
  splitScoped,
  type LocalDoc,
  type WorkspaceInfo,
} from "@notemax/core";
import { discardDocs } from "@/data/docCache";
import { WORKSPACES_CHANNEL, getRawStore, getSharedStore } from "@/platform/platform";
import { setWorkspace, workspaceNow } from "@/platform/prefs";
import { createStore } from "@/platform/store";
import { fontFile } from "@/ui/appearance";

/** Every workspace, kept current as the list changes here or on another device. */
export const workspaceList = createStore<WorkspaceInfo[]>([]);

/** Colors to tell workspaces apart, readable on light and dark. */
export const WORKSPACE_COLORS = ["", "#e03131", "#e8590c", "#f08c00", "#2f9e44", "#1c7ed6", "#9c36b5", "#d6336c", "#868e96"];

export const nameOf = (workspace: WorkspaceInfo) => workspace.name || (workspace.id === MAIN_WORKSPACE ? "My notes" : "Untitled workspace");

let opened: Promise<LocalDoc> | null = null;

/** Opens the list once for this window. */
export function openList(): Promise<LocalDoc> {
  opened ??= getSharedStore()
    .then((store) => openLocalDoc(store, WORKSPACES_DOC_ID, { broadcast: WORKSPACES_CHANNEL }))
    .then((local) => {
      const refresh = () => {
        const list = readWorkspaces(local.doc);
        workspaceList.set(list);
        // Standing in for an empty list, it is in use again. Left marked, its new pages would be erased once another workspace came.
        if (list.length === 1 && isRemoved(local.doc, list[0].id)) restoreWorkspace(local.doc, list[0].id);
        // Another window or device deleted the one shown here. One that is only
        // missing stays: a device that keeps no pages starts with an empty list.
        const shown = workspaceNow();
        if (isRemoved(local.doc, shown) && !list.some((w) => w.id === shown)) switchTo(list[0].id);
      };
      refresh();
      local.doc.on("update", refresh);
      return local;
    });
  return opened;
}

const change = async (edit: (doc: LocalDoc["doc"]) => void) => {
  const local = await openList();
  edit(local.doc);
  await local.flush();
};

/**
 * Shows another workspace in the sidebar, at once. Open tabs stay open,
 * whichever workspace their pages are in.
 */
export function switchTo(id: string) {
  setWorkspace(id);
}

export async function createWorkspace(name: string, color = ""): Promise<string> {
  let id = "";
  await change((doc) => (id = addWorkspace(doc, name, color)));
  return id;
}

export const rename = (id: string, name: string) => change((doc) => renameWorkspace(doc, id, name));
export const recolor = (id: string, color: string) => change((doc) => setWorkspaceColor(doc, id, color));
export const move = (id: string, index: number) => change((doc) => moveWorkspace(doc, id, index));

/** Shows another workspace in place of this one. The only one makes way for a new, empty one. */
export async function stepAside(id: string) {
  await openList();
  const other = workspaceList.get().find((w) => w.id !== id)?.id ?? (await createWorkspace("My notes"));
  if (workspaceNow() === id) switchTo(other);
}

/** Erases a workspace and every page in it, here and, through sync, on other devices. */
export async function deleteWorkspace(id: string) {
  await stepAside(id);
  // Open copies in any window stop first, so none of them writes the workspace back.
  discardDocs(id, null);
  const store = await getSharedStore();
  // The loaded font file has a plain id, like the first workspace's pictures, but every workspace uses it.
  const font = fontFile.get();
  const keep = font && assetDocId(font.asset);
  for (const stored of await store.list()) if (splitScoped(stored).workspace === id && stored !== keep) await store.remove(stored);
  await change((doc) => removeWorkspace(doc, id));
}

/** How many pages a workspace has, read without opening it. */
export async function pageCount(id: string): Promise<number> {
  const local = await openLocalDoc(await getRawStore(), scopedId(id, WORKSPACE_DOC_ID));
  try {
    return readTree(local.doc).visible.size;
  } finally {
    await local.close();
  }
}
