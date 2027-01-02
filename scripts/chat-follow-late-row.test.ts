import { expect, test } from "bun:test";
import type { Room } from "../shared/room";
import {
  createChatViewport,
  type ChatSurface,
} from "../web/features/chat-viewport/controller";
import { createChatPresentation } from "../web/features/chat-viewport/presentation";

// #1617: the "seen" faces under the newest message come in their own render ("stay"). The page follows the growth
// first (MutationObserver), then the render's callback runs: it put the old top back, 28px above the end. The resize
// observer does not follow a growth under the pointer (Gui #5740), so with the mouse on the chat it stayed there.
const CLIENT = 864;

function setup({ height = 2100, client = CLIENT, bar = true } = {}) {
  let top = 0,
    scroll = () => {},
    growth = () => {};
  const surface: ChatSurface = {
    connected: () => true,
    metrics: () => ({ top, height, client }),
    top(value) {
      top = Math.max(0, Math.min(value, height - client));
    },
    message: () => null,
    listen(onscroll, ongrowth) {
      scroll = onscroll;
      growth = ongrowth;
      return () => {};
    },
  };
  const viewport = createChatViewport({
    current: () => true,
    send: () => true,
    render() {},
    selectThread() {},
    notice() {},
    schedule: () => 0,
    cancel() {},
    followsShorter: () => bar,
  });
  const room = {
    id: "r1",
    me: "ana@example.test",
    members: ["ana@example.test"],
    complete: true,
    messages: [],
    epics: [],
    acks: [],
    book: {},
  } as unknown as Room;
  viewport.sync(room, "main", 1, true);
  viewport.attach(surface);
  const presentation = createChatPresentation(viewport);
  return {
    viewport,
    gap: () => height - top - client,
    /** The sizes and the top that the browser leaves, its scroll event, then the resize observer. */
    keyboard(now: { height: number; client: number; top: number }) {
      ({ height, client, top } = now);
      scroll();
      growth();
    },
    scrollTo(value: number) {
      surface.top(value);
      scroll();
    },
    /** One "stay" render that makes the chat `px` taller, in the order of the page: the DOM, growth(), the callback. */
    renderTaller(px: number) {
      presentation.capture("stay", true);
      height += px;
      growth();
      presentation.rendered(true);
    },
  };
}

test("a row that opens in a stay render keeps a reader at the end", () => {
  const chat = setup();
  chat.scrollTo(2100);
  expect(chat.gap()).toBe(0);
  chat.renderTaller(28);
  expect(chat.gap()).toBe(0);
});

test("a stay render does not move a reader who scrolled up", () => {
  const chat = setup();
  chat.scrollTo(2100);
  chat.scrollTo(400);
  expect(chat.viewport.pinned()).toBe(false);
  const before = chat.gap();
  chat.renderTaller(28);
  expect(chat.gap()).toBe(before + 28);
});

// A phone's keyboard (the trial "the field keeps its conversation", dark at 360px): the chat got shorter and its content
// taller at once, and the browser moved the top 8px before the scroll event. It read that as a person who scrolled up.
test("a chat that gets shorter at its end follows it, when the browser moves its top first", () => {
  const phone = setup({ height: 861, client: 740 });
  phone.scrollTo(2100);
  expect(phone.gap()).toBe(0);
  phone.keyboard({ height: 873, client: 420, top: 113 });
  expect(phone.viewport.pinned()).toBe(true);
  expect(phone.gap()).toBe(0);
});

test("without the phone's bottom bar the same keyboard is read as before", () => {
  const phone = setup({ height: 861, client: 740, bar: false });
  phone.scrollTo(2100);
  phone.keyboard({ height: 873, client: 420, top: 113 });
  expect(phone.viewport.pinned()).toBe(false);
});

test("the keyboard does not move a reader who scrolled up", () => {
  const phone = setup({ height: 2100, client: 740 });
  phone.scrollTo(2100);
  phone.scrollTo(400);
  phone.keyboard({ height: 2100, client: 420, top: 390 });
  expect(phone.viewport.pinned()).toBe(false);
  expect(phone.gap()).toBe(2100 - 390 - 420);
});
