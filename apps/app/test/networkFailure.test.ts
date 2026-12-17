import { describe, expect, it } from "vitest";
import { isNetworkFailure } from "@/features/sync/network";

describe("isNetworkFailure", () => {
  it("counts a failed fetch as a network failure", () => {
    expect(isNetworkFailure(new TypeError("Failed to fetch"), true)).toBe(true);
    expect(isNetworkFailure(new TypeError("NetworkError when attempting to fetch resource."), true)).toBe(true);
  });

  it("counts any failure while the device is offline", () => {
    expect(isNetworkFailure(new Error("Drive said 500"), false)).toBe(true);
  });

  it("does not count Drive's own answers while online", () => {
    expect(isNetworkFailure(new Error("Drive said 403: insufficient permissions"), true)).toBe(false);
  });
});
