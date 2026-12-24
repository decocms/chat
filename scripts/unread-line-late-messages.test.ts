// A thread opens at its first unread message ("N mensagens não lidas") from a copy of the room that has only a part of
// its messages: another thread than the open one comes with its newest 5 (Book.roomWindow), a saved room with less than
// the server has. When the app knows that it lacks some of them, the thread shows loading rows and draws once; the rest
// can also come after the first draw. The page here is a list of rows with fixed heights, drawn and
// measured in the order of room-scope/controller.ts (sync, project, render, chatRendered).
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import {
  createChatViewport,
  NEWS_WAIT_MS,
  UNREAD_TOP,
  type ChatBelow,
  type ChatSurface,
  type KeepChat,
} from "../web/features/chat-viewport/controller";
import { createChatSurface } from "../web/features/chat-viewport/surface";
import { createChatPresentation } from "../web/features/chat-viewport/presentation";

const ME = "ana@example.test",
  BRUNO = "bruno@example.test",
  THREAD = "t1",
  LINE = 40,
  OLDER = 30;
const lines = (from: number, to: number) =>
  Array.from(
    { length: to - from + 1 },
    (_, index) =>
      ({
        id: from + index,
        thread: THREAD,
        author: BRUNO,
        ts: from + index,
        text: `line ${from + index}`,
      }) as Message,
  );

/** `read`: the newest message you had read. `row`: the height of a message (5 of 60 fit a phone, 5 of 200 do not). */
function phone(
  read: number,
  row: number,
  client = 600,
  newest?: { room: number; thread: number },
) {
  let room: Room,
    top = 0,
    keep: KeepChat,
    generation = 0,
    live = false,
    scrolled = () => {},
    grown = () => {},
    touched = () => {};
  type Drawn = ReturnType<typeof viewport.selection>;
  let drawn: Drawn = {
    list: [],
    previous: undefined,
    more: false,
    unread: null,
  };
  const asked: number[] = [],
    timers = new Map<number, { run: () => void; ms: number }>();
  let timer = 0,
    below: ChatBelow | undefined;
  const rows = () =>
    (drawn.more ? OLDER : 0) +
    drawn.list.length * row +
    (drawn.list.some((m) => m.id === drawn.unread?.id) ? LINE : 0);
  const height = () => Math.max(client, rows());
  /** The top of a message (its line above it, if it has one) from the chat's top. */
  const place = (id: number, withLine = false) => {
    const index = drawn.list.findIndex((m) => m.id === id);
    if (index < 0) return undefined;
    const line = drawn.list.findIndex((m) => m.id === drawn.unread?.id);
    // A short chat is at the foot (Chat.svelte, `mt-auto`).
    return (
      height() -
      rows() +
      (drawn.more ? OLDER : 0) +
      index * row +
      (line >= 0 && (line < index || (line === index && !withLine))
        ? LINE
        : 0) -
      top
    );
  };
  const surface: ChatSurface = {
    connected: () => true,
    metrics: () => ({ top, height: height(), client }),
    top(value) {
      top = Math.max(0, Math.min(value, height() - client));
    },
    anchor(edge) {
      const inView = drawn.list.filter(
          (m) => place(m.id)! + row > 0 && place(m.id)! < client,
        ),
        first = edge === "last" ? inView.at(-1) : inView[0];
      return first && { id: first.id, offset: place(first.id)! };
    },
    offset: (id) => place(id),
    divider: () => (drawn.unread ? place(drawn.unread.id, true) : undefined),
    message: () => null,
    listen(onscroll, ongrowth, _older, ontouched) {
      scrolled = onscroll;
      grown = ongrowth;
      touched = ontouched;
      return () => {};
    },
  };
  const viewport = createChatViewport({
    current: () => true,
    send(command) {
      if (command.t === "older") asked.push(command.before ?? 0);
      return true;
    },
    size: () => 8,
    render: (value) => project(value),
    selectThread() {},
    notice() {},
    schedule: (run, ms) => (timers.set(++timer, { run, ms }), timer),
    cancel: (id) => void timers.delete(id as number),
    readPoint: () => read,
    ...(newest ? { newest: () => newest } : {}),
    below: (value) => (below = value),
  });
  const presentation = createChatPresentation(viewport);
  function project(value: KeepChat) {
    keep = value;
    if (keep !== "stay" && keep !== "anchor" && keep !== true)
      viewport.followLatest();
    presentation.capture(keep, true);
  }
  /** The frame: the DOM, the observer's growth(), the render's callback, then the browser's scroll event. */
  function frame() {
    const before = top;
    drawn = viewport.selection();
    top = Math.min(top, height() - client);
    grown();
    presentation.rendered(true);
    if (top !== before) scrolled();
  }
  function sync(fresh: boolean, historyStart?: number) {
    const changed = viewport.sync(room, THREAD, 1, live, fresh, historyStart);
    if (changed) presentation.reset();
    viewport.attach(surface);
    viewport.ensureFilled();
    project(
      viewport.pinned()
        ? undefined
        : fresh || historyStart !== undefined
          ? "anchor"
          : "stay",
    );
  }
  return {
    viewport,
    asked,
    /** A `state`: the copy on this phone (live false), or the server's answer. */
    state(messages: Message[], isLive: boolean, whole = false) {
      live = isLive;
      room = {
        id: "r1",
        me: ME,
        members: [ME, BRUNO],
        messages,
        epics: [{ id: THREAD, title: "Tema", tasks: [] }],
        full: whole ? [THREAD] : [],
        acks: [],
        book: {},
      } as unknown as Room;
      sync(generation++ > 0);
      // The transition of the server's answer.
      if (isLive) project(viewport.pinned() ? "stay" : "anchor");
      frame();
    },
    /** A page of older messages, as root-room/session.ts gives it: the room, then its transition. */
    page(messages: Message[], more = false, before = room.messages[0]!.id) {
      const have = new Set(room.messages.map((m) => m.id)),
        start = viewport.historyStart({
          thread: THREAD,
          before,
          dataOnly: false,
        });
      room = {
        ...room,
        messages: [
          ...messages.filter((m) => !have.has(m.id)),
          ...room.messages,
        ],
      };
      sync(false, start);
      viewport.older({ t: "older", thread: THREAD, messages, more }, before);
      frame();
    },
    /** You go to the main chat. */
    leave() {
      viewport.sync(room, "main", 1, live, false);
    },
    message(m: Message) {
      room = { ...room, messages: [...room.messages, m] };
      sync(false);
      project(viewport.pinned() ? undefined : "stay");
      frame();
    },
    scrollBy(px: number) {
      surface.top(top + px);
      scrolled();
    },
    touch: () => touched(),
    /** The page's timers that are due within `ms`. */
    later(ms: number) {
      for (const [id, due] of [...timers])
        if (due.ms <= ms) {
          timers.delete(id);
          due.run();
        }
      frame();
    },
    waits: () => !!drawn.waits,
    drawn: () => drawn.list.map((m) => m.id),
    below: () => below,
    unread: () => drawn.unread,
    line: () => surface.divider!(),
    place,
    gap: () => height() - top - client,
  };
}

for (const [name, row] of [
  ["taller than the screen", 200],
  ["shorter than the screen", 60],
] as const) {
  test(`older unread messages come after the open (${name}): the thread is at its first unread one`, () => {
    const chat = phone(8, row);
    chat.state(lines(24, 28), true);
    // The first unread message can be an older one: no list that is not whole, then one drawing.
    expect(chat.waits()).toBe(true);
    expect(chat.drawn()).toEqual([]);
    expect(chat.asked).toEqual([24]);
    chat.page(lines(1, 23));
    expect(chat.unread()).toEqual({ id: 9, count: 20 });
    expect(chat.line()).toBe(UNREAD_TOP);
  });

  test(`only read messages come after the open (${name}): the line keeps its place`, () => {
    const chat = phone(25, row);
    chat.state([...lines(24, 28)], true);
    chat.page(lines(1, 23));
    expect(chat.unread()).toEqual({ id: 26, count: 3 });
    // As near to the top as the end of the chat lets it.
    expect(chat.line()).toBe(Math.max(UNREAD_TOP, 600 - LINE - 3 * row));
  });

  test(`the saved copy lacks the newest messages (${name}): the line stays`, () => {
    const chat = phone(8, row);
    chat.state(lines(1, 11), false);
    chat.state(lines(1, 40), true, true);
    expect(chat.unread()).toEqual({ id: 9, count: 32 });
    expect(chat.line()).toBe(UNREAD_TOP);
  });

  test(`the saved copy lacks messages in the middle (${name}): the line goes over the first one`, () => {
    const chat = phone(8, row);
    chat.state([...lines(1, 8), ...lines(36, 40)], false);
    expect(chat.unread()!.id).toBe(36);
    chat.state(lines(1, 40), true, true);
    expect(chat.unread()).toEqual({ id: 9, count: 32 });
    expect(chat.line()).toBe(UNREAD_TOP);
  });
}

test("the unread messages come in many pages: the thread draws once, at the first one", () => {
  const chat = phone(8, 200);
  chat.state(lines(224, 228), true);
  chat.page(lines(124, 223), true);
  expect(chat.waits()).toBe(true);
  chat.page(lines(24, 123), true);
  expect(chat.waits()).toBe(true);
  expect(chat.asked).toEqual([224, 124, 24]);
  chat.page(lines(1, 23));
  expect(chat.unread()).toEqual({ id: 9, count: 220 });
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("a page asked before the server's answer comes after it: the line does not wait for the next page", () => {
  const chat = phone(8, 60);
  chat.state(lines(64, 68), false);
  chat.viewport.loadOlder();
  chat.state(lines(9, 68), true);
  chat.viewport.loadOlder();
  expect(chat.asked).toEqual([64, 9]);
  chat.page(lines(1, 63), false, 64);
  expect(chat.unread()).toEqual({ id: 9, count: 60 });
  expect(chat.line()).toBe(UNREAD_TOP);
  chat.page(lines(1, 8), false, 9);
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("more unread messages than the chat draws: the line is over the oldest that it draws, and the reader keeps the place", () => {
  const chat = phone(8, 200);
  chat.state(lines(496, 500), true);
  for (const from of [396, 296, 196]) chat.page(lines(from, from + 99), true);
  // It does not wait for the messages that it would not draw.
  expect(chat.waits()).toBe(false);
  expect(chat.unread()).toEqual({ id: 204, count: 297 });
  expect(chat.line()).toBe(UNREAD_TOP);
  chat.viewport.loadOlder();
  chat.page(lines(96, 195), true);
  expect(chat.unread()!.id).toBe(204);
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("the saved copy is behind the account: loading rows, then one drawing at the first unread message", () => {
  const chat = phone(10, 200, 600, { room: 13, thread: 13 });
  chat.state(lines(1, 10), false, true);
  expect(chat.waits()).toBe(true);
  expect(chat.drawn()).toEqual([]);
  expect(chat.unread()).toBeNull();
  chat.state(lines(1, 13), true, true);
  expect(chat.waits()).toBe(false);
  expect(chat.unread()).toEqual({ id: 11, count: 3 });
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("a saved copy with all that the account knows draws at once", () => {
  const chat = phone(10, 200, 600, { room: 13, thread: 13 });
  chat.state(lines(1, 13), false, true);
  expect(chat.waits()).toBe(false);
  expect(chat.unread()).toEqual({ id: 11, count: 3 });
});

test("a thread does not wait for ever: with no answer it draws what this device has", () => {
  const chat = phone(10, 200, 600, { room: 13, thread: 13 });
  chat.state(lines(1, 10), false, true);
  chat.later(NEWS_WAIT_MS - 1);
  expect(chat.waits()).toBe(true);
  chat.later(NEWS_WAIT_MS);
  expect(chat.waits()).toBe(false);
  expect(chat.drawn().at(-1)).toBe(10);
  // The answer comes at last: the thread goes to its unread line, as before.
  chat.state(lines(1, 13), true, true);
  expect(chat.unread()).toEqual({ id: 11, count: 3 });
});

test("a page that brings nothing older ends the wait", () => {
  const chat = phone(8, 200);
  chat.state(lines(24, 28), true);
  chat.page([], true);
  expect(chat.waits()).toBe(false);
  expect(chat.unread()).toEqual({ id: 24, count: 5 });
  expect(chat.asked).toEqual([24]);
});

test("a thread that you left while it waited is not read", () => {
  const chat = phone(8, 200);
  chat.state(lines(24, 28), true);
  expect(chat.viewport.opensAfter(THREAD)).toBe(8);
  chat.leave();
  expect(chat.viewport.opensAfter(THREAD)).toBe(8);
});

test("the ↓ button is there from the open when unread messages are under the fold, with their number", () => {
  const chat = phone(8, 200);
  chat.state(lines(1, 12), true, true);
  expect(chat.line()).toBe(UNREAD_TOP);
  // 9, 10 and a part of 11 are in view.
  expect(chat.below()).toEqual({ show: true, count: 1, mentions: 0 });
  chat.scrollBy(10_000);
  expect(chat.below()!.show).toBe(false);
  // All of them fit: no button.
  const short = phone(8, 60);
  short.state(lines(1, 12), true, true);
  expect(short.below()?.show ?? false).toBe(false);
});

for (const [name, act] of [
  ["scrolled up", (chat) => chat.scrollBy(-20)],
  ["scrolled down", (chat) => chat.scrollBy(120)],
  ["touched the page", (chat) => chat.touch()],
] as [string, (chat: ReturnType<typeof phone>) => void][])
  test(`a reader who ${name} is not moved by the messages that come`, () => {
    const chat = phone(24, 200);
    chat.state(lines(24, 28), true);
    act(chat);
    const at = chat.place(25);
    chat.page(lines(1, 23));
    expect(chat.place(25)).toBe(at);
  });

test("a new message does not move a reader at the unread line", () => {
  const chat = phone(8, 200);
  chat.state(lines(1, 28), true, true);
  chat.message(lines(29, 29)[0]!);
  chat.message(lines(30, 30)[0]!);
  expect(chat.unread()).toEqual({ id: 9, count: 22 });
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("a reader who scrolled the saved copy is not moved by the server's answer", () => {
  const chat = phone(8, 200);
  chat.state(lines(1, 14), false);
  chat.scrollBy(120);
  const at = chat.place(10);
  chat.state(lines(1, 16), true, true);
  expect(chat.place(10)).toBe(at);
});

test("messages in the middle that the saved copy lacked do not move a reader who scrolled", () => {
  const chat = phone(8, 200);
  chat.state([...lines(1, 12), ...lines(36, 40)], false);
  chat.scrollBy(900);
  const at = chat.place(36);
  chat.state(lines(1, 40), true, true);
  expect(chat.place(36)).toBe(at);
});

test("the line's place does not have the slide of a page that takes the place of its picture", () => {
  const drawn = (slide: number) => {
    const rect = (top: number) => () => ({ top });
    const element = {
      isConnected: true,
      clientHeight: 600,
      getClientRects: () => [{}],
      getBoundingClientRect: rect(100),
      firstElementChild: {},
      querySelector: () => ({ getBoundingClientRect: rect(148 + slide) }),
      ownerDocument: {
        defaultView: {
          getComputedStyle: () => ({
            transform: slide ? `matrix(1, 0, 0, 1, 0, ${slide})` : "none",
          }),
        },
      },
    } as unknown as HTMLElement;
    return createChatSurface(element).divider!();
  };
  const kept = globalThis.DOMMatrixReadOnly;
  globalThis.DOMMatrixReadOnly = class {
    m42: number;
    constructor(text: string) {
      this.m42 = Number(text.slice(7, -1).split(",")[5]);
    }
  } as unknown as typeof DOMMatrixReadOnly;
  try {
    expect(drawn(0)).toBe(48);
    expect(drawn(50)).toBe(48);
  } finally {
    globalThis.DOMMatrixReadOnly = kept;
  }
});

test("nothing unread: the thread is at its end before and after the older messages", () => {
  const chat = phone(28, 200);
  chat.state(lines(24, 28), true);
  expect(chat.gap()).toBe(0);
  chat.page(lines(1, 23));
  expect(chat.unread()).toBeNull();
  expect(chat.gap()).toBe(0);
});

test("a reader who went to the end stays there, also when the room is read again", () => {
  const chat = phone(8, 200);
  chat.state(lines(1, 28), true, true);
  expect(chat.line()).toBe(UNREAD_TOP);
  chat.scrollBy(10_000);
  chat.message(lines(29, 29)[0]!);
  expect(chat.gap()).toBe(0);
  chat.state(lines(1, 30), true, true);
  expect(chat.gap()).toBe(0);
});
