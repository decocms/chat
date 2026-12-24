// A thread opens at its first unread message ("N mensagens não lidas") from a copy of the room that has only a part of
// its messages: another thread than the open one comes with its newest 5 (Book.roomWindow), a saved room with less than
// the server has. The rest comes after the first draw. The page here is a list of rows with fixed heights, drawn and
// measured in the order of room-scope/controller.ts (sync, project, render, chatRendered).
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import {
  createChatViewport,
  UNREAD_TOP,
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
function phone(read: number, row: number, client = 600) {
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
  const asked: number[] = [];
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
    anchor() {
      const first = drawn.list.find((m) => place(m.id)! + row > 0);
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
    schedule: () => 0,
    cancel() {},
    readPoint: () => read,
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
    expect(chat.unread()).toEqual({ id: 24, count: 5 });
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

test("the unread messages come in many pages: the line is over the first one after each", () => {
  const chat = phone(8, 200);
  chat.state(lines(224, 228), true);
  chat.page(lines(124, 223), true);
  expect(chat.unread()).toEqual({ id: 124, count: 105 });
  // Nothing is over it but the "Carregando…" line.
  expect(chat.line()).toBe(OLDER);
  chat.viewport.loadOlder();
  chat.page(lines(24, 123), true);
  chat.viewport.loadOlder();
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

test("more unread messages than the chat draws: the reader keeps the place", () => {
  const chat = phone(8, 200);
  chat.state(lines(496, 500), true);
  for (const from of [396, 296, 196, 96]) {
    chat.viewport.loadOlder();
    const at = chat.place(chat.unread()!.id);
    chat.page(lines(from, from + 99), true);
    if (from === 196) expect(chat.place(296)).toBe(at);
  }
  expect(chat.unread()!.id).toBe(296);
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
