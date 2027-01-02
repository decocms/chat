// The room's layout: who hears a change first, and what it can read at that moment. The room (room-scope) measures the
// chat and draws in the tick of the change, before the page moves: later, it would keep a place that the page has
// already changed. The same steps passed when the layout was a Svelte store.
//   bun test scripts/room-layout-order.test.ts
import { afterEach, expect, test } from "bun:test";
import type { Reading } from "../web/lib/cell.svelte";
import { createRoomLayout } from "../web/features/room-layout/controller";
import { paneFocus } from "../web/features/room-layout/focus";
import type { RoomLayoutState } from "../web/features/room-layout/types";

const now = <T>(state: Reading<T>) => state.peek();
type Layout = ReturnType<typeof createRoomLayout>;
/** Calls `hear` at each change, in the tick of the change. */
const follow = (layout: Layout, hear: (view: RoomLayoutState) => void) =>
  layout.changed.on(hear);
const followFocus = (hear: (on: boolean) => void) => paneFocus.changed.on(hear);
afterEach(() => paneFocus.set(false));

function room(phone = false) {
  const log: unknown[] = [],
    kept = new Map<string, string>();
  const layout: Layout = createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed: () => log.push(["closed", layout.read().sheet]),
    onPane: (pane) => log.push(["onPane", pane, now(layout.state).pane]),
    browser: {
      href: () => "http://x/b/aaaaaaaaaaaa",
      state: () => null,
      history: {
        pushState: () => log.push(["history", layout.read().sheet]),
        replaceState() {},
        back() {},
      },
      storage: {
        getItem: (key) => kept.get(key) ?? null,
        setItem(key, value) {
          kept.set(key, value);
          log.push(["kept", value]);
        },
      },
      schedule: () => 0,
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
  if (phone) layout.startAsPhone();
  log.length = 0;
  return { layout, log };
}

test("a pane that you open: the room hears it at once, before it is kept and before the route", () => {
  const { layout, log } = room();
  follow(layout, (view) => {
    log.push(["heard", view.pane, view.documentVisible]);
    expect(now(layout.state)).toBe(view);
    expect(layout.read()).toBe(view);
  });
  layout.setPane("files", { open: true });
  log.push("next line");
  layout.toggleDocument();
  layout.toggleSidebar();
  log.push(["after", now(layout.state).sidebarCollapsed]);
  expect(log).toMatchInlineSnapshot(`
    [
      [
        "heard",
        "files",
        true,
      ],
      [
        "onPane",
        "files",
        "files",
      ],
      "next line",
      [
        "kept",
        "1",
      ],
      [
        "heard",
        "files",
        false,
      ],
      [
        "kept",
        "1",
      ],
      [
        "heard",
        "files",
        false,
      ],
      [
        "after",
        true,
      ],
    ]
  `);
});

test("a phone's sheet: what the room hears, the history and the end, in order", () => {
  const { layout, log } = room(true);
  const stop = follow(layout, (view) =>
    log.push(["heard", view.sheet, view.pane]),
  );
  layout.openSheet("side");
  layout.setPane("search", { open: true });
  log.push(["over", layout.read().overThreads]);
  layout.dispose();
  log.push(["ended", now(layout.state).active, now(layout.layer)]);
  stop();
  expect(log).toMatchInlineSnapshot(`
    [
      [
        "history",
        null,
      ],
      [
        "heard",
        "side",
        "doc",
      ],
      [
        "heard",
        "side",
        "doc",
      ],
      [
        "heard",
        "side",
        "search",
      ],
      [
        "onPane",
        "search",
        "search",
      ],
      [
        "history",
        "side",
      ],
      [
        "heard",
        "doc",
        "search",
      ],
      [
        "over",
        true,
      ],
      [
        "heard",
        null,
        "search",
      ],
      [
        "ended",
        false,
        null,
      ],
    ]
  `);
});

test("a listener that changes the layout: everyone hears the first change, then the second", () => {
  const { layout, log } = room();
  follow(layout, (view) => {
    log.push(["first", view.pane, view.documentVisible]);
    if (view.pane === "files" && view.documentVisible) layout.toggleDocument();
  });
  const stop = follow(layout, (view) =>
    log.push(["second", view.pane, view.documentVisible]),
  );
  layout.setPane("files", { open: true });
  stop();
  layout.setPane("doc", { open: true });
  expect(
    log.filter((entry) =>
      ["first", "second"].includes((entry as string[])[0]!),
    ),
  ).toMatchInlineSnapshot(`
    [
      [
        "first",
        "files",
        true,
      ],
      [
        "second",
        "files",
        true,
      ],
      [
        "first",
        "files",
        false,
      ],
      [
        "second",
        "files",
        false,
      ],
      [
        "first",
        "doc",
        true,
      ],
    ]
  `);
});

test("Expand: who follows it hears it at once, and only when it changes", () => {
  const log: unknown[] = [];
  const stop = followFocus((on) => log.push([on, now(paneFocus)]));
  paneFocus.set(true);
  log.push("next line");
  paneFocus.set(true);
  paneFocus.toggle();
  paneFocus.set(false);
  stop();
  paneFocus.set(true);
  expect(log).toEqual([[true, true], "next line", [false, false]]);
});

test("what the geometry reads again with no change tells nobody, and keeps the same state", () => {
  const { layout, log } = room(true);
  const before = now(layout.state);
  follow(layout, () => log.push("heard"));
  layout.startAsPhone();
  layout.setPane("doc");
  layout.setPane("doc", { quiet: true });
  expect(log.filter((entry) => entry === "heard")).toEqual([]);
  expect(now(layout.state)).toBe(before);
});
