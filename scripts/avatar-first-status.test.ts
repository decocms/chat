/** An avatar whose picture goes away shows its fallback again (web/lib/studio/AvatarTile.svelte). */
import { expect, test } from "bun:test";
import { avatarFirstStatus } from "../web/lib/studio/avatar";

test("a tile without a picture never starts as loaded, so its fallback shows", () => {
  expect(avatarFirstStatus(undefined, false)).toBe("loading");
  expect(avatarFirstStatus("", false)).toBe("loading");
});
test("a picture that this page already showed starts as loaded", () => {
  expect(avatarFirstStatus("/a.png", true)).toBe("loaded");
});
test("another picture leaves the status to the image: no blink between the two", () => {
  expect(avatarFirstStatus("/b.png", false)).toBeUndefined();
});
