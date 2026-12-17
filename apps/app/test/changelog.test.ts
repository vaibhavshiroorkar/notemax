import { describe, expect, it } from "vitest";
import { changelogSection } from "../../../scripts/changelog.mjs";

const changelog = [
  "# Changelog",
  "",
  "## 0.2.0 (2026-12-17)",
  "",
  "- Second.",
  "",
  "## 0.1.0 (2026-12-01)",
  "",
  "- First.",
  "",
].join("\r\n");

describe("changelogSection", () => {
  it("takes one version's entry, up to the next heading", () => {
    expect(changelogSection(changelog, "0.2.0")).toBe("- Second.");
  });

  it("takes the last entry, up to the end", () => {
    expect(changelogSection(changelog, "0.1.0")).toBe("- First.");
  });

  it("does not take 0.1.0 for 0.1.00", () => {
    expect(() => changelogSection(changelog, "0.1.00")).toThrow(/no "## 0.1.00" entry/);
  });

  it("refuses an empty entry", () => {
    expect(() => changelogSection("## 0.3.0\n\n## 0.2.0\n- x", "0.3.0")).toThrow(/empty/);
  });
});
