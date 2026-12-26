// A link to a message (#m…) whose room is replaced on the way: the server's answer takes the place of the saved copy, or
// a reconnect brings the room again. The chat still goes to the message (web/features/chat-viewport/controller.ts).
// scripts/message-link-browser.ts is the same in a real browser.
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import {
  createChatViewport,
  type ChatSurface,
} from "../web/features/chat-viewport/controller";

const THREAD = "t1",
  TARGET = 30;
const room = (from: number, to: number) =>
  ({
    id: "r1",
    me: "ana@example.test",
    members: ["ana@example.test", "bruno@example.test"],
    messages: Array.from({ length: to - from + 1 }, (_, index) => ({
      id: from + index,
      thread: THREAD,
      author: "bruno@example.test",
      ts: from + index,
      text: `line ${from + index}`,
    })) as Message[],
    epics: [{ id: THREAD, title: "Tema", tasks: [] }],
    full: [],
    acks: [],
    book: {},
  }) as unknown as Room;

function page() {
  const timers = new Map<number, () => void>();
  let next = 0,
    top = 5_000,
    /** Where the smooth scroll goes. A write of the scroll position stops it, as in a browser. */
    aim: number | null = null;
  const place = (id: number) => id * 50;
  const surface: ChatSurface = {
    connected: () => true,
    metrics: () => ({ top, height: 10_000, client: 600 }),
    top(value) {
      top = value;
      aim = null;
    },
    anchor: () => ({ id: Math.ceil(top / 50), offset: 0 }),
    offset: (id) => place(id) - top,
    divider: () => undefined,
    message: (id) =>
      viewport.selection().list.some((message) => message.id === id)
        ? {
            reveal(instant) {
              if (instant) surface.top(place(id));
              else aim = place(id);
            },
            centered: () => top === place(id),
            highlight() {},
          }
        : null,
    listen: () => () => {},
  };
  const viewport = createChatViewport({
    current: () => true,
    send: () => true,
    size: () => 80,
    render() {},
    selectThread() {},
    notice() {},
    schedule(callback) {
      timers.set(++next, callback);
      return next;
    },
    cancel: (timer) => void timers.delete(timer as number),
    readPoint: () => 999,
  });
  let generation = 0;
  return {
    viewport,
    state(value: Room, live: boolean) {
      viewport.sync(value, THREAD, 1, live, generation++ > 0);
      viewport.attach(surface);
      const before = viewport.capture(true);
      viewport.afterRender("anchor", before);
    },
    /** All the time that the timers and the smooth scroll need. */
    settle() {
      for (let turn = 0; turn < 5; turn++) {
        if (aim !== null) top = aim;
        const due = [...timers];
        for (const [timer, run] of due) if (timers.delete(timer)) run();
      }
    },
    top: () => top,
    scrollTo: (value: number) => surface.top(value),
    at: place(TARGET),
  };
}

test("the server's answer comes while the chat scrolls to the message", () => {
  const chat = page();
  chat.state(room(1, 100), false);
  chat.viewport.go(TARGET, THREAD);
  chat.state(room(1, 101), true);
  chat.settle();
  expect(chat.top()).toBe(chat.at);
});

test("two states come one after the other", () => {
  const chat = page();
  chat.state(room(1, 100), false);
  chat.viewport.go(TARGET, THREAD);
  chat.state(room(1, 101), true);
  chat.state(room(1, 102), true);
  chat.settle();
  expect(chat.top()).toBe(chat.at);
});

test("the server's answer comes when an older page just brought the message", () => {
  const chat = page();
  chat.state(room(60, 100), false);
  chat.viewport.go(TARGET, THREAD);
  const all = room(1, 100);
  chat.viewport.sync(all, THREAD, 1, false);
  chat.viewport.older({
    t: "older",
    thread: THREAD,
    messages: all.messages.slice(0, 59),
    more: false,
  });
  chat.state(room(1, 101), true);
  chat.settle();
  expect(chat.top()).toBe(chat.at);
});

test("the reader left the message: a later state does not take them back", () => {
  const chat = page();
  chat.state(room(1, 100), false);
  chat.viewport.go(TARGET, THREAD);
  chat.settle();
  expect(chat.top()).toBe(chat.at);
  chat.scrollTo(2_000);
  chat.state(room(1, 101), true);
  chat.settle();
  expect(chat.top()).toBe(2_000);
});
