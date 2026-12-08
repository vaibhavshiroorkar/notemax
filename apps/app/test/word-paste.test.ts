import { describe, expect, it } from "vitest";
import { cleanPastedHtml } from "@/features/editor/word-paste";

const word = (body: string) => `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>${body}</body></html>`;

describe("cleanPastedHtml", () => {
  it("returns HTML from anywhere else untouched", () => {
    const html = '<p style="position: fixed">plain</p>';
    expect(cleanPastedHtml(html)).toBe(html);
  });

  it("keeps Word's bold and italic as styles the editor reads", () => {
    const out = cleanPastedHtml(word('<p><span style="font-weight: bold; font-style: italic">x</span></p>'));
    expect(out).toContain("font-weight: bold");
    expect(out).toContain("font-style: italic");
  });

  it("turns Google Docs' bold and italic spans into marks and drops its fake bold wrapper", () => {
    const out = cleanPastedHtml('<b id="docs-internal-guid-1"><p><span style="font-weight: 700; font-style: italic">x</span></p></b>');
    expect(out).not.toContain("docs-internal-guid");
    expect(out).toContain("<strong>");
    expect(out).toContain("<em>");
  });

  it("drops Word's comments and Office tags", () => {
    const out = cleanPastedHtml(word("<!--[if !supportLists]--><p class=MsoNormal>x<o:p></o:p></p>"));
    expect(out).toBe("<p>x</p>");
  });

  it("rebuilds Word's list paragraphs into a real list", () => {
    const item = (text: string) =>
      `<p class=MsoListParagraph style="mso-list: l0 level1 lfo1"><span style="mso-list:Ignore">1.</span>${text}</p>`;
    const out = cleanPastedHtml(word(item("one") + item("two")));
    expect(out).toBe("<ol><li><p>one</p></li><li><p>two</p></li></ol>");
  });

  it("converts Word's point sizes to pixels", () => {
    expect(cleanPastedHtml(word('<p><span style="font-size: 12pt">x</span></p>'))).toContain("font-size: 16px");
  });

  it("drops Word's own style properties and default fonts", () => {
    const out = cleanPastedHtml(word('<p><span style="mso-bidi-font-family: Calibri; font-family: Calibri; color: black">x</span></p>'));
    expect(out).not.toContain("mso-");
    expect(out).not.toContain("Calibri");
    expect(out).not.toContain("black");
  });
});
