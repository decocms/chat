/** An avatar whose picture goes away shows its fallback again (web/lib/studio/AvatarTile.svelte), the same subject
 *  again draws nothing, and a picture that failed is asked for again when the page is back online. */
import { expect, test } from "bun:test";
// @ts-expect-error -- the browser build's own module, which has no types
import { effect_root, flush, get, set, state } from "svelte/internal/client";
import {
  createAvatarLook,
  type AvatarSubject,
} from "../web/lib/components/avatar";
import { avatarFirstStatus } from "../web/lib/studio/avatar";
import { createTilePicture } from "../web/lib/studio/avatarPicture.svelte";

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

const subjects: Record<string, () => AvatarSubject> = {
  photo: () => ({ kind: "person", email: "ana@example.test", version: 3 }),
  name: () => ({ kind: "person", name: "Ana", picture: null }),
  nobody: () => ({ kind: "person" }),
  agent: () => ({ kind: "agent", via: "claude", picture: null }),
  bot: () => ({ kind: "bot", picture: "/b.png" }),
  room: () => ({ kind: "room", title: "Sala" }),
  chat: () => ({ kind: "chat" }),
  group: () => ({
    kind: "group",
    label: "Ana, Bia",
    people: [{ email: "ana@example.test" }, { email: "bia@example.test" }],
  }),
};
test("the same subject in a new object keeps the look", () => {
  for (const make of Object.values(subjects)) {
    const lookOf = createAvatarLook();
    expect(lookOf(make())).toBe(lookOf(make()));
  }
});
test("another subject, or a new version of the same photo, is another look", () => {
  const lookOf = createAvatarLook();
  const seen = [
    ...Object.values(subjects).map((make) => make()),
    { kind: "person", email: "ana@example.test", version: 4 } as const,
    { kind: "agent", via: "codex" } as const,
    { kind: "agent", via: "codex", mark: "x" } as const,
    { kind: "room", title: "Outra" } as const,
    {
      kind: "group",
      label: "Ana, Bia",
      people: [{ email: "ana@example.test" }, { email: "caio@example.test" }],
    } as const,
  ].map(lookOf);
  expect(new Set(seen).size).toBe(seen.length);
});
test("a picture that failed is asked for again when the page is back online, and one that loaded is not", () => {
  const url = state("/a.png"),
    backOnline = new Set<() => void>();
  let picture!: ReturnType<typeof createTilePicture>;
  const stop = effect_root(() => {
    picture = createTilePicture(
      () => get(url),
      (again) => {
        backOnline.add(again);
        return () => backOnline.delete(again);
      },
    );
  });
  flush();
  const online = () => backOnline.forEach((again) => again());
  picture.note("loaded");
  expect(picture.here).toBe(true);
  online();
  expect(picture.attempt).toBe(0);
  picture.note("error");
  online();
  online();
  expect(picture.attempt).toBe(1);
  picture.note("error");
  // Another picture: the failure was the old one's.
  set(url, "/c.png");
  flush();
  online();
  expect(picture.attempt).toBe(1);
  stop();
  expect(backOnline.size).toBe(0);
});
