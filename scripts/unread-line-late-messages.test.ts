// A thread opens at its first unread message ("N mensagens não lidas") from a copy of the room that has only a part of
// its messages: another thread than the open one comes with its newest 5 (Book.roomWindow), a saved room with less than
// the server has. The rest comes after the first draw. The page here is a list of rows with fixed heights, drawn and
// measured in the order of room-scope/controller.ts (sync, project, render, chatRendered).
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import {
  createChatViewport,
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
function phone(read: number | undefined, row: number, client = 600) {
  let answered = read !== undefined,
    room: Room,
    top = 0,
    faces = 0,
    keep: KeepChat,
    generation = 0,
    below: ChatBelow = { show: false, count: 0, mentions: 0 },
    live = false,
    scrolled = () => {},
    grown = () => {};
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
    (drawn.list.some((m) => m.id === drawn.unread?.id) ? LINE + faces : 0);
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
      (line >= 0 && line <= index
        ? faces + (line === index && withLine ? 0 : LINE)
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
      const seen = drawn.list.filter(
          (m) => place(m.id)! + row > 0 && place(m.id)! < client,
        ),
        one = seen.at(edge === "last" ? -1 : 0);
      return one && { id: one.id, offset: place(one.id)! };
    },
    offset: (id) => place(id),
    divider: () => (drawn.unread ? place(drawn.unread.id, true) : undefined),
    message: () => null,
    listen(onscroll, ongrowth, _older) {
      scrolled = onscroll;
      grown = ongrowth;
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
    below: (value) => (below = value),
    notice() {},
    schedule: () => 0,
    cancel() {},
    readPoint: () => read,
    accountKnown: () => answered,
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
    /** The server's /api/me: the read point is known, and the open room is drawn again (RootRoomSession.represent). */
    account(point: number | undefined) {
      read = point;
      answered = true;
      // As the room's page does it: no new state of the room comes with it.
      const line = viewport.accountAnswered();
      if (line) project(line);
      frame();
    },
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
    below: () => below,
    /** The faces of who read the message over the line. */
    faces() {
      project(viewport.pinned() ? undefined : "stay");
      faces = 28;
      frame();
    },
    /** The same faces, and the account's answer draws the chat again before the first render's callback ran. */
    facesThenAnotherDraw() {
      project(viewport.pinned() ? undefined : "stay");
      faces = 28;
      grown();
      project("stay");
      frame();
    },
    unread: () => drawn.unread,
    line: () => surface.divider!(),
    place,
    gap: () => height() - top - client,
  };
}

for (const [name, row, client] of [
  ["tall", 200, 600],
  ["short", 60, 400],
] as const) {
  test(`older unread messages come after the open (${name}): nothing moves, the line is over the first one`, () => {
    const chat = phone(8, row, client);
    chat.state(lines(24, 28), true);
    expect(chat.unread()).toEqual({ id: 24, count: 5 });
    expect(chat.asked).toEqual([24]);
    // The line itself leaves the place between 23 and 24.
    const at = chat.place(25);
    chat.page(lines(1, 23));
    expect(chat.unread()).toEqual({ id: 9, count: 20 });
    expect(chat.place(25)).toBe(at);
  });

  test(`a second draw before the first one's callback (${name}): the line keeps its place`, () => {
    const chat = phone(8, row, client);
    chat.state(lines(1, 40), true, true);
    const at = chat.line();
    chat.facesThenAnotherDraw();
    expect(chat.line()).toBe(at);
  });

  test(`only read messages come after the open (${name}): the line keeps its place`, () => {
    const chat = phone(25, row, client);
    chat.state([...lines(24, 28)], true);
    chat.page(lines(1, 23));
    expect(chat.unread()).toEqual({ id: 26, count: 3 });
    // As near to the top as the end of the chat lets it.
    expect(chat.line()).toBe(Math.max(UNREAD_TOP, client - LINE - 3 * row));
  });

  test(`the saved copy lacks the newest messages (${name}): the line stays, the number goes up`, () => {
    const chat = phone(8, row, client);
    chat.state(lines(1, 11), false);
    const at = chat.line();
    chat.state(lines(1, 40), true, true);
    expect(chat.unread()).toEqual({ id: 9, count: 32 });
    expect(chat.line()).toBe(at);
    expect(chat.below().show).toBe(true);
  });

  test(`the saved copy lacks messages in the middle (${name}): the reader keeps the place`, () => {
    const chat = phone(8, row, client);
    chat.state([...lines(1, 8), ...lines(36, 40)], false);
    expect(chat.unread()!.id).toBe(36);
    // A reader at the end stays there. One above it keeps the first message on screen.
    const first = chat.gap() ? 8 : 40,
      at = chat.place(first);
    chat.state(lines(1, 40), true, true);
    expect(chat.unread()).toEqual({ id: 9, count: 32 });
    expect(chat.place(first)).toBe(at);
  });

  test(`the saved copy is all read and lacks the new messages (${name}): they join under it, ↓ counts them`, () => {
    const chat = phone(20, row, client);
    chat.state(lines(1, 20), false);
    expect(chat.unread()).toBeNull();
    expect(chat.gap()).toBe(0);
    const at = chat.place(20);
    chat.state(lines(1, 32), true, true);
    expect(chat.unread()).toEqual({ id: 21, count: 12 });
    expect(chat.place(20)).toBe(at);
    expect(chat.below()).toEqual({ show: true, count: 12, mentions: 0 });
    // A message that comes now does not move it either.
    chat.message(lines(33, 33)[0]!);
    expect(chat.place(20)).toBe(at);
    expect(chat.below().count).toBe(13);
  });
}

test("a short thread: the new messages are in view under the old ones", () => {
  const chat = phone(3, 60);
  chat.state(lines(1, 3), false);
  chat.state(lines(1, 5), true, true);
  expect(chat.unread()).toEqual({ id: 4, count: 2 });
  expect(chat.gap()).toBe(0);
  expect(chat.below().show).toBe(false);
});

test("the saved copy has the new messages: the first frame is at the first unread one, and ↓ counts what is below", () => {
  const chat = phone(20, 200);
  chat.state(lines(1, 32), false);
  expect(chat.unread()).toEqual({ id: 21, count: 12 });
  expect(chat.line()).toBe(UNREAD_TOP);
  // 21, 22 and a part of 23 are on screen.
  expect(chat.below()).toEqual({ show: true, count: 9, mentions: 0 });
  chat.scrollBy(400);
  expect(chat.below().count).toBe(7);
  const at = chat.place(23);
  chat.state(lines(1, 32), true, true);
  expect(chat.place(23)).toBe(at);
});

test("the unread line is near the end of the chat: the thread stays at its line", () => {
  // 68 px are under the fold.
  const chat = phone(20, 60, 740);
  chat.state(lines(1, 32), false);
  expect(chat.line()).toBe(UNREAD_TOP);
  chat.state(lines(1, 32), true, true);
  expect(chat.line()).toBe(UNREAD_TOP);
  expect(chat.gap()).toBe(68);
  expect(chat.below().show).toBe(true);
});

test("the faces of who read a message come over the line: the line keeps its place", () => {
  const chat = phone(20, 200);
  chat.state(lines(1, 32), false);
  chat.faces();
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("the server's state has nothing of what was drawn: the thread opens at its line", () => {
  const chat = phone(20, 200);
  chat.state(lines(11, 20), false);
  chat.state(lines(51, 110), true);
  expect(chat.unread()).toEqual({ id: 51, count: 60 });
  expect(chat.line()).toBeLessThanOrEqual(UNREAD_TOP);
  expect(chat.line()).toBeGreaterThanOrEqual(0);
  // The page before it has the rest: nothing moves.
  const at = chat.place(52);
  chat.page(lines(1, 50));
  expect(chat.unread()).toEqual({ id: 21, count: 90 });
  expect(chat.place(52)).toBe(at);
});

test("a copy with nothing of the thread: it opens at its line when the messages come", () => {
  const chat = phone(8, 200);
  chat.state([], false);
  chat.state(lines(1, 28), true, true);
  expect(chat.unread()).toEqual({ id: 9, count: 20 });
  expect(chat.line()).toBe(UNREAD_TOP);
});

test("a page asked before the server's answer comes after it: nothing moves", () => {
  const chat = phone(8, 60);
  chat.state(lines(64, 68), false);
  chat.viewport.loadOlder();
  const at = chat.place(66);
  chat.state(lines(9, 68), true);
  expect(chat.place(66)).toBe(at);
  chat.page(lines(1, 63), false, 64);
  expect(chat.unread()).toEqual({ id: 9, count: 60 });
  expect(chat.place(66)).toBe(at);
});

for (const [name, act] of [
  ["scrolled up", (chat) => chat.scrollBy(-20)],
  ["scrolled down", (chat) => chat.scrollBy(120)],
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

test("messages that came in a hidden tab: the next one does not move the line to what you read before", () => {
  // Read up to 100 when the thread opened; 101-110 came while it was on screen.
  const chat = phone(100, 60);
  chat.state(lines(90, 100), true, true);
  for (let id = 101; id <= 110; id++) chat.message(lines(id, id)[0]!);
  expect(chat.unread()).toBeNull();
  chat.viewport.visibility(false);
  for (let id = 111; id <= 113; id++) chat.message(lines(id, id)[0]!);
  chat.viewport.visibility(true);
  chat.message(lines(114, 114)[0]!);
  expect(chat.unread()).toEqual({ id: 111, count: 4 });
});

// The app starts from the account's saved copy: a thread can open before /api/me says what you had read. The line must
// be the one of an open that knew it.
type Phone = ReturnType<typeof phone>;
const mineOf = (id: number) => ({ ...lines(id, id)[0]!, author: ME });
/** The same steps twice: the account known at the open, and its answer after them. */
function both(read: number, steps: (p: Phone) => void) {
  const known = phone(read, 40, 400);
  steps(known);
  const late = phone(undefined, 40, 400);
  steps(late);
  expect(late.unread()).toBeNull();
  const last = late.place(22);
  late.account(read);
  expect(late.place(22)).toBe(last); // no message moves
  return { known: known.unread(), late: late.unread() };
}
test("late account: the line comes before the room is live", () => {
  const { known, late } = both(10, (p) => p.state(lines(1, 22), false));
  expect(late).toEqual({ id: 11, count: 12 });
  expect(late).toEqual(known);
});
test("late account: the line comes after the room is live", () => {
  const { known, late } = both(10, (p) => {
    p.state(lines(1, 22), false);
    p.state(lines(1, 22), true);
  });
  expect(late).toEqual({ id: 11, count: 12 });
  expect(late).toEqual(known);
});
test("late account: a line far above the end is drawn, and no message moves", () => {
  // 90 unread messages, and the chat draws 8 rows (`size`): at its end, and with the reader above it.
  for (const up of [0, 120]) {
    const p = phone(undefined, 40, 400);
    p.state(lines(1, 100), true);
    if (up) p.scrollBy(-up);
    const at = p.place(97);
    p.account(10);
    expect(p.unread()).toEqual({ id: 11, count: 90 });
    expect(p.place(11)).toBeDefined(); // the row under the line is in the page
    expect(p.place(97)).toBe(at);
  }
});
test("late account: everything was read, so no line", () => {
  const { known, late } = both(22, (p) => p.state(lines(1, 22), true));
  expect(late).toBeNull();
  expect(late).toEqual(known);
});
test("late account: no line over messages that came while you looked, from someone else or from you", () => {
  const { known, late } = both(22, (p) => {
    p.state(lines(1, 22), true);
    p.message(lines(23, 23)[0]!);
    p.message(mineOf(24));
    p.message(lines(25, 25)[0]!);
  });
  expect(late).toBeNull();
  expect(late).toEqual(known);
});
test("late account: with unread ones at the open, the line is over the first of them, and yours is not counted", () => {
  const { known, late } = both(10, (p) => {
    p.state(lines(1, 22), true);
    p.message(lines(23, 23)[0]!);
    p.message(mineOf(24));
  });
  expect(late).toEqual({ id: 11, count: 13 });
  expect(late).toEqual(known);
});
test("a room that the account did not have, and that you join while it is open, gets no line", () => {
  const p = phone(undefined, 40, 400);
  p.state(lines(1, 22), true);
  p.account(undefined); // the account answers, without the room
  p.message(lines(23, 23)[0]!);
  p.account(0); // you joined: now it has the room
  expect(p.unread()).toBeNull();
  p.account(10);
  expect(p.unread()).toBeNull();
});
