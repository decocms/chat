// A phone room has one search (docs/design.md, "The room's search"): it opens over the room, and closes to where it was.
import { expect, test } from "bun:test";
import { createRoomLayout } from "../web/features/room-layout/controller";
import { epicActivity, matchesQuery } from "../web/features/chat/roomSearch";

const HREF = "http://x/b/aaaaaaaaaaaa?threads=1";
/** The browser's history: Back is asynchronous, as in a browser. */
function room() {
  const entries: unknown[] = [null];
  let at = 0;
  const later: (() => void)[] = [];
  const layout = createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed() {},
    browser: {
      href: () => HREF,
      state: () => entries[at],
      history: {
        pushState: (state: unknown) => {
          entries.splice(++at, Infinity, state);
        },
        replaceState: (state: unknown) => {
          entries[at] = state;
        },
        back: () => later.push(back),
      },
      storage: null,
      schedule: () => 0,
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
  /** The browser's own Back (Android's too): the app's popstate. */
  function back() {
    at--;
    layout.consumePop();
  }
  layout.startAsPhone();
  return {
    layout,
    back,
    settle: () => later.splice(0).forEach((run) => run()),
    depth: () => at,
    search: () => layout.setPane("search", { open: true, toggle: true }),
  };
}

test("Back closes the search first, and the threads list comes back", () => {
  const { layout, back, search, depth } = room();
  layout.showThreads();
  search();
  expect(layout.read()).toMatchObject({
    sheet: "doc",
    pane: "search",
    overThreads: true,
  });
  expect(depth()).toBe(1);
  back();
  expect(layout.read().sheet).toBe("side");
  expect(depth()).toBe(0);
});

test("← closes it too, before and after the browser's Back answers", () => {
  const { layout, search, settle, depth } = room();
  layout.showThreads();
  search();
  layout.closeSheet();
  expect(layout.read().sheet).toBe("side");
  settle();
  expect(layout.read().sheet).toBe("side");
  expect(depth()).toBe(0);
  // Again, and as many times as you like.
  search();
  layout.closeSheet();
  settle();
  expect(layout.read().sheet).toBe("side");
});

test("from the chat, it closes to the chat", () => {
  const { layout, search, settle } = room();
  search();
  expect(layout.read().overThreads).toBe(false);
  layout.closeSheet();
  settle();
  expect(layout.read().sheet).toBeNull();
});

test("a result leaves the list: the page it opens does not show it", () => {
  const { layout, search } = room();
  layout.showThreads();
  search();
  expect(layout.takeSheetEntry()).toBe(true);
  expect(layout.read()).toMatchObject({ sheet: null, overThreads: false });
});

test("another pane from the search closes to the chat, as from the list", () => {
  const { layout, search, settle } = room();
  layout.showThreads();
  search();
  layout.setPane("files", { open: true, toggle: true });
  layout.closeSheet();
  settle();
  expect(layout.read().sheet).toBeNull();
});

test("the threads are found by title, with the time of what came last", () => {
  const threads = epicActivity({
    epics: [
      { id: "a", title: "Lançamento de janeiro", created: 5 },
      { id: "b", title: "Revisão das telas", created: 1, last: 9 },
    ],
    messages: [
      { thread: "a", ts: 7 },
      { thread: "a", ts: 6 },
      { thread: "b", ts: 3 },
    ],
  });
  expect(threads.map((thread) => thread.at)).toEqual([7, 9]);
  expect(
    threads
      .filter((thread) => matchesQuery(thread.title, "LANCAMENTO"))
      .map((thread) => thread.id),
  ).toEqual(["a"]);
});
