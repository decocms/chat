// Back from a result of the phone's search (web/features/app-navigation/search.ts): the results come back from memory.
import { expect, test } from "bun:test";
import { writable } from "svelte/store";
import type { PersonalSession } from "../web/features/home/personal";
import { createSearchSession } from "../web/features/app-navigation/search";

const ROOM = "aaaaaaaaaaaa";
function phone(flag: boolean) {
  let searches = 0,
    open: boolean | null = null;
  const personal = {
    state: writable({
      identityRevision: 1,
      me: {
        email: "ana@example.com",
        books: [{ id: ROOM, title: "Sala" }],
        flags: flag ? { native_back: true } : {},
      },
    }),
    api: {
      search: async () => (searches++, { epics: [], messages: [] }),
    },
  } as unknown as PersonalSession;
  const timers: (() => void)[] = [];
  const search = createSearchSession(
    personal,
    () => void (open = read().open),
    {
      schedule: (run: () => void) => timers.push(run),
      cancel() {},
    } as never,
    () => "http://x",
  );
  const read = () => {
    let value!: { open: boolean; query: string; result: unknown };
    search.state.subscribe((next) => (value = next))();
    return value;
  };
  return {
    search,
    read,
    searches: () => searches,
    /** Was the search open when the page changed? */
    openThen: () => open,
    async type(words: string) {
      search.open(true);
      search.edit(words);
      // The first timer is the wait after the last letter; the next one is the request's limit.
      timers.splice(0)[0]?.();
      await new Promise((done) => setTimeout(done, 5));
    },
  };
}

test("the same words open again with their results, and no new search", async () => {
  const { search, read, searches, type } = phone(true);
  await type("sala");
  expect(searches()).toBe(1);
  search.close();
  expect(search.reopen("sala")).toBe(true);
  expect(read().open).toBe(true);
  expect(read().result).not.toBeNull();
  expect(searches()).toBe(1);
});
test("other words, or a search with no answer, do not", async () => {
  const { search, type } = phone(true);
  search.open(true);
  search.close();
  expect(search.reopen("")).toBe(false);
  await type("sala");
  search.close();
  expect(search.reopen("outra")).toBe(false);
});
test("with the flag, the results are on screen until the page changes", async () => {
  for (const flag of [true, false]) {
    const { search, type, openThen } = phone(flag);
    await type("sala");
    search.activateTarget({ roomId: ROOM });
    expect(openThen()).toBe(flag);
  }
});
