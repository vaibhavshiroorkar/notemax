import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { addWorkspace, assetDocId, createMemoryStore, createSqlStore, createSyncEngine, newKey, openIdbStore, openLocalDoc, removeWorkspace, restoreWorkspace, saveAsset, scopedStore, unlockKey, type DocStore, type RemoteEntry, type SyncRemote, type SyncState, type SyncStatus } from "../src";
import { memorySqlDatabase } from "./node-sqlite";

// Few rounds, so the tests run fast. The app uses the real number.
const ROUNDS = 1000;

/** A shared folder in memory, standing in for Google Drive. */
class FakeDrive {
  files = new Map<string, { data: Uint8Array; seq: number; docId: string; device: string }>();
  seq = 0;
  failReads = 0;
  /** Each read and write waits this long, like a slow network. */
  delayMs = 0;
  /** Called inside each write, before it lands. */
  duringWrite: ((docId: string) => Promise<void>) | null = null;
  inFlight = 0;
  maxInFlight = 0;
  /** While set, reading the list of changes waits for it. */
  holdChanges: Promise<void> | null = null;
  failChanges = 0;

  private async slow<T>(work: () => Promise<T> | T): Promise<T> {
    this.inFlight++;
    this.maxInFlight = Math.max(this.maxInFlight, this.inFlight);
    try {
      if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
      return await work();
    } finally {
      this.inFlight--;
    }
  }

  as(device: string): SyncRemote {
    return {
      changes: async (cursor) => {
        await this.holdChanges;
        if (this.failChanges > 0) {
          this.failChanges--;
          throw new Error("list failed");
        }
        const since = cursor === null ? 0 : Number(cursor);
        const entries: RemoteEntry[] = [...this.files.entries()].filter(([, f]) => f.seq > since).map(([ref, f]) => ({ ref, docId: f.docId, device: f.device }));
        return { entries, cursor: String(this.seq) };
      },
      read: (ref) =>
        this.slow(() => {
          if (this.failReads > 0) {
            this.failReads--;
            throw new Error("network down");
          }
          return this.files.get(ref)!.data;
        }),
      write: (docId, data) =>
        this.slow(async () => {
          await this.duringWrite?.(docId);
          this.files.set(`${docId}@${device}`, { data, seq: ++this.seq, docId, device });
        }),
      remove: async (docId) => {
        this.files.delete(`${docId}@${device}`);
      },
      listMine: async () => [...this.files.values()].filter((f) => f.device === device).map((f) => f.docId),
    };
  }
}

const isLater = (docId: string) => docId.startsWith("history:");

async function device(name: string, drive: FakeDrive, key: CryptoKey, store: DocStore, start: SyncState = { cursor: null, dirty: [] }, later: (docId: string) => boolean = isLater, erases = true) {
  let state: SyncState = start;
  const received: string[] = [];
  const updates: Uint8Array[] = [];
  const statuses: SyncStatus[] = [];
  const conflicts: { docId: string; mine: Uint8Array; theirs: Uint8Array }[] = [];
  const erased: string[] = [];
  const engine = createSyncEngine({
    store,
    remote: drive.as(name),
    key,
    device: name,
    loadState: () => state,
    saveState: (next) => (state = next),
    onRemoteUpdate: (docId, update) => {
      received.push(docId);
      updates.push(update);
    },
    onStatus: (status) => statuses.push(status),
    onConflict: (docId, mine, theirs) => conflicts.push({ docId, mine, theirs }),
    isLater: later,
    onErase: erases ? (workspace) => erased.push(workspace) : undefined,
  });
  /** Types into a note the way the app does: through a local doc that saves to the store. */
  const type = async (docId: string, text: string) => {
    const local = await openLocalDoc(store, docId, { batchMs: 0 });
    local.doc.getText("body").insert(local.doc.getText("body").length, text);
    await local.close();
    engine.markDirty(docId);
  };
  const read = async (docId: string) => {
    const local = await openLocalDoc(store, docId);
    const text = local.doc.getText("body").toString();
    await local.close();
    return text;
  };
  /** Changes the list of workspaces, as the app does. */
  const list = async (edit: (doc: Y.Doc) => void) => {
    const local = await openLocalDoc(store, "workspaces", { batchMs: 0 });
    edit(local.doc);
    await local.close();
    engine.markDirty("workspaces");
  };
  return { engine, type, read, list, erased, received, updates, statuses, conflicts, store, state: () => state };
}

describe.each([
  ["IndexedDB", (name: string) => openIdbStore(`sync-${name}-${Math.random()}`)],
  ["SQLite", async () => createSqlStore(memorySqlDatabase())],
  ["memory", async () => createMemoryStore()],
])("sync with %s", (_name, freshStore) => {
  const setup = async () => {
    const drive = new FakeDrive();
    const { key } = await newKey("correct horse", ROUNDS);
    const a = await device("laptop", drive, key, await freshStore("a"));
    const b = await device("phone", drive, key, await freshStore("b"));
    return { drive, key, a, b };
  };

  it("sends an edit whose mark was lost, once it catches up", async () => {
    const { drive, a, b } = await setup();
    // Written to the store, but the app closed before marking it to send.
    const local = await openLocalDoc(a.store, "note-1", { batchMs: 0 });
    local.doc.getText("body").insert(0, "typed just before a crash");
    await local.close();
    await a.engine.sync();
    expect(drive.files.size).toBe(0);
    await a.engine.catchUp();
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.read("note-1")).toBe("typed just before a crash");
  });

  it("catching up marks only what was never sent, plus what it is told", async () => {
    const { a } = await setup();
    await a.type("sent", "one");
    await a.engine.sync();
    const local = await openLocalDoc(a.store, "unsent", { batchMs: 0 });
    local.doc.getText("body").insert(0, "two");
    await local.close();
    await a.engine.catchUp(["recent"]);
    expect(a.state().dirty.sort()).toEqual(["recent", "unsent"]);
  });

  it("brings a note written on one device to another", async () => {
    const { a, b } = await setup();
    await a.type("note-1", "Hello from the laptop.");
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.read("note-1")).toBe("Hello from the laptop.");
    expect(b.received).toEqual(["note-1"]);
  });

  it("keeps both devices' text when both edited the same note offline", async () => {
    const { a, b } = await setup();
    await a.type("note-1", "Start. ");
    await a.engine.sync();
    await b.engine.sync();
    // Both offline now, each adding a line.
    await a.type("note-1", "Laptop line. ");
    await b.type("note-1", "Phone line. ");
    await a.engine.sync();
    await b.engine.sync();
    await a.engine.sync();
    const onA = await a.read("note-1");
    const onB = await b.read("note-1");
    expect(onA).toBe(onB);
    expect(onA).toContain("Laptop line.");
    expect(onA).toContain("Phone line.");
    expect(onA.startsWith("Start. ")).toBe(true);
  });

  it("asks about a note both devices edited before syncing, with each side as it was", async () => {
    const { a, b } = await setup();
    await a.type("note-1", "Start. ");
    await a.type("note-2", "Only the laptop. ");
    await a.engine.sync();
    await b.engine.sync();
    await a.type("note-1", "Laptop line. ");
    await a.type("note-2", "Still only the laptop. ");
    await b.type("note-1", "Phone line. ");
    await a.engine.sync();
    // The phone still has its line unsent when the laptop's arrives.
    await b.engine.sync();
    await a.engine.sync();

    expect(a.conflicts).toEqual([]);
    expect(b.conflicts.map((c) => c.docId)).toEqual(["note-1"]);
    const text = (update: Uint8Array) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, update);
      return doc.getText("body").toString();
    };
    expect(text(b.conflicts[0].mine)).toBe("Start. Phone line. ");
    expect(text(b.conflicts[0].theirs)).toBe("Start. Laptop line. ");
    // Nothing is lost while the question waits.
    expect(await b.read("note-1")).toContain("Laptop line.");
    expect(await b.read("note-1")).toContain("Phone line.");
  });

  it("never writes another device's file", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-1", "One.");
    await a.engine.sync();
    await b.engine.sync();
    await b.type("note-1", " Two.");
    await b.engine.sync();
    expect([...drive.files.keys()].sort()).toEqual(["note-1@laptop", "note-1@phone"]);
  });

  it("sends nothing back after only receiving", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-1", "One.");
    await a.engine.sync();
    const before = drive.seq;
    await b.engine.sync();
    await b.engine.sync();
    expect(drive.seq).toBe(before);
    expect(b.state().dirty).toEqual([]);
  });

  it("stores only sealed bytes in the shared folder", async () => {
    const { drive, a } = await setup();
    await a.type("note-1", "A secret plan for the heron.");
    await a.engine.sync();
    const stored = new TextDecoder("latin1").decode(drive.files.get("note-1@laptop")!.data);
    expect(stored).not.toContain("heron");
  });

  it("cannot read the files with the wrong passphrase, and says so", async () => {
    const { drive, key, a } = await setup();
    await a.type("note-1", "Hello.");
    await a.engine.sync();
    const { key: wrong } = await newKey("wrong horse", ROUNDS);
    expect(wrong).not.toBe(key);
    const intruder = await device("intruder", drive, wrong, await freshStore("c"));
    await expect(intruder.engine.sync()).rejects.toThrow();
    expect(intruder.engine.status().state).toBe("error");
    expect(intruder.state().cursor).toBeNull();
  });

  it("reads everything again after a failure part way, and loses nothing", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-1", "First.");
    await a.type("note-2", "Second.");
    await a.engine.sync();
    drive.failReads = 1;
    await expect(b.engine.sync()).rejects.toThrow("network down");
    await b.engine.sync();
    expect(await b.read("note-1")).toBe("First.");
    expect(await b.read("note-2")).toBe("Second.");
  });

  it("sends every local doc once sync is turned on", async () => {
    const { drive, a } = await setup();
    const store = await freshStore("d");
    const local = await openLocalDoc(store, "old-note", { batchMs: 0 });
    local.doc.getText("body").insert(0, "Written before sync.");
    await local.close();
    const late = await device("desktop", drive, (await newKey("x", ROUNDS)).key, store);
    await late.engine.markAllDirty();
    await late.engine.sync();
    expect(drive.files.has("old-note@desktop")).toBe(true);
    // The other device cannot read it: it was sealed with another passphrase.
    await expect(a.engine.sync()).rejects.toThrow();
  });

  it("sends and reads several files at once, but not too many", async () => {
    const { drive, a, b } = await setup();
    drive.delayMs = 5;
    for (let i = 0; i < 20; i++) await a.type(`note-${i}`, `Note ${i}`);
    await a.engine.sync();
    expect(drive.maxInFlight).toBeGreaterThan(1);
    expect(drive.maxInFlight).toBeLessThanOrEqual(10);
    drive.maxInFlight = 0;
    await b.engine.sync();
    expect(drive.maxInFlight).toBeGreaterThan(1);
    expect(drive.maxInFlight).toBeLessThanOrEqual(10);
    for (let i = 0; i < 20; i++) expect(await b.read(`note-${i}`)).toBe(`Note ${i}`);
    expect(a.state().dirty).toEqual([]);
  });

  it("sends an edit while the read is still waiting, so a slow read does not hold it back", async () => {
    const { drive, a } = await setup();
    await a.type("note-1", "First.");
    await a.engine.sync();
    await a.type("note-1", " Second.");
    let release = () => {};
    drive.holdChanges = new Promise((resolve) => (release = resolve));
    const before = drive.seq;
    const run = a.engine.sync();
    for (let i = 0; i < 100 && drive.seq === before; i++) await new Promise((r) => setTimeout(r, 5));
    expect(drive.seq).toBeGreaterThan(before);
    release();
    await run;
    expect(a.state().dirty).toEqual([]);
  });

  it("still sends when reading fails, and reads next time", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-1", "One.");
    await a.engine.sync();
    await b.engine.sync();
    await a.type("note-2", "Two.");
    await a.engine.sync();
    await b.type("note-3", "Three.");
    drive.failChanges = 1;
    await expect(b.engine.sync()).rejects.toThrow("list failed");
    expect(drive.files.has("note-3@phone")).toBe(true);
    expect(b.state().dirty).toEqual([]);
    await b.engine.sync();
    expect(await b.read("note-2")).toBe("Two.");
  });

  it("keeps to the limit with reading and sending at once", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-0", "Start.");
    await a.engine.sync();
    await b.engine.sync();
    drive.delayMs = 5;
    for (let i = 1; i < 20; i++) await a.type(`note-${i}`, `From the laptop ${i}`);
    await a.engine.sync();
    for (let i = 20; i < 40; i++) await b.type(`note-${i}`, `From the phone ${i}`);
    drive.maxInFlight = 0;
    await b.engine.sync();
    expect(drive.maxInFlight).toBeGreaterThan(1);
    expect(drive.maxInFlight).toBeLessThanOrEqual(10);
    expect(await b.read("note-19")).toBe("From the laptop 19");
    expect(drive.files.has("note-39@phone")).toBe(true);
  });

  it("counts the files as they go, so a long first sync shows it is moving", async () => {
    const { a, b } = await setup();
    for (let i = 0; i < 12; i++) await a.type(`note-${i}`, `Note ${i}`);
    await a.engine.sync();
    await b.engine.sync();
    for (const side of [a, b]) {
      const counts = side.statuses.flatMap((s) => (s.state === "syncing" && s.total ? [`${s.done}/${s.total}`] : []));
      expect(counts[0]).toBe("0/12");
      expect(counts.at(-1)).toBe("12/12");
      expect(counts).toHaveLength(13);
    }
    expect(a.statuses.at(-1)?.state).toBe("idle");
  });

  it("keeps an edit made while its note was being sent, and sends it next time", async () => {
    const { drive, a, b } = await setup();
    await a.type("note-1", "First.");
    drive.duringWrite = async () => {
      drive.duringWrite = null;
      await a.type("note-1", " Second.");
    };
    await a.engine.sync();
    expect(a.state().dirty).toEqual(["note-1"]);
    await a.engine.sync();
    await b.engine.sync();
    expect(await b.read("note-1")).toBe("First. Second.");
  });

  it("merges one note's files from two devices into a third", async () => {
    const { drive, key, a, b } = await setup();
    const c = await device("tablet", drive, key, await freshStore("c"));
    drive.delayMs = 3;
    await a.type("note-1", "From the laptop.");
    await b.type("note-1", "From the phone.");
    await a.engine.sync();
    await b.engine.sync();
    await c.engine.sync();
    const text = await c.read("note-1");
    expect(text).toContain("From the laptop.");
    expect(text).toContain("From the phone.");
  });

  it("reads back its own files when it starts from nothing, and does not overwrite them empty", async () => {
    const { drive, key, a } = await setup();
    await a.type("note-1", "Only this device wrote this.");
    await a.engine.sync();
    // The same device starts again with an empty store, as one that keeps no pages does each session.
    const again = await device("laptop", drive, key, await freshStore("a2"));
    await again.engine.sync();
    expect(await again.read("note-1")).toBe("Only this device wrote this.");
    await again.type("note-1", " And more.");
    await again.engine.sync();
    const third = await device("phone", drive, key, await freshStore("p"));
    await third.engine.sync();
    expect(await third.read("note-1")).toBe("Only this device wrote this. And more.");
    expect(again.conflicts).toEqual([]);
  });

  it("removes this device's file when the doc is gone", async () => {
    const { drive, a } = await setup();
    await a.type("note-1", "Bye.");
    await a.engine.sync();
    expect(drive.files.has("note-1@laptop")).toBe(true);
    await a.store.remove("note-1");
    a.engine.markDirty("note-1");
    await a.engine.sync();
    expect(drive.files.has("note-1@laptop")).toBe(false);
  });

  it("hands each incoming update to the app, so an open note can merge it", async () => {
    const { a, b } = await setup();
    await a.type("note-1", "Live.");
    await a.engine.sync();
    await b.engine.sync();
    const open = new Y.Doc();
    b.updates.forEach((update) => Y.applyUpdate(open, update));
    expect(open.getText("body").toString()).toBe("Live.");
  });

  it("does not send versions on an ordinary run, and sends them on a later run", async () => {
    const { drive, a } = await setup();
    await a.type("note", "text");
    await a.type("history:note", "v1");
    await a.engine.sync();
    expect([...drive.files.keys()]).toEqual(["note@laptop"]);
    await a.engine.sync({ later: true });
    expect([...drive.files.keys()].sort()).toEqual(["history:note@laptop", "note@laptop"]);
    expect(a.state().dirty).toEqual([]);
  });

  it("does not download versions until asked", async () => {
    const { a, b } = await setup();
    await a.type("note", "text");
    await a.type("history:note", "v1");
    await a.engine.sync({ later: true });
    await b.engine.sync();
    expect(await b.read("note")).toBe("text");
    expect((await b.store.load("history:note")).updates).toEqual([]);
    expect(b.state().waiting?.["history:note"]).toHaveLength(1);
    expect(await b.engine.fetch("history:note")).toBe(true);
    expect(await b.read("history:note")).toBe("v1");
    expect(b.received).toContain("history:note");
    expect(await b.engine.fetch("history:note")).toBe(false);
  });

  it("does not download versions on a first sync from nothing, even its own", async () => {
    const { drive, key, a } = await setup();
    await a.type("note", "text");
    await a.type("history:note", "v1");
    await a.engine.sync({ later: true });
    // The same device after a reinstall: an empty store and no cursor.
    const again = await device("laptop", drive, key, await freshStore("again"));
    await again.engine.sync();
    expect(await again.read("note")).toBe("text");
    expect((await again.store.load("history:note")).updates).toEqual([]);
    expect(await again.engine.fetch("history:note")).toBe(true);
    expect(await again.read("history:note")).toBe("v1");
  });

  it("keeps its own older versions when it sends new ones", async () => {
    const { drive, key, a } = await setup();
    await a.type("history:note", "v1 ");
    await a.engine.sync({ later: true });
    const again = await device("laptop", drive, key, await freshStore("again"));
    await again.engine.sync();
    await again.type("history:note", "v2");
    await again.engine.sync({ later: true });
    const third = await device("tablet", drive, key, await freshStore("third"));
    await third.engine.sync();
    await third.engine.fetch("history:note");
    const text = await third.read("history:note");
    expect(text).toContain("v1");
    expect(text).toContain("v2");
  });

  it("keeps its own older versions when an engine that sends them at once takes over", async () => {
    // A device that keeps no pages: it starts empty, fills without versions, then sends them as urgent.
    const { drive, key, a } = await setup();
    await a.type("history:note", "v1 ");
    await a.engine.sync({ later: true });
    const fill = await device("laptop", drive, key, await freshStore("fill"));
    await fill.engine.sync();
    const urgent = await device("laptop", drive, key, fill.store, fill.state(), () => false);
    await urgent.type("history:note", "v2");
    await urgent.engine.sync();
    const third = await device("tablet", drive, key, await freshStore("third"));
    await third.engine.sync();
    await third.engine.fetch("history:note");
    const text = await third.read("history:note");
    expect(text).toContain("v1");
    expect(text).toContain("v2");
  });

  it("says synced when only versions wait", async () => {
    const { a } = await setup();
    await a.type("history:note", "v1");
    await a.engine.sync();
    expect(a.engine.status().state).toBe("idle");
    expect(a.engine.hasLater()).toBe(true);
    expect(a.statuses.some((s) => s.state === "syncing" && (s.total ?? 0) > 0)).toBe(false);
  });

  it("keeps versions to send after a restart", async () => {
    const { drive, key, a } = await setup();
    await a.type("history:note", "v1");
    const restarted = await device("laptop", drive, key, a.store, a.state());
    expect(restarted.engine.hasLater()).toBe(true);
  });

  it("keeps a waiting version when fetching it fails, and gets it next time", async () => {
    const { drive, a, b } = await setup();
    await a.type("history:note", "v1");
    await a.engine.sync({ later: true });
    await b.engine.sync();
    drive.failReads = 1;
    await expect(b.engine.fetch("history:note")).rejects.toThrow("network down");
    expect(b.state().waiting?.["history:note"]).toHaveLength(1);
    expect(await b.engine.fetch("history:note")).toBe(true);
    expect(await b.read("history:note")).toBe("v1");
  });

  it("keeps only the newest waiting file per device", async () => {
    const { a, b } = await setup();
    await a.type("history:note", "v1");
    await a.engine.sync({ later: true });
    await b.engine.sync();
    await a.type("history:note", " v2");
    await a.engine.sync({ later: true });
    await b.engine.sync();
    expect(b.state().waiting?.["history:note"]).toHaveLength(1);
    await b.engine.fetch("history:note");
    expect(await b.read("history:note")).toBe("v1 v2");
  });

  describe("a deleted workspace", () => {
    /** Two devices with a page and a version in "work", a page in main, and both devices' files of each in the folder. */
    const shared = async () => {
      const both = await setup();
      const { a, b } = both;
      await a.list((doc) => addWorkspace(doc, "Work", "", "work"));
      await a.type("ws:work:p1", "one");
      await a.type("ws:work:history:p1", "older");
      await a.type("home", "stays");
      await a.engine.sync({ later: true });
      await b.engine.sync();
      await b.type("ws:work:p1", " two");
      await b.type("ws:work:history:p1", "mine");
      await b.type("home", " here");
      await b.engine.sync({ later: true });
      await a.engine.sync();
      return both;
    };
    const remove = async (at: Awaited<ReturnType<typeof device>>, id: string) => {
      for (const docId of await at.store.list()) if (docId.startsWith(`ws:${id}:`)) {
        await at.store.remove(docId);
        at.engine.markDirty(docId);
      }
      await at.list((doc) => removeWorkspace(doc, id));
      await at.engine.sync({ later: true });
    };
    const inWork = (ids: Iterable<string>) => [...ids].filter((id) => id.startsWith("ws:work:"));

    it("is erased on the other devices, with the files each of them sent", async () => {
      const { drive, a, b } = await shared();
      await remove(a, "work");
      expect(inWork(drive.files.keys())).not.toEqual([]);
      await b.engine.sync();
      expect(b.erased).toEqual(["work"]);
      expect(inWork(await b.store.list())).toEqual([]);
      expect(inWork(drive.files.keys())).toEqual([]);
      expect(inWork(Object.keys(b.state().waiting ?? {}))).toEqual([]);
      expect(await b.read("home")).toBe("stays here");
      expect(drive.files.has("home@phone")).toBe(true);
    });

    it("does not come back from an edit saved late", async () => {
      const { drive, a, b } = await shared();
      await remove(a, "work");
      await b.engine.sync();
      await b.type("ws:work:p1", "late");
      await b.engine.sync();
      expect(inWork(await b.store.list())).toEqual([]);
      expect(inWork(drive.files.keys())).toEqual([]);
    });

    it("is erased at the next start when the app closed part way", async () => {
      const { drive, key, a, b } = await shared();
      await remove(a, "work");
      await b.engine.sync();
      const late = await openLocalDoc(b.store, "ws:work:p1", { batchMs: 0 });
      late.doc.getText("body").insert(0, "left over");
      await late.close();
      const again = await device("phone", drive, key, b.store, b.state());
      await again.engine.sync();
      expect(inWork(await b.store.list())).toEqual([]);
    });

    it("comes back whole when it is restored, even if its pages arrive before the list", async () => {
      const { drive, a, b } = await shared();
      await remove(a, "work");
      await b.engine.sync();
      // The page lands first, and the other device looks right then, while its list still says deleted.
      drive.duringWrite = async (docId) => {
        if (docId !== "workspaces") return;
        while (!drive.files.has("ws:work:p1@laptop")) await new Promise((r) => setTimeout(r, 1));
        await b.engine.sync();
      };
      await a.list((doc) => restoreWorkspace(doc, "work"));
      await a.type("ws:work:p1", "restored");
      await a.engine.sync();
      expect(inWork(await b.store.list())).toEqual([]);
      drive.duringWrite = null;
      await b.engine.sync();
      expect(await b.read("ws:work:p1")).toContain("restored");
    });

    it("keeps the first workspace while it stands in for an empty list", async () => {
      const { a, b } = await setup();
      await b.type("home", "kept");
      await b.engine.sync();
      await a.list((doc) => removeWorkspace(doc, "main"));
      await a.engine.sync();
      await b.engine.sync();
      expect(await b.read("home")).toBe("kept");
    });

    it("leaves a loaded font, which is stored like the first workspace's pictures", async () => {
      const { drive, a, b } = await shared();
      const bytes = new Uint8Array([1, 2, 3]);
      const font = assetDocId(await saveAsset(b.store, { bytes, type: "application/octet-stream", name: "Mine.TTF" }));
      const picture = assetDocId(await saveAsset(b.store, { bytes: new Uint8Array([4]), type: "image/png", name: "a.png" }));
      b.engine.markDirty(font);
      b.engine.markDirty(picture);
      await b.engine.sync();
      await a.list((doc) => removeWorkspace(doc, "main"));
      await a.engine.sync();
      await b.engine.sync();
      const left = await b.store.list();
      expect(left).toContain(font);
      expect(left).not.toContain(picture);
      expect(left).not.toContain("home");
      expect(await scopedStore(b.store, "work").list()).toContain("p1");
      expect(drive.files.has(`${font}@phone`)).toBe(true);
      expect(drive.files.has(`${picture}@phone`)).toBe(false);
    });

    it("is left alone by an engine that was not told to erase", async () => {
      const { drive, key, a, b } = await shared();
      await remove(a, "work");
      const joining = await device("phone", drive, key, b.store, b.state(), isLater, false);
      await joining.engine.sync();
      expect(inWork(await b.store.list())).not.toEqual([]);
    });
  });
});

describe("passphrase", () => {
  it("unlocks with the right passphrase and refuses a wrong one", async () => {
    const { check } = await newKey("correct horse", ROUNDS);
    expect(await unlockKey("correct horse", check)).not.toBeNull();
    expect(await unlockKey("Correct horse", check)).toBeNull();
  });
});
