/** An avatar whose picture goes away shows its fallback again (web/lib/studio/AvatarTile.svelte), the same subject
 *  again draws nothing, and a picture that failed is asked for again when the page is back online. */
import { expect, test } from "bun:test";
// @ts-expect-error -- the browser build's own module, which has no types
import { effect_root, flush, get, set, state } from "svelte/internal/client";
import {
  createAvatarLook,
  type AvatarSubject,
} from "../web/lib/components/avatar";
import { markAvatarShown } from "../web/lib/studio/avatar";
import { createTilePicture } from "../web/lib/studio/avatarPicture.svelte";

/** The picture of one tile, without a page. */
function tile(start: string | undefined) {
  const url = state(start),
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
  return {
    picture,
    stop,
    backOnline,
    show(next: string | undefined) {
      set(url, next);
      flush();
    },
    online: () => backOnline.forEach((again) => again()),
  };
}

test("a tile without a picture never starts as loaded, so its fallback shows", () => {
  for (const none of [undefined, ""]) {
    const { picture, show, stop } = tile(none);
    expect(picture.status).toBe("loading");
    show("/gone.png");
    picture.status = "loaded";
    show(none);
    expect(picture.status).toBe("loading");
    show("/new.png");
    expect(picture.status).toBe("loading");
    stop();
  }
});
test("a picture that this page already showed starts as loaded", () => {
  markAvatarShown("/known.png");
  const { picture, stop } = tile("/known.png");
  expect(picture.status).toBe("loaded");
  stop();
});
for (const first of ["loads now", "was shown before"])
  test(`a picture that ${first} stays until the next one is here, and if that one fails it is asked for again`, () => {
    const v1 = `/${first}.png?v=1`,
      v2 = `/${first}.png?v=2`;
    if (first === "was shown before") markAvatarShown(v1);
    const { picture, show, online, stop } = tile(v1);
    // The image on the page tells its load also when it came from the cache.
    if (first === "loads now") picture.status = "loaded";
    else picture.arrived();
    // The same photo of the same subject, in a new object.
    show(v1);
    show(v2);
    expect(picture.status).toBe("loaded");
    online();
    expect(picture.attempt).toBe(0);
    // The image on the page says it: the primitive does not ask after "loaded".
    picture.missed();
    expect(picture.status).toBe("error");
    online();
    expect(picture.attempt).toBe(1);
    picture.status = "loading";
    picture.status = "loaded";
    online();
    expect([picture.status, picture.attempt]).toEqual(["loaded", 1]);
    stop();
  });

test("the picture of another person does not wait under the new name", () => {
  const { picture, show, stop } = tile("/api/avatar/ana?v=1");
  picture.status = "loaded";
  show("/api/avatar/ana?v=1");
  show("/api/avatar/bia?v=1");
  expect(picture.status).toBe("loading");
  stop();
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
  const { picture, show, online, stop, backOnline } = tile("/a.png");
  picture.status = "loaded";
  expect(picture.status).toBe("loaded");
  online();
  expect(picture.attempt).toBe(0);
  picture.status = "error";
  online();
  online();
  expect(picture.attempt).toBe(1);
  picture.status = "error";
  // Another picture: the failure was the old one's.
  show("/c.png");
  online();
  expect(picture.attempt).toBe(1);
  stop();
  expect(backOnline.size).toBe(0);
});
