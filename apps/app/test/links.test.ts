import { beforeEach, describe, expect, it, vi } from "vitest";

// openPhoneLink touches the store, the tree and the registry. These stand in
// for them, so the test sees only what a link makes the app do.
const calls = vi.hoisted(() => ({ written: [] as string[], added: [] as string[], commands: [] as string[] }));

vi.mock("@notemax/core", () => ({
  ROOT: "root",
  sharedNote: (text: string, subject: string) => (text.trim() ? { title: subject || "Shared", body: text } : null),
  writeNoteBody: async (_store: unknown, _id: string, body: string) => void calls.written.push(body),
}));
vi.mock("@/data/addPage", () => ({ addPage: (_doc: unknown, _kind: string, _parent: string, title: string) => calls.added.push(title) }));
vi.mock("@/platform/platform", () => ({ docChannelFor: () => "channel", storeFor: async () => ({}) }));
vi.mock("@/plugins/registry", () => ({
  registry: {
    commands: () => [
      { id: "dates.today", run: async () => void calls.commands.push("dates.today") },
      { id: "tasks.open", run: async () => void calls.commands.push("tasks.open") },
      { id: "settings.reset", run: async () => void calls.commands.push("settings.reset") },
    ],
  },
}));

const { openPhoneLink } = await import("@/features/phone/links");

function fakeApp() {
  return { workspace: "main", doc: {}, create: vi.fn(), open: vi.fn(), notify: vi.fn() };
}

describe("openPhoneLink", () => {
  beforeEach(() => {
    calls.written.length = 0;
    calls.added.length = 0;
    calls.commands.length = 0;
  });

  it("makes a new note", async () => {
    const app = fakeApp();
    await openPhoneLink(app as never, "notemax://open/new");
    expect(app.create).toHaveBeenCalledWith("note");
  });

  it("saves shared text as a new note and opens it", async () => {
    const app = fakeApp();
    await openPhoneLink(app as never, "notemax://open/share?text=hello%20there&subject=A%20page");
    expect(calls.written).toEqual(["hello there"]);
    expect(calls.added).toEqual(["A page"]);
    expect(app.open).toHaveBeenCalledOnce();
  });

  it("saves nothing when the shared text is empty", async () => {
    const app = fakeApp();
    await openPhoneLink(app as never, "notemax://open/share?text=");
    expect(calls.written).toEqual([]);
    expect(app.open).not.toHaveBeenCalled();
  });

  it("runs only the commands the launcher shortcuts name", async () => {
    await openPhoneLink(fakeApp() as never, "notemax://open/today");
    await openPhoneLink(fakeApp() as never, "notemax://open/tasks");
    expect(calls.commands).toEqual(["dates.today", "tasks.open"]);
  });

  it.each(["settings.reset", "dates.today", "constructor", "__proto__", "Today", "today/extra"])("does nothing for %s, which is no shortcut", async (action) => {
    const app = fakeApp();
    await openPhoneLink(app as never, `notemax://open/${action}`);
    expect(calls.commands).toEqual([]);
    expect(app.create).not.toHaveBeenCalled();
    expect(app.open).not.toHaveBeenCalled();
  });
});
