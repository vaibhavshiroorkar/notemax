import { describe, expect, it } from "vitest";
import { safeHtml } from "@/ui/safeHtml";

describe("safeHtml takes out what could run or take over the page", () => {
  it.each([
    ["a script tag", "<p>hi</p><script>alert(1)</script>", "<p>hi</p>"],
    ["an event handler", '<p onclick="alert(1)">hi</p>', "<p>hi</p>"],
    ["an onerror on a picture", '<img src="https://x.test/a.png" onerror="alert(1)">', '<img src="https://x.test/a.png">'],
    ["an iframe", '<iframe src="https://evil.test"></iframe><p>ok</p>', "<p>ok</p>"],
    ["a style tag", "<style>body{display:none}</style><p>ok</p>", "<p>ok</p>"],
    ["an svg with onload", '<svg onload="alert(1)"><circle/></svg><p>ok</p>', "<p>ok</p>"],
    ["an object", '<object data="x.swf"></object><p>ok</p>', "<p>ok</p>"],
  ])("drops %s", (_name, input, output) => {
    expect(safeHtml(input)).toBe(output);
  });

  it("lets no MathML tag through", () => {
    // A browser parses these as MathML and drops them whole; a test DOM may keep their text. Either is safe.
    const out = safeHtml('<math><mi href="javascript:alert(1)">x</mi></math><p>ok</p>');
    expect(out).not.toMatch(/<math|<mi|javascript/);
    expect(out).toContain("<p>ok</p>");
  });

  it("turns a javascript: link into its words", () => {
    expect(safeHtml('<p><a href="javascript:alert(1)">click</a></p>')).toBe("<p>click</p>");
  });

  it("turns a data: link into its words", () => {
    expect(safeHtml('<p><a href="data:text/html,<script>alert(1)</script>">x</a></p>')).toBe("<p>x</p>");
  });

  it("drops a picture that is not https", () => {
    expect(safeHtml('<img src="data:image/svg+xml,<svg onload=alert(1)>">')).toBe("<img>");
    expect(safeHtml('<img src="http://x.test/a.png">')).toBe("<img>");
  });

  it("keeps text styles but not ones that place things over the app", () => {
    const out = safeHtml('<span style="color: red; position: fixed; z-index: 9999; top: 0">x</span>');
    expect(out).toBe('<span style="color:red">x</span>');
  });

  it("drops a style value with url(), even on a kept property", () => {
    expect(safeHtml('<span style="background-color: url(https://x.test/track)">x</span>')).toBe("<span>x</span>");
  });

  it("drops a class the app uses for itself", () => {
    expect(safeHtml('<p class="menu fixed-overlay">x</p>')).toBe("<p>x</p>");
    expect(safeHtml('<p class="align-center">x</p>')).toBe('<p class="align-center">x</p>');
  });

  it("ignores attribute names that look up object properties", () => {
    expect(safeHtml('<p __proto__="x" constructor="y">x</p>')).toBe("<p>x</p>");
  });

  it("unwraps an unknown tag and keeps its text", () => {
    expect(safeHtml("<div><p>kept</p></div>")).toBe("<p>kept</p>");
  });
});

describe("safeHtml keeps plain formatting", () => {
  it("keeps headings, lists and marks", () => {
    const html = "<h2>Title</h2><ul><li><strong>bold</strong> and <em>italic</em></li></ul>";
    expect(safeHtml(html)).toBe(html);
  });

  it("opens web links in a new tab, without passing the page along", () => {
    expect(safeHtml('<a href="https://example.test">x</a>')).toBe('<a href="https://example.test" target="_blank" rel="noopener noreferrer nofollow ugc">x</a>');
  });

  it("keeps a checkbox but disables it", () => {
    expect(safeHtml('<input type="checkbox" checked>')).toBe('<input type="checkbox" checked="" disabled="">');
  });
});
