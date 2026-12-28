import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(import.meta.dirname, "../src/platform/sw.js"), "utf8").replace("__FILES__", "[]");

/** Runs the service worker's file and says whether it answers a page load at `address` itself. */
function answersPage(address: string): boolean {
  const listeners = new Map<string, (event: unknown) => void>();
  const self = { addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener) };
  const caches = { match: async () => new Response("the app") };
  new Function("self", "caches", "fetch", "location", source)(self, caches, async () => new Response("a page"), { origin: "https://notes.test" });
  let answered = false;
  listeners.get("fetch")!({ request: { url: address, method: "GET", mode: "navigate" }, respondWith: () => (answered = true) });
  return answered;
}

describe("the service worker", () => {
  it("opens the app from its kept copy at the app's address", () => {
    expect(answersPage("https://notes.test/")).toBe(true);
    expect(answersPage("https://notes.test/app/")).toBe(true);
    expect(answersPage("https://notes.test/?app")).toBe(true);
    expect(answersPage("https://notes.test/?code=abc")).toBe(true);
  });

  // It answered every page load, so a slow network opened the app in place of Help or Privacy.
  it("leaves the site's other pages alone", () => {
    expect(answersPage("https://notes.test/help/")).toBe(false);
    expect(answersPage("https://notes.test/privacy")).toBe(false);
  });
});
