import { expect, test } from "bun:test";
import { get, writable } from "svelte/store";
import { createOnboardingSession } from "../web/features/onboarding/session";

// The first run's dialog ("Antes de começar") and the account's copy saved on the device: the copy can be from before
// your first room, so only an /api/me answer opens the dialog.
type Books = { id: string }[];
const ROOM: Books = [{ id: "r1" }];

function setup() {
  const state = writable<{
    me: { email: string; name: string; books: Books } | null;
    identityRevision: number;
    fromCopy: boolean;
  }>({ me: null, identityRevision: 1, fromCopy: false });
  const owner = createOnboardingSession(
    {
      state,
      peek: () => get(state).me,
      draft: writable({ create: "" }),
      invalidate() {},
      async refresh() {},
    } as unknown as Parameters<typeof createOnboardingSession>[0],
    { state: writable({}), close() {} } as unknown as Parameters<
      typeof createOnboardingSession
    >[1],
    {
      handle: async () => "ana",
      orgRooms: async () => ({ rooms: [] }),
    } as unknown as Parameters<typeof createOnboardingSession>[2],
    { storage: null },
  );
  const seen: boolean[] = [];
  owner.state.subscribe((value) => seen.push(value.visible));
  const me = (books: Books, fromCopy: boolean) =>
    state.set({
      me: { email: "ana@example.test", name: "Ana", books },
      identityRevision: 1,
      fromCopy,
    });
  return {
    owner,
    seen,
    copy: (books: Books) => me(books, true),
    answer: (books: Books) => me(books, false),
    visible: () => get(owner.state).visible,
  };
}

test("a saved copy from before your first room never shows the dialog", () => {
  const page = setup();
  page.copy([]);
  page.answer(ROOM);
  expect(page.visible()).toBe(false);
  expect(page.seen).not.toContain(true);
});

test("a new person gets the dialog when /api/me answers, with or without a saved copy", () => {
  for (const saved of [null, [], ROOM]) {
    const page = setup();
    if (saved) page.copy(saved);
    expect(page.visible()).toBe(false);
    page.answer([]);
    expect(page.visible()).toBe(true);
  }
});

test("the open dialog stays when you get a room in it", () => {
  const page = setup();
  page.answer([]);
  page.answer(ROOM);
  expect(page.visible()).toBe(true);
});
