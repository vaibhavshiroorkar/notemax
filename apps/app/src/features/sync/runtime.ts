import {
  ROOT,
  STARTER_IDS,
  createNode,
  WORKSPACE_DOC_ID,
  createSyncEngine,
  exportKey,
  importKey,
  newKey,
  openLocalDoc,
  readTree,
  unlockKey,
  type DocStore,
  type SyncEngine,
  type SyncState,
  isHistoryDocId,
  scopedId,
  splitScoped,
  SETTINGS_DOC_ID,
  WORKSPACES_DOC_ID,
  MAIN_WORKSPACE,
  readWorkspaces,
  isRemoved,
  landingWorkspace,
  restoreWorkspace,
  FolderGoneError,
} from "@notemax/core";
import * as Y from "yjs";
import { starterSeeds } from "@/features/editor/welcome";
import { discardDocs } from "@/data/docCache";
import { markTemporary } from "@/features/temporary/temporary";
import { deviceId } from "@/platform/device";
import { WORKSPACES_CHANNEL, docChannelFor, eraseDiskStore, getRawStore, keepOnDisk, memoryOnly, onLocalWrite, otherTabsOpen, setMemoryFill } from "@/platform/platform";
import { workspaceNow } from "@/platform/prefs";
import { beforeQuit, runQuitHooks } from "@/platform/quit";
import { getPref, removePref, setPref } from "@/platform/prefs";
import { createStore } from "@/platform/store";
import { showToast } from "@/ui/toast";
import { accountsEnabled } from "@/features/account/config";
import { recordConflict } from "./conflicts";
import { liveOn, liveState, noteRemoteEdit, startLive, type LiveLink } from "./live";
import { driveRemote, findFolder, findFolderFor, folderHasDocs, readKeyCheck, writeKeyCheck } from "./drive";
import { NeedsSignIn } from "./google";
import { isNetworkFailure } from "./network";
import { messageOf } from "@/ui/format";

// Runs sync in this window: reads what other devices wrote, sends this device's
// edits, and says how it is going. The engine itself is in @notemax/core.

export type SyncView =
  | { state: "off" }
  /** Another browser tab of this app is the one syncing. */
  | { state: "elsewhere" }
  | { state: "idle"; lastSynced: number | null }
  | { state: "syncing"; lastSynced: number | null; done?: number; total?: number }
  | { state: "offline"; lastSynced: number | null }
  | { state: "error"; lastSynced: number | null; message: string; signIn?: boolean };

export const syncView = createStore<SyncView>({ state: "off" });

const PREFS = { on: "syncOn", key: "syncKey", folder: "syncFolder", state: "syncState", lastAt: "syncLastAt" };

/** How far before the last good sync an edit still counts as maybe unsent: edit times are kept to the minute. */
const EDIT_MARGIN_MS = 10 * 60_000;

/**
 * Docs that may hold edits whose mark to send was lost: every workspace's
 * tree, the settings and the list of workspaces, and pages of the open
 * workspace edited since shortly before the last good sync.
 */
async function maybeUnsent(store: DocStore): Promise<string[]> {
  const ids = [SETTINGS_DOC_ID, WORKSPACES_DOC_ID, ...(await store.list()).filter((id) => splitScoped(id).docId === WORKSPACE_DOC_ID)];
  const since = Number(getPref(PREFS.lastAt) ?? 0) - EDIT_MARGIN_MS;
  const local = await openLocalDoc(store, scopedId(workspaceNow(), WORKSPACE_DOC_ID));
  try {
    for (const node of readTree(local.doc).byId.values()) if (node.editedAt > since) ids.push(scopedId(workspaceNow(), node.id));
  } finally {
    await local.close();
  }
  return ids;
}

export const syncIsOn = () => getPref(PREFS.on) === "1" && getPref(PREFS.key) !== null && getPref(PREFS.folder) !== null;

// A device that keeps no pages starts each session with none, so where sync got to is not kept either.
let memoryState: SyncState = { cursor: null, dirty: [] };

function loadState(): SyncState {
  if (memoryOnly) return memoryState;
  try {
    const value = JSON.parse(getPref(PREFS.state) ?? "") as SyncState;
    return {
      cursor: typeof value.cursor === "string" ? value.cursor : null,
      dirty: Array.isArray(value.dirty) ? value.dirty : [],
      waiting: value.waiting && typeof value.waiting === "object" ? value.waiting : {},
      erased: Array.isArray(value.erased) ? value.erased : [],
    };
  } catch {
    return { cursor: null, dirty: [] };
  }
}

function saveState(state: SyncState) {
  if (memoryOnly) memoryState = state;
  else setPref(PREFS.state, JSON.stringify(state));
}

// The pages of a device that keeps none come from Drive before the app opens.
setMemoryFill(async (store) => {
  const fill = createSyncEngine({
    store,
    remote: driveRemote(getPref(PREFS.folder)!, deviceId()),
    key: await importKey(getPref(PREFS.key)!),
    device: deviceId(),
    loadState,
    saveState,
    onRemoteUpdate: () => {},
    onStatus: (status) => syncView.set(status),
    isLater: isVersions,
  });
  await fill.sync();
});

let engine: SyncEngine | null = null;
let stopRunning: (() => void) | null = null;

/**
 * How long after an edit to send it, so a burst of typing is sent once. While
 * the live link is up the edit has already reached the other devices, so Drive
 * can wait a little longer; without it Drive is the only way, so it goes soon.
 */
const sendAfterMs = () => (memoryOnly ? 500 : liveState.get() === "live" ? 1500 : 600);
/**
 * How often to look for other devices' edits while the window is on screen.
 * One small Drive request when nothing changed. A hidden window does not
 * look; it looks again the moment it shows. With the live link up, other
 * devices also say when they wrote, so looking can be rarer.
 */
const pollMs = () => (liveState.get() === "live" ? 10_000 : 5_000);
/** After a nudge, look again a little later too: Drive's list of changes can lag a moment behind a write. */
const POKE_AGAIN_MS = 4_000;
/**
 * Versions hold whole copies of a page, so sending them is slow. They go at
 * most this often, when no edit is waiting, and another device downloads a
 * page's versions only when its History opens.
 */
const LATER_EVERY_MS = 10 * 60_000;

/** A page's version history, which can wait. */
const isVersions = (stored: string) => isHistoryDocId(splitScoped(stored).docId);

async function runEngine(signal: AbortSignal) {
  const key = await importKey(getPref(PREFS.key)!);
  const folder = getPref(PREFS.folder)!;
  // Each workspace's open pages listen on their own channel, under their own ids.
  const channels = new Map<string, BroadcastChannel>();
  const tellOpenPages = (stored: string, update: Uint8Array) => {
    const { workspace, docId } = splitScoped(stored);
    const name = workspace === null ? WORKSPACES_CHANNEL : docChannelFor(workspace);
    let channel = channels.get(name);
    if (!channel) channels.set(name, (channel = new BroadcastChannel(name)));
    channel.postMessage({ docId, update });
    if (workspace === workspaceNow()) noteRemoteEdit(docId);
  };
  // The live link while it is joined. In an object, since it is set from callbacks.
  const link: { live: LiveLink | null } = { live: null };
  // Whether something went to Drive that the live link did not carry, so the other devices should be told.
  const unsent = { live: false, wrote: false };
  const drive = driveRemote(folder, deviceId());
  const remote: typeof drive = {
    ...drive,
    async write(docId, data) {
      await drive.write(docId, data);
      unsent.wrote = true;
    },
    async remove(docId) {
      await drive.remove(docId);
      unsent.wrote = true;
    },
  };
  // The first send needs the list of this device's files; fetch it alongside the first read.
  void drive.listMine?.().catch(() => {});
  // Move any legacy flat files in the Notemax root into their subfolders.
  void drive.organize(signal).catch((err) => console.warn("[notemax] could not organize Drive folder", err));
  const current = createSyncEngine({
    store: await getRawStore(),
    remote,
    key,
    device: deviceId(),
    loadState,
    saveState,
    // Open pages in every window merge it, the way they merge another window's edits.
    onRemoteUpdate: tellOpenPages,
    // A device that keeps no pages has Drive as the only copy of its versions, so they go at once.
    isLater: (stored) => !memoryOnly && isVersions(stored),
    // Open copies in any window stop first, so none of them writes the workspace back.
    onErase: (workspace) => discardDocs(workspace, null),
    // Asked in the workspace it belongs to. Elsewhere both edits are kept all the same.
    onConflict(stored, mine, theirs) {
      const { workspace, docId } = splitScoped(stored);
      if (workspace === workspaceNow())
        void recordConflict(docId, mine, theirs).catch((err) => {
          // Both sides are merged anyway; only the question about them is lost, so say so.
          console.warn("[notemax] could not keep a conflict", docId, err);
          showToast("A page edited on two devices was merged, but its two versions could not be kept to compare");
        });
    },
    onStatus(status) {
      if (status.state === "idle" && status.lastSynced) setPref(PREFS.lastAt, String(status.lastSynced));
      if (status.state === "error") {
        const offline = isNetworkFailure(status.message, navigator.onLine);
        syncView.set(offline ? { state: "offline", lastSynced: status.lastSynced } : { ...status, signIn: status.message === new NeedsSignIn().message });
      } else syncView.set(status);
    },
  });
  engine = current;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let laterTimer: ReturnType<typeof setTimeout> | undefined;
  const sendLater = () => {
    laterTimer = setTimeout(sendLater, LATER_EVERY_MS);
    const urgent = loadState().dirty.some((docId) => !isVersions(docId));
    if (current.hasLater() && !urgent && navigator.onLine) current.sync({ later: true }).catch(() => {});
  };
  laterTimer = setTimeout(sendLater, LATER_EVERY_MS);
  const run = () => {
    clearTimeout(timer);
    timer = undefined;
    current
      .sync()
      .catch((err) => {
        if (err instanceof FolderGoneError) void followFolder(key);
        // Anything else is shown through the status. The next poll or edit tries again.
      })
      .finally(() => {
        // Only edits the live link missed need a nudge: the rest are already there.
        if (unsent.wrote && unsent.live) {
          unsent.live = false;
          link.live?.poke();
        }
        unsent.wrote = false;
      });
  };
  const soon = () => (timer ??= setTimeout(run, sendAfterMs()));
  let pokeAgain: ReturnType<typeof setTimeout> | undefined;
  const onPoke = () => {
    run();
    clearTimeout(pokeAgain);
    pokeAgain = setTimeout(run, POKE_AGAIN_MS);
  };
  const changed = (docId: string) => {
    current.markDirty(docId);
    soon();
  };

  // Live updates while the setting is on. What comes in is kept like a synced
  // edit: in the raw store, so it is not sent back, and merged into open pages.
  const raw = await getRawStore();
  let joining = false;
  const fromLive = (docId: string, update: Uint8Array) => {
    raw
      .append(docId, update)
      .then(() => tellOpenPages(docId, update))
      .catch(() => {});
  };
  const followSetting = () => {
    const want = liveOn.get() && accountsEnabled && !signal.aborted;
    if (want && !link.live && !joining) {
      joining = true;
      startLive(key, deviceId(), fromLive, onPoke)
        .then((joined) => {
          if (liveOn.get() && !signal.aborted) link.live = joined;
          else joined.stop();
        })
        .catch(() => liveState.set("error"))
        .finally(() => (joining = false));
    } else if (!want && link.live) {
      link.live.stop();
      link.live = null;
    }
  };
  followSetting();
  const stopFollowing = liveOn.subscribe(followSetting);
  // Pictures are big and versions only add up; Drive carries those.
  const goesLive = (stored: string) => {
    const { docId } = splitScoped(stored);
    return !docId.startsWith("asset:") && !isHistoryDocId(docId);
  };

  // Every window's saved edits, quick capture included. Edits merged in from
  // other devices go straight to the raw store, so they are never sent back.
  const stopWrites = onLocalWrite(({ docId, update }) => {
    changed(docId);
    const carried = !!update && !!link.live && goesLive(docId) && link.live.send(docId, update);
    if (!carried) unsent.live = true;
  });
  let poll: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    if (document.visibilityState === "visible") run();
    poll = setTimeout(look, pollMs());
  };
  poll = setTimeout(look, pollMs());
  // Hidden, the window may never come back (a phone closes it, a laptop sleeps), so edits go out now.
  const sendWaiting = () => loadState().dirty.length > 0 && run();
  const onWake = () => (document.visibilityState === "visible" ? run() : sendWaiting());
  window.addEventListener("pagehide", sendWaiting);
  // The desktop app waits for this on quit, so versions go too.
  const stopQuitHook = beforeQuit(async () => {
    if (loadState().dirty.length) await current.sync({ later: true });
  });
  // Drive holds the only copy, so closing with edits not yet sent asks first, and sends them meanwhile.
  const onLeave = (event: BeforeUnloadEvent) => {
    if (!memoryOnly || !loadState().dirty.length) return;
    run();
    event.preventDefault();
  };
  window.addEventListener("beforeunload", onLeave);
  window.addEventListener("online", run);
  window.addEventListener("focus", run);
  document.addEventListener("visibilitychange", onWake);
  // A device that keeps pages may have lost marks in a forced close. One that keeps none started empty, so it has nothing to find.
  // Sync at once; finding lost marks lists every file this device sent, which takes longer, so it follows.
  run();
  if (!memoryOnly)
    void maybeUnsent(raw)
      .then((ids) => current.catchUp(ids))
      .then(() => loadState().dirty.length > 0 && run())
      .catch(() => {});

  await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
  stopWrites();
  stopFollowing();
  link.live?.stop();
  clearTimeout(poll);
  clearTimeout(pokeAgain);
  clearTimeout(timer);
  clearTimeout(laterTimer);
  window.removeEventListener("online", run);
  window.removeEventListener("focus", run);
  document.removeEventListener("visibilitychange", onWake);
  window.removeEventListener("beforeunload", onLeave);
  window.removeEventListener("pagehide", sendWaiting);
  stopQuitHook();
  channels.forEach((channel) => channel.close());
  engine = null;
}

/**
 * Downloads a page's versions from other devices, which wait on Drive until
 * someone looks at them. "off" when this window does not sync (sync is off,
 * or another tab holds it), "offline" when the download failed.
 */
export async function fetchHistory(stored: string): Promise<"done" | "offline" | "off"> {
  if (!engine) return "off";
  try {
    await engine.fetch(stored);
    return "done";
  } catch (err) {
    console.warn("[notemax] could not fetch versions", stored, err);
    return "offline";
  }
}

/** Starts sync in this window when it is on. In a browser, only one tab syncs at a time. */
let following = false;

/**
 * The Notemax folder went to the trash, was deleted, or is not under the
 * account signed in now. When another folder opens with this device's key,
 * as after it was moved or its owner changed, sync carries on there and sends
 * everything again, which merges. Otherwise sync stops and says why, instead
 * of sending notes where no other device reads them.
 */
async function followFolder(key: CryptoKey) {
  if (following) return;
  following = true;
  // Stopped first, so nothing runs against the old folder while the new one is looked for.
  stopSync();
  try {
    const found = await findFolderFor(key);
    if (!found) {
      syncView.set({ state: "error", lastSynced: null, message: new FolderGoneError().message });
      return;
    }
    setPref(PREFS.folder, found);
    saveState({ cursor: null, dirty: await (await getRawStore()).list() });
    showToast("Your Notemax folder in Google Drive moved. Sync found it and carries on there.");
    startSync();
  } catch (err) {
    console.warn("[notemax] could not look for the Notemax folder", err);
    if (isNetworkFailure(err, navigator.onLine)) {
      // Drive was not reached, so the folder may only have moved: look again once back online.
      syncView.set({ state: "offline", lastSynced: null });
      lookAgainLater(key);
    } else syncView.set({ state: "error", lastSynced: null, message: messageOf(err) });
  } finally {
    following = false;
  }
}

/** Looks for the folder again at the next sign the network may be back. */
function lookAgainLater(key: CryptoKey) {
  const retry = () => {
    window.removeEventListener("online", retry);
    window.removeEventListener("focus", retry);
    // Skipped when sync was turned off, or turned on again with a new folder, in the meantime.
    if (syncIsOn() && !engine) void followFolder(key);
  };
  window.addEventListener("online", retry);
  window.addEventListener("focus", retry);
}

export function startSync() {
  if (!syncIsOn() || stopRunning) return;
  const controller = new AbortController();
  stopRunning = () => controller.abort();
  const body = () => runEngine(controller.signal);
  // Stopping on purpose aborts the wait; anything else is shown, not left as "another tab is syncing".
  const failed = (err: unknown) => {
    if (!controller.signal.aborted) syncView.set({ state: "error", lastSynced: null, message: messageOf(err) });
  };
  if (navigator.locks) {
    let granted = false;
    const timer = setTimeout(() => {
      if (!granted) syncView.set({ state: "elsewhere" });
    }, 150);
    const locked = async () => {
      granted = true;
      clearTimeout(timer);
      await body();
    };
    // Waits while another tab holds the lock, and takes over when that tab closes.
    void navigator.locks.request("notemax-sync", { signal: controller.signal }, locked).catch(failed);
  } else void body().catch(failed);
}

function stopSync() {
  stopRunning?.();
  stopRunning = null;
  syncView.set({ state: "off" });
}

export function syncNow() {
  void engine?.sync().catch(() => {});
}

/**
 * Stops keeping pages on this device: sends every waiting edit, then erases
 * the pages from disk. The app must reload after. Throws, erasing nothing,
 * when an edit could not be sent.
 */
export async function stopKeepingPages() {
  if (!engine) throw new Error("Sync runs in another Notemax tab or window. Close the others and try again.");
  // Another tab could save to the disk after it is erased, leaving text behind and edits unsent.
  if (await otherTabsOpen()) throw new Error("Notemax is open in another tab or window. Close the others and try again.");
  // The last keystrokes on disk first, so the sync below sends them.
  await runQuitHooks({ withLast: false });
  await engine.sync();
  if (loadState().dirty.length) throw new Error("Some edits could not be sent to Drive yet, so nothing was erased. Check the connection and try again.");
  stopSync();
  // Set first: if erasing stops part way, the next start still takes the pages from Drive.
  setPref("keepLocal", "0");
  await eraseDiskStore();
}

/** Starts keeping pages on this device again: copies them from memory to disk, with what is still unsent. The app must reload after. */
export async function keepPagesHere() {
  await keepOnDisk();
  const unsent = memoryState.dirty;
  let saved: SyncState = { cursor: null, dirty: [] };
  try {
    saved = { ...saved, ...(JSON.parse(getPref(PREFS.state) ?? "{}") as Partial<SyncState>) };
  } catch {
    // Starting over from no cursor reads Drive again, which only costs time.
  }
  setPref(PREFS.state, JSON.stringify({ cursor: saved.cursor ?? null, dirty: [...new Set([...(saved.dirty ?? []), ...unsent])] } satisfies SyncState));
  setPref("keepLocal", "1");
}

/** What the folder in Drive looks like, so Settings can ask for the right thing. */
export async function folderState(): Promise<{ folder: string | null; hasPassphrase: boolean }> {
  const folder = await findFolder(false);
  return { folder, hasPassphrase: folder ? (await readKeyCheck(folder)) !== null : false };
}

// A new workspace's Journal starts with today's entry, whose id comes from the day.
const isStarter = (id: string) => STARTER_IDS.has(id) || /^day-\d{4}-\d{2}-\d{2}$/.test(id);

/**
 * True when this device has only the pages a new workspace starts with, so
 * replacing them with an account's pages loses nothing but what
 * writtenStarter keeps. Exported for the browser checks.
 */
export async function onlyStarter(): Promise<boolean> {
  const store = await getRawStore();
  // Taking the notes from Drive clears the whole store, so every workspace
  // counts, not just the main one. One the user made, even empty, means merging instead.
  const list = await openLocalDoc(store, WORKSPACES_DOC_ID);
  try {
    if (readWorkspaces(list.doc).some((info) => info.id !== MAIN_WORKSPACE)) return false;
  } finally {
    await list.close();
  }
  for (const docId of await store.list()) {
    if (splitScoped(docId).docId !== WORKSPACE_DOC_ID) continue;
    const local = await openLocalDoc(store, docId);
    try {
      const tree = readTree(local.doc);
      if (![...tree.byId.keys()].every(isStarter) || tree.trash.length > 0) return false;
    } finally {
      await local.close();
    }
  }
  return true;
}

const plainText = (html: string) => (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").replace(/\s+/g, "");

interface Written {
  title: string;
  kind: "note" | "board";
  updates: Uint8Array[];
}

/**
 * The starter pages someone wrote or drew in, so taking the notes from Drive
 * does not throw that away. A page that still says what it came with is left out.
 */
export async function writtenStarter(store: DocStore): Promise<Written[]> {
  const local = await openLocalDoc(store, WORKSPACE_DOC_ID);
  const tree = readTree(local.doc);
  await local.close();
  const out: Written[] = [];
  for (const id of tree.byId.keys()) {
    if (!isStarter(id)) continue;
    const node = tree.byId.get(id);
    if (!node || node.kind === "folder") continue;
    const { updates } = await store.load(id);
    if (!updates.length) continue;
    const body = new Y.Doc();
    updates.forEach((update) => Y.applyUpdate(body, update));
    // Boards keep their drawing in an "elements" map; everything else is text.
    const written =
      node.kind === "board"
        ? body.getMap("elements").size > 0
        : ((text) => !!text && !starterSeeds(id).some((seed) => plainText(seed) === text))(plainText(body.getXmlFragment("content").toString()));
    body.destroy();
    if (written) out.push({ title: node.title || "Untitled", kind: node.kind === "board" ? "board" : "note", updates });
  }
  return out;
}

/** Puts the first workspace back on this device's list. True when it was deleted. */
async function relistMain(store: DocStore): Promise<boolean> {
  const list = await openLocalDoc(store, WORKSPACES_DOC_ID);
  const removed = isRemoved(list.doc, MAIN_WORKSPACE);
  restoreWorkspace(list.doc, MAIN_WORKSPACE);
  await list.close();
  return removed;
}

/**
 * Whether this device has pages in the first workspace. Deleting it here
 * erases them, so any that are left count, even when a sync that stopped part
 * way already brought word that the other devices deleted theirs.
 */
async function usesMain(store: DocStore): Promise<boolean> {
  const tree = await openLocalDoc(store, WORKSPACE_DOC_ID);
  const pages = readTree(tree.doc).byId.size;
  await tree.close();
  return pages > 0;
}

/**
 * Turns sync on with a passphrase: the existing one for a folder that has one,
 * or a new one. Returns "reload" when this device took the notes from Drive in
 * place of its own empty start, and the app should start over to show them.
 */
export async function turnOnSync(passphrase: string): Promise<"started" | "reload"> {
  const folder = (await findFolder(true))!;
  const check = await readKeyCheck(folder);
  let key: CryptoKey;
  if (check) {
    const unlocked = await unlockKey(passphrase, check);
    if (!unlocked) throw new Error("That passphrase does not match the one your other devices use.");
    key = unlocked;
  } else {
    const made = await newKey(passphrase);
    await writeKeyCheck(folder, made.check);
    key = made.key;
  }

  setPref(PREFS.key, await exportKey(key));
  setPref(PREFS.folder, folder);
  setPref(PREFS.state, JSON.stringify({ cursor: null, dirty: [] } satisfies SyncState));

  // A new device: take the notes from Drive instead of merging in a second set of starter pages.
  const joining = await folderHasDocs(folder, deviceId());
  const adopt = joining && (await onlyStarter());
  const store = await getRawStore();
  // The first workspace has the same id everywhere. Deleting this device's own
  // must not erase the one the other devices keep in Drive.
  if (joining) await relistMain(store);
  const written = adopt ? await writtenStarter(store) : [];
  const mainInUse = !adopt && (await usesMain(store));
  if (adopt) {
    for (const docId of await store.list()) await store.remove(docId);
  }
  let brought = false;
  const first = createSyncEngine({
    store,
    remote: driveRemote(folder, deviceId()),
    key,
    device: deviceId(),
    loadState,
    saveState,
    // The open window does not hear these. When any came, it reloads to show them,
    // or it keeps showing the notes as they were before, as if nothing synced.
    onRemoteUpdate: () => {
      brought = true;
    },
    onStatus: (status) => syncView.set(status),
    isLater: isVersions,
    // No onErase: what this device brings is looked after below, before anything may erase it.
  });
  if (!adopt) await first.markAllDirty();
  // Deleted on the other devices, but this one brings notes of its own in it, which would be erased.
  let relisted = false;
  try {
    await first.sync();
  } finally {
    if (mainInUse) relisted = await relistMain(store);
  }
  if (relisted) {
    first.markDirty(WORKSPACES_DOC_ID);
    await first.sync();
  }
  if (written.length) {
    const list = await openLocalDoc(store, WORKSPACES_DOC_ID);
    const target = landingWorkspace(list.doc);
    await list.close();
    first.markDirty(WORKSPACES_DOC_ID);
    // Each kept as a temporary page of its own beside the notes from Drive.
    const treeId = scopedId(target, WORKSPACE_DOC_ID);
    const local = await openLocalDoc(store, treeId);
    try {
      for (const page of written) {
        const id = crypto.randomUUID();
        const stored = scopedId(target, id);
        await store.append(stored, Y.mergeUpdates(page.updates));
        createNode(local.doc, page.kind, ROOT, `${page.title} (from this browser)`, id);
        markTemporary(local.doc, [id]);
        first.markDirty(stored);
      }
    } finally {
      await local.close();
    }
    first.markDirty(treeId);
    await first.sync();
  }
  setPref(PREFS.on, "1");
  if (adopt || brought) return "reload";
  startSync();
  return "started";
}

/** Stops syncing on this device. Its notes stay; the files in Drive stay for other devices. */
export async function turnOffSync() {
  // Pages held only in memory need a place to stay once Drive no longer brings them.
  if (memoryOnly) await keepPagesHere();
  stopSync();
  for (const key of [PREFS.on, PREFS.key, PREFS.folder, PREFS.state]) removePref(key);
}
