// What the chat's small states say at the moment that they call somebody. Who is called reads the state at once, so it
// must be the new one by then. The same steps passed when these states were Svelte stores.
//   bun test scripts/chat-state-order.test.ts
import { afterEach, beforeEach, expect, test } from "bun:test";
import {
  editingMessage,
  startEditing,
  stopEditing,
} from "../web/features/chat/editing";
import { startedThread } from "../web/features/chat/threadUndo";
import type { Reading } from "../web/lib/cell.svelte";
import { roomSearch, searchOf } from "../web/features/chat/roomSearch";

const now = <T>(state: Reading<T>) => state.peek();
const real = {
  document: globalThis.document,
  HTMLElement: globalThis.HTMLElement,
};
let log: unknown[];
class Field {
  isConnected = true;
  constructor(readonly name: string) {}
  /** The composer takes the focus: what it reads then must not be the message that you stopped editing. */
  focus() {
    log.push(["focus", this.name, now(editingMessage)?.id ?? null]);
  }
}
const page = { activeElement: null as Field | null };
beforeEach(() => {
  log = [];
  Object.assign(globalThis, { document: page, HTMLElement: Field });
});
afterEach(() => {
  editingMessage.set(null);
  Object.assign(globalThis, real);
});

test("a message being edited: the state is there at once, and it is gone before the focus goes back", () => {
  page.activeElement = new Field("composer");
  startEditing("room", 7);
  log.push(["editing", now(editingMessage)?.room, now(editingMessage)?.id]);
  stopEditing(8);
  log.push(["another one", now(editingMessage)?.id]);
  stopEditing(7);
  stopEditing(7);
  expect(log).toEqual([
    ["editing", "room", 7],
    ["another one", 7],
    ["focus", "composer", null],
  ]);
});

test("one message at a time: the second takes the place of the first, which then closes nothing", () => {
  page.activeElement = new Field("composer");
  startEditing("room", 7);
  page.activeElement = new Field("first editor");
  startEditing("room", 9);
  stopEditing(7);
  log.push(now(editingMessage)?.id);
  stopEditing(9);
  expect(log).toEqual([9, ["focus", "first editor", null]]);
});

test("a field that left the page does not take the focus", () => {
  page.activeElement = new Field("composer");
  startEditing("room", 7);
  page.activeElement.isConnected = false;
  stopEditing(7);
  expect(log).toEqual([]);
  expect(now(editingMessage)).toBeNull();
});

test("the new thread: its time ends it, and not the thread started after it", () => {
  const over = (id: string) =>
    startedThread.update((s) => (s?.id === id ? null : s));
  startedThread.set({ id: "a", at: 1 });
  startedThread.set({ id: "b", at: 2 });
  over("a");
  expect(now(startedThread)).toEqual({ id: "b", at: 2 });
  over("b");
  expect(now(startedThread)).toBeNull();
});

test("the search is read at once, and another room reads none", () => {
  roomSearch.set({ room: "one", text: "plano", person: "" });
  expect(searchOf(now(roomSearch), "one").text).toBe("plano");
  expect(searchOf(now(roomSearch), "two").text).toBe("");
  roomSearch.set({ room: "", text: "", person: "" });
});
