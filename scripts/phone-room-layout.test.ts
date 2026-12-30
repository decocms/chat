// A phone starts a room as a phone (web/features/room-layout/controller.ts `startAsPhone`),
// so the frame does not build the computer's cells first.
import { expect, test } from "bun:test";
import { get } from "svelte/store";
import { createRoomLayout } from "../web/features/room-layout/controller";
import type { RoomLayoutOptions } from "../web/features/room-layout/types";

function layout(
  options: {
    documentHidden?: boolean;
    storage?: NonNullable<RoomLayoutOptions["browser"]>["storage"];
  } = {},
) {
  const states: boolean[] = [];
  const owner = createRoomLayout({
    scopeKey: "room",
    current: () => true,
    onDocumentClosed() {},
    documentHidden: options.documentHidden,
    browser: {
      href: () => "http://x/b/aaaaaaaaaaaa?threads=1",
      state: () => null,
      history: { pushState() {}, replaceState() {}, back() {} },
      storage: options.storage ?? null,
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

test("a new room ignores the old browser-wide Doc and People choices", () => {
  const values = new Map([
    ["vb.docClosed", "1"],
    ["vb.restingPane", "people"],
  ]);
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
  const first = layout({ storage }).owner;
  expect(first.read()).toMatchObject({ pane: "doc", documentVisible: true });
  first.setPane("people");
  first.toggleDocument();
  expect(first.read().documentVisible).toBe(false);
  expect(layout({ storage }).owner.read()).toMatchObject({
    pane: "doc",
    documentVisible: true,
  });
});

test("the default Doc does not open a sheet on phones or a pane in a DM", () => {
  const phone = layout().owner;
  phone.startAsPhone();
  phone.openDefaultDocument();
  expect(phone.read().sheet).toBe(null);
  const conversation = layout({ documentHidden: true }).owner;
  conversation.openDefaultDocument();
  expect(conversation.read().documentVisible).toBe(false);
});
