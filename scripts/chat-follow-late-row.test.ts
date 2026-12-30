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

function setup() {
  let height = 2100,
    top = 0,
    scroll = () => {},
    growth = () => {};
  const surface: ChatSurface = {
    connected: () => true,
    metrics: () => ({ top, height, client: CLIENT }),
    top(value) {
      top = Math.max(0, Math.min(value, height - CLIENT));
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
    gap: () => height - top - CLIENT,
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
