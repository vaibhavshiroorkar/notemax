import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(import.meta.dirname, "../public/boot.js"), "utf8");
const SITE = "https://notes.test";

/** Runs boot.js for one visit. Says what shows and the address it leaves. The browser has used Notemax before. */
function visit(address: string, { installed = false, tauri = false } = {}) {
  let url = new URL(address, SITE);
  const root = { dataset: {} as Record<string, string> };
  const window = { matchMedia: () => ({ matches: installed }), ...(tauri ? { __TAURI_INTERNALS__: {} } : {}) };
  const history = { replaceState: (_state: unknown, _title: string, to: string) => (url = new URL(to, url)) };
  const localStorage = { length: 1, key: () => "notemax:opened" };
  new Function("window", "document", "location", "history", "navigator", "localStorage", source)(
    window, { documentElement: root }, url, history, {}, localStorage,
  );
  return [root.dataset.start, url.pathname + url.search + url.hash];
}

describe("what an address opens", () => {
  it("shows the home page at /, also in a browser that has used Notemax", () => {
    expect(visit("/")).toEqual(["landing", "/"]);
    expect(visit("/?landing")).toEqual(["landing", "/"]);
  });

  // The app moves to /app/, so a reload with no page open does not land on the home page.
  it("opens the app at /app/, and from every older address", () => {
    expect(visit("/app/")).toEqual(["app", "/app/"]);
    expect(visit("/app/#page")).toEqual(["app", "/app/#page"]);
    expect(visit("/?app")).toEqual(["app", "/app/"]);
    expect(visit("/#page")).toEqual(["app", "/app/#page"]);
    expect(visit("/?safe#page")).toEqual(["app", "/app/?safe#page"]);
    expect(visit("/?code=abc")).toEqual(["app", "/app/?code=abc"]);
    expect(visit("/#share=a.b")).toEqual(["app", "/app/#share=a.b"]);
  });

  it("opens the app in an installed web app", () => {
    expect(visit("/", { installed: true })).toEqual(["app", "/app/"]);
  });

  it("leaves the address alone in the desktop and Android apps and on the dev server", () => {
    expect(visit("/", { tauri: true })).toEqual(["app", "/"]);
    expect(visit("http://localhost:5173/")).toEqual(["app", "/"]);
  });
});
