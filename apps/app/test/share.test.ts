import { describe, expect, it } from "vitest";
import type { TreeNode } from "@notemax/core";
import { canEdit, linkOf, shareOf, type Share } from "@/features/share/share";

const node = (share: unknown) => ({ props: { share } }) as unknown as TreeNode;
const full: Share = { room: "room1", key: "key-1_A", verify: "verify1", sign: "sign1" };

describe("share links", () => {
  it("reads a share with all four parts", () => {
    expect(shareOf(node("room1.key-1_A.verify1.sign1"))).toEqual(full);
  });

  it("refuses a share with characters outside base64url", () => {
    expect(shareOf(node("room1.key<script>.v.s"))).toBeNull();
    expect(shareOf(node("room1.key/1.v.s"))).toBeNull();
  });

  it("refuses a share with no key", () => {
    expect(shareOf(node("room1"))).toBeNull();
    expect(shareOf(node(".key"))).toBeNull();
  });

  it("drops a signing key that has no key to check it", () => {
    expect(shareOf(node("room1.key..sign1"))).toEqual({ room: "room1", key: "key" });
  });

  it("puts everything after #, which browsers never send to a server", () => {
    const link = linkOf(full, "A title");
    expect(link.indexOf("#")).toBeLessThan(link.indexOf("key-1_A"));
  });

  it("leaves the signing key out of a view link", () => {
    const view = linkOf(full, "", "view");
    expect(view).not.toContain("sign1");
    expect(view).toContain("verify1");
    const share = shareOf(node(view.split("#share=")[1]));
    expect(share && canEdit(share)).toBe(false);
  });

  it("lets an edit link edit, and an old link with no signing keys too", () => {
    expect(canEdit(full)).toBe(true);
    expect(canEdit({ room: "r", key: "k" })).toBe(true);
  });
});
