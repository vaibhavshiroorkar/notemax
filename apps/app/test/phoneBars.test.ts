import { describe, expect, it } from "vitest";
import { barOffsets } from "@/app/barOffsets";

// The tabs row (60 px, with the status bar's room inside it) and the tools row (43 px).
const rows = [60, 43];
const STATUS = "env(safe-area-inset-top)";

describe("barOffsets", () => {
  it("sticks the tools below the status bar once the tabs scroll away", () => {
    // Stuck at 0, the tools sat behind the Android status bar.
    const { top } = barOffsets(rows, 1);
    expect(top).toBe(`calc(${STATUS} - 60px)`);
  });

  it("leaves room for the status bar when scrolling to a part of the page", () => {
    expect(barOffsets(rows, 1).pinned).toBe(`calc(43px + ${STATUS})`);
  });

  it("keeps both bars at the very top when both stay, since the tabs row already holds the status bar's room", () => {
    expect(barOffsets(rows, 2)).toEqual({ top: "0px", pinned: "103px", total: "103px" });
  });

  it("adds up every row for the page's height", () => {
    expect(barOffsets(rows, 1).total).toBe("103px");
  });
});
