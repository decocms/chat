// A phone starts a room as a phone (web/features/room-layout/controller.ts `startAsPhone`),
// so the frame does not build the computer's cells first.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createRoomLayout } from "../web/features/room-layout/controller";

function layout() {
  const states: boolean[] = [];
  const owner = createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed() {},
    browser: {
      href: () => "http://x/b/aaaaaaaaaaaa?threads=1",
      state: () => null,
      history: { pushState() {}, replaceState() {}, back() {} },
      storage: null,
      schedule: () => 0,
      cancel() {},
      enqueue: (callback) => callback(),
    },
  });
  owner.state.subscribe((value) => states.push(value.mobile));
  return { owner, states };
}

test("the layout is the computer's until it is told", () => {
  expect(get(layout().owner.state).mobile).toBe(false);
});

test("a phone is told once, and the threads list that the link opened stays", () => {
  const { owner, states } = layout();
  owner.showThreads();
  owner.startAsPhone();
  owner.startAsPhone();
  expect(states).toEqual([false, false, true]);
  expect(owner.read().sheet).toBe("side");
});

test("a layout that ended does not change", () => {
  const { owner } = layout();
  owner.dispose();
  owner.startAsPhone();
  expect(owner.read().mobile).toBe(false);
});

// "Link do app na sala" (#app:room/<name>) and a doc link (#doc) are read before the layout knows that it is on a phone.
test("a phone opens the pane that its link asked for", () => {
  const { owner } = layout();
  owner.setPane("apps", { open: true });
  owner.startAsPhone();
  expect(owner.read()).toMatchObject({ pane: "apps", sheet: "doc" });
});

test("a room with no pane in its link opens on the chat", () => {
  const { owner } = layout();
  owner.setPane("apps");
  owner.startAsPhone();
  expect(owner.read().sheet).toBe(null);
});
