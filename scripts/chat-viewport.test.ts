import { expect, test } from "bun:test";
import { Window } from "happy-dom";
import { createChatSurface } from "../web/features/chat-viewport/surface";
import {
  ASK_LIFE_MS,
  type Room,
  type RoomEvent,
  type Message,
} from "../shared/room";
import { reduceRoom } from "../shared/replica/reduce";
import { REPLICA_MAX_MESSAGES, savedRoom } from "../shared/replica/storage";
import type { RoomCommand } from "../shared/commands";
import { foldMessages, standaloneLines } from "../web/features/chat/model";
import { replyIndex } from "../web/features/chat-interactive/eligibility";
import {
  approvedPermission,
  askLines,
  heldByComposer,
} from "../web/features/composer/asks";
import { createChatPresentation } from "../web/features/chat-viewport/presentation";
import {
  CHAT_WINDOW_PHONE,
  createChatViewport,
  type ChatViewport,
  type ChatSurface,
  type KeepChat,
} from "../web/features/chat-viewport/controller";
const message = (id: number): Message => ({
  id,
  thread: "main",
  text: String(id),
  author: "a@test",
  ts: id,
});
const room = (count = 120): Room => ({
  id: "aaaaaa",
  me: "a@test",
  book: { title: "Room", owner: "a@test" },
  members: ["a@test"],
  epics: [{ id: "other", title: "Other", tasks: [] }],
  messages: Array.from({ length: count }, (_, index) => message(index + 1)),
  typing: {},
  online: [],
  suggestions: [],
});
function clock() {
  let id = 0;
  const timers = new Map<number, () => void>();
  return {
    schedule(callback: () => void) {
      const token = ++id;
      timers.set(token, callback);
      return token;
    },
    cancel(value: unknown) {
      if (typeof value === "number") timers.delete(value);
    },
    flush() {
      for (const [key, callback] of [...timers])
        if (timers.delete(key)) callback();
    },
    queued() {
      return timers.size;
    },
  };
}
function harness(count = 120, size?: () => number) {
  let current = true,
    queued = true,
    draw = false,
    value = room(count),
    selected = "main",
    generation = 1,
    scroll = () => {},
    growth = () => {},
    older = () => {},
    revealHook = () => {},
    centered = true,
    listeners = 0;
  const time = clock(),
    commands: RoomCommand[] = [],
    renders: KeepChat[] = [],
    notices: string[] = [],
    revealed: number[] = [],
    highlighted: number[] = [],
    instant: number[] = [],
    visible = new Set<number>();
  const metrics = { top: 900, height: 1000, client: 100 };
  const surface: ChatSurface = {
    connected: () => current,
    metrics: () => ({ ...metrics }),
    top(next) {
      metrics.top = Math.max(
        0,
        Math.min(next, metrics.height - metrics.client),
      );
    },
    message(id) {
      return visible.has(id)
        ? {
            reveal(now) {
              (now ? instant : revealed).push(id);
              revealHook();
            },
            highlight() {
              highlighted.push(id);
            },
            centered: () => centered,
          }
        : null;
    },
    listen(onScroll, onGrowth, onOlder) {
      listeners++;
      scroll = onScroll;
      growth = onGrowth;
      older = onOlder;
      return () => {
        listeners--;
      };
    },
  };
  let view: ChatViewport;
  view = createChatViewport({
    current: () => current,
    send(command) {
      commands.push(command);
      return queued;
    },
    render(keep) {
      renders.push(keep);
      if (draw) {
        visible.clear();
        for (const item of view.selection().list) visible.add(item.id);
      }
    },
    selectThread(thread) {
      selected = thread;
      view.sync(value, selected, generation, true);
      view.attach(surface);
    },
    notice(kind) {
      notices.push(kind);
    },
    schedule: time.schedule,
    cancel: time.cancel,
    size,
  });
  view.sync(value, selected, generation, true);
  view.attach(surface);
  return {
    view,
    time,
    commands,
    renders,
    notices,
    revealed,
    highlighted,
    instant,
    visible,
    centered(next: boolean) {
      centered = next;
    },
    metrics,
    surface,
    // The DOM surface's observer reports the older line within 150px of the top.
    scroll: () => {
      scroll();
      if (metrics.top < 150) older();
    },
    older: () => older(),
    growth: () => growth(),
    captureGrowth: () => growth,
    onReveal(callback: () => void) {
      revealHook = callback;
    },
    draw(next: boolean) {
      draw = next;
    },
    listeners: () => listeners,
    current(next: boolean) {
      current = next;
    },
    queued(next: boolean) {
      queued = next;
    },
    sync(
      next: Room,
      fresh = false,
      thread = selected,
      nextGeneration = generation,
    ) {
      value = next;
      selected = thread;
      generation = nextGeneration;
      view.sync(value, selected, generation, true, fresh);
      view.attach(surface);
    },
  };
}
test("window grows sixty locally then requests actual older boundary, preserving privacy-filtered selection", () => {
  const h = harness();
  expect(h.view.selection().list).toHaveLength(60);
  expect(h.view.selection().list[0]?.id).toBe(61);
  h.view.loadOlder();
  expect(h.view.selection().list).toHaveLength(120);
  expect(h.commands).toHaveLength(0);
  h.view.loadOlder();
  expect(h.commands).toEqual([{ t: "older", thread: "main", before: 1 }]);
  h.view.dispose();
});
test("repeated viewport selections reuse the current room projection without rescanning history", () => {
  const h = harness();
  let reads = 0;
  const value = room(1200);
  value.messages = new Proxy(value.messages, {
    get(target, key, receiver) {
      if (typeof key === "string" && /^\d+$/.test(key)) reads++;
      return Reflect.get(target, key, receiver);
    },
  });
  h.sync(value);
  expect(h.view.selection().list.map((m) => m.id)).toEqual(
    Array.from({ length: 60 }, (_, i) => i + 1141),
  );
  reads = 0;
  for (let i = 0; i < 20; i++) {
    expect(h.view.selection().list[0]?.id).toBe(1141);
  }
  expect(reads).toBe(0);
  h.view.loadOlder();
  expect(h.view.selection().list[0]?.id).toBe(1081);
  expect(reads).toBe(0);
  // A new snapshot (even if the same message array) owns its own projection.
  h.sync({ ...value, acks: [] });
  reads = 0;
  expect(h.view.selection().list[0]?.id).toBe(1081);
  expect(reads).toBeGreaterThan(0);
  h.sync({ ...value, receipts: [] });
  reads = 0;
  h.view.selection();
  expect(reads).toBeGreaterThan(0);
  h.view.dispose();
});
test("a new snapshot discards the cached projection even when the room and thread are the same", () => {
  const h = harness();
  const ask: Message = {
    ...message(2),
    author: "a@test",
    kind: "agent",
    text: "⏸ Seu Claude pede permissão: **Bash** · Test",
    choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
    ts: Date.now(), // a question older than ASK_LIFE_MS is closed by its age
  };
  const reply: Message = { ...message(3), text: "Aprovar", reply_to: 2 };
  const other = { ...message(4), thread: "other" };
  const value = {
    ...room(0),
    members: ["a@test", "b@test"],
    messages: [message(1), ask, other],
  };
  const ids = () => h.view.selection().list.map((message) => message.id);
  h.sync(value);
  expect(ids()).toEqual([1]); // The open ask is in the composer.
  const answered = { ...value, messages: [message(1), ask, reply, other] };
  h.sync(answered);
  expect(ids()).toEqual([1, 2]); // The reply closes the ask; its compact line is now visible.
  h.sync(answered, false, "other");
  expect(ids()).toEqual([4]);
  h.sync({ ...answered, me: "b@test" }, true, "main", 2);
  expect(ids()).toEqual([1]); // Neither the private ask nor its reply leaks across accounts.
  h.sync({ ...value, me: "b@test", members: ["a@test"] });
  expect(ids()).toEqual([]);
  h.view.dispose();
});
test("a question that passes ASK_LIFE_MS shows its line without a room update", async () => {
  const h = harness();
  const ask: Message = {
    ...message(2),
    author: "a@test",
    kind: "agent",
    text: "⏸ Seu Claude pede permissão: **Bash** · Test",
    choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
    ts: Date.now() - ASK_LIFE_MS + 20,
  };
  const value = {
    ...room(0),
    members: ["a@test", "b@test"],
    messages: [message(1), ask],
  };
  const ids = () => h.view.selection().list.map((message) => message.id);
  h.sync(value);
  expect(ids()).toEqual([1]); // The composer holds the question.
  const renders = h.renders.length;
  await Bun.sleep(40);
  // The same snapshot: only the deadline's timer draws the line.
  h.time.flush();
  expect(h.renders.slice(renders)).toEqual(["stay"]);
  expect(ids()).toEqual([1, 2]);
  h.view.dispose();
});
test("an origin loaded in the next snapshot updates the visibility of its reply", () => {
  const h = harness();
  const reply = { ...message(3), reply_to: 2, author: "b@test" };
  const value = {
    ...room(0),
    members: ["a@test", "b@test"],
    messages: [message(1), reply],
  };
  h.sync(value);
  expect(h.view.selection().list.map((message) => message.id)).toEqual([1, 3]);
  const ask: Message = {
    ...message(2),
    author: "b@test",
    kind: "agent",
    text: "⏸ Seu Claude pede permissão: **Bash** · Test",
    choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
    ts: Date.now(), // a question older than ASK_LIFE_MS is closed by its age
  };
  h.sync({ ...value, origins: [ask] });
  expect(h.view.selection().list.map((message) => message.id)).toEqual([1]);
  h.view.dispose();
});
test("a phone draws eight messages, and eight more per scroll-back step (Gimenes #6050, #6064)", () => {
  const h = harness(120, () => CHAT_WINDOW_PHONE);
  expect(CHAT_WINDOW_PHONE).toBe(8);
  expect(h.view.selection().list).toHaveLength(8);
  expect(h.view.selection().list[0]?.id).toBe(113);
  h.view.loadOlder();
  expect(h.view.selection().list).toHaveLength(16);
  expect(h.commands).toHaveLength(0);
  h.view.dispose();
});
test("the older line in view draws the next step, and not during a jump (Gimenes #6064, #6078)", () => {
  const h = harness(120, () => CHAT_WINDOW_PHONE);
  // Eight short messages do not fill the chat: the line stays in view, and each report draws one more step.
  h.older();
  expect(h.view.selection().list).toHaveLength(16);
  h.older();
  expect(h.view.selection().list).toHaveLength(24);
  // A jump owns the position: the line in view does not move the window.
  h.visible.add(30);
  h.view.go(30);
  const during = h.view.selection().list.length;
  h.older();
  expect(h.view.selection().list.length).toBe(during);
  h.view.dispose();
});
test("fresh partial snapshot invalidates completed history and permits one initial fill", () => {
  const h = harness(5);
  h.view.ensureFilled();
  h.view.ensureFilled();
  expect(h.commands).toHaveLength(1);
  h.view.older({ t: "older", thread: "main", messages: [], more: false });
  h.view.ensureFilled();
  expect(h.commands).toHaveLength(1);
  h.sync(room(5), true);
  h.view.ensureFilled();
  h.view.ensureFilled();
  expect(h.commands).toHaveLength(2);
  h.view.dispose();
});
test("prepend anchoring preserves location, growth pins only at bottom, and upward scroll unpins", () => {
  const h = harness();
  const before = h.view.capture();
  h.metrics.height = 1300;
  h.view.afterRender(true, before);
  expect(h.metrics.top).toBe(1200);
  h.metrics.height = 1500;
  h.growth();
  expect(h.metrics.top).toBe(1400);
  h.metrics.top = 400;
  h.scroll();
  expect(h.view.pinned()).toBe(false);
  h.metrics.height = 1700;
  h.growth();
  expect(h.metrics.top).toBe(400);
  const reading = h.view.capture();
  h.metrics.height = 1800;
  h.view.afterRender("stay", reading);
  expect(h.metrics.top).toBe(400);
  h.metrics.top = 1700;
  h.scroll();
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});
test("content growth moving the bottom does not itself unpin the reader", () => {
  const h = harness();
  h.metrics.height = 1500;
  h.scroll();
  expect(h.view.pinned()).toBe(true);
  h.growth();
  expect(h.metrics.top).toBe(1400);
  h.view.dispose();
});
test("message search performs at most fifteen readonly pages and reports not found", () => {
  const h = harness(5);
  h.view.go(5000);
  for (let index = 0; index < 15; index++)
    h.view.older({ t: "older", thread: "main", messages: [], more: true });
  expect(h.commands).toHaveLength(15);
  expect(h.notices.at(-1)).toBe("missing");
  h.view.dispose();
});
test("late message reveal and deferred attention cannot cross connection/account replacement", () => {
  const h = harness(5);
  h.view.go(5000);
  const next = { ...room(5), messages: [...room(5).messages, message(5000)] };
  h.sync(next);
  h.view.older({
    t: "older",
    thread: "main",
    messages: [message(5000)],
    more: false,
  });
  h.visible.add(5000);
  let attention = 0;
  h.view.defer(() => attention++, 400);
  h.sync({ ...room(5), me: "b@test", members: ["b@test"] }, false, "main", 2);
  h.time.flush();
  expect(h.revealed).toEqual([]);
  expect(attention).toBe(0);
  expect(h.listeners()).toBe(1);
  h.view.dispose();
  expect(h.listeners()).toBe(0);
});
test("refused or missing page releases ownership for explicit retry without automatic resends", () => {
  const h = harness(5);
  h.queued(false);
  h.view.go(999);
  expect(h.notices.at(-1)).toBe("offline");
  h.queued(true);
  h.view.go(999);
  expect(h.commands).toHaveLength(2);
  h.time.flush();
  expect(h.commands).toHaveLength(2);
  expect(h.notices.at(-1)).toBe("offline");
  h.view.go(999);
  expect(h.commands).toHaveLength(3);
  h.view.dispose();
});
test("thread switch cancels old pending reads and detached observer callbacks remain inert", () => {
  const h = harness(5);
  h.view.ensureFilled();
  const oldGrowth = h.captureGrowth();
  h.sync(room(5), false, "other");
  h.view.ensureFilled();
  expect(h.commands.at(-1)).toEqual({ t: "older", thread: "other", before: 0 });
  h.view.dispose();
  const before = h.metrics.top;
  oldGrowth();
  h.time.flush();
  expect(h.metrics.top).toBe(before);
  expect(h.listeners()).toBe(0);
});
test("loaded off-window message expands only as needed then reveals/highlights and unpins", () => {
  const h = harness();
  h.draw(true);
  h.view.go(1);
  expect(h.view.selection().list).toHaveLength(21);
  expect(h.revealed).toEqual([1]);
  expect(h.highlighted).toEqual([1]);
  expect(h.view.pinned()).toBe(false);
  expect(h.commands).toHaveLength(0);
  h.view.dispose();
});
test("scrolling through cached history keeps the window bounded in both directions", () => {
  const h = harness(1200);
  const ids = () => h.view.selection().list.map((item) => item.id);
  for (let i = 0; i < 20; i++) {
    h.view.loadOlder();
    expect(ids().length).toBeLessThanOrEqual(300);
  }
  expect(ids()[0]).toBe(1);
  expect(ids().at(-1)).toBe(300);
  expect(h.view.pinned()).toBe(false);
  for (let i = 0; i < 20; i++) {
    h.metrics.top = h.metrics.height - h.metrics.client;
    h.scroll();
    expect(ids().length).toBeLessThanOrEqual(300);
  }
  expect(ids().at(-1)).toBe(1200);
  h.view.dispose();
});
test("an older server page slides a full window instead of hiding the page", () => {
  const h = harness(600);
  const recent = room(600).messages.slice(300);
  h.sync({ ...room(600), messages: recent });
  for (let i = 0; i < 4; i++) h.view.loadOlder();
  expect(h.view.selection().list[0].id).toBe(301);
  h.view.loadOlder();
  expect(h.commands.at(-1)).toEqual({
    t: "older",
    thread: "main",
    before: 301,
  });
  const older = room(600).messages.slice(200, 300);
  h.sync({ ...room(600), messages: [...older, ...recent] });
  h.view.older({ t: "older", thread: "main", messages: older, more: true });
  const list = h.view.selection().list;
  expect(list).toHaveLength(300);
  expect(list[0].id).toBe(201);
  expect(list.at(-1)?.id).toBe(500);
  expect(h.renders.at(-1)).toBe("anchor");
  h.view.dispose();
});
test("a sliding window restores the visible message offset, not the old total height", () => {
  const h = harness(1200);
  for (let i = 0; i < 4; i++) h.view.loadOlder();
  const id = h.view.selection().list[0].id;
  h.surface.anchor = () => ({ id, offset: 12 });
  h.surface.offset = (messageId) => {
    expect(messageId).toBe(id);
    return 92;
  };
  h.metrics.top = 100;
  const before = h.view.capture(true);
  h.view.loadOlder();
  expect(h.view.selection().list.some((m) => m.id === id)).toBe(true);
  expect(h.renders.at(-1)).toBe("anchor");
  h.view.afterRender("anchor", before);
  expect(h.metrics.top).toBe(180);
  h.view.dispose();
});
test("a jump to an old message draws a window around it, not every row to the newest (tab out of memory)", () => {
  const h = harness(1200);
  h.draw(true);
  h.view.go(1);
  const ids = () => h.view.selection().list.map((item) => item.id);
  expect(h.revealed).toEqual([1]);
  expect(ids()).toHaveLength(21);
  expect(ids().at(-1)).toBe(21);
  h.time.flush(); // the jump landed
  // At the bottom of the window, the next rows draw below and the rows above stay: no skip to the newest.
  h.metrics.top = h.metrics.height - h.metrics.client;
  h.scroll();
  expect(ids()[0]).toBe(1);
  expect(ids().at(-1)).toBe(81);
  expect(h.view.pinned()).toBe(false);
  // Back to the newest message: the window is the newest rows again.
  h.view.followLatest();
  expect(ids()).toHaveLength(60);
  expect(ids().at(-1)).toBe(1200);
  h.view.dispose();
});
test("a jump window survives a render at the bottom that comes before the rows draw", () => {
  // The chat draws after render() returns: the first reveal misses, and the room's next render must not drop the window.
  const h = harness(1200);
  h.view.go(1);
  // room-scope's render: bottom intent (followLatest) only while the chat is pinned.
  if (h.view.pinned()) h.view.followLatest();
  h.view.afterRender(h.view.pinned() ? undefined : "stay", h.view.capture());
  expect(h.view.selection().list.at(-1)?.id).toBe(21);
  h.view.dispose();
});
test("a message search does not draw the pages that it reads while it looks", () => {
  const h = harness(5);
  h.view.go(5000);
  let value = room(5).messages;
  for (let page = 0; page < 5; page++) {
    const older = Array.from({ length: 100 }, (_, index) =>
      message(10_000 - (page + 1) * 100 + index),
    );
    value = [...older, ...value].sort((a, b) => a.id - b.id);
    h.sync({ ...room(0), messages: value });
    h.view.older({ t: "older", thread: "main", messages: older, more: true });
  }
  expect(h.view.selection().list.length).toBeLessThanOrEqual(60);
  h.view.dispose();
});
test("a render captured with bottom intent before a message link reveal does not pull the reader back down", () => {
  // A copied #m link (Gimenes #4843): the room opened pinned at the bottom, a render was queued with bottom intent,
  // the link revealed the message, then that render flushed and scrolled to the bottom again.
  const h = harness(),
    presentation = createChatPresentation(h.view);
  h.draw(true);
  h.view.go(110);
  presentation.capture(undefined, true);
  h.view.go(1);
  h.metrics.top = 0; // where the reveal scrolled to
  expect(presentation.rendered(true)).toBe(true);
  expect(h.revealed.at(-1)).toBe(1);
  expect(h.view.pinned()).toBe(false);
  expect(h.metrics.top).toBe(0);
  h.view.dispose();
});
test("a link search keeps going when the cached room is replaced by the live one", () => {
  // A #m link opens the room from IndexedDB, the search asks for an older page, then the socket's snapshot replaces
  // the room (a new connection): the page of the old connection is dropped, so the search must ask again (#4843).
  const h = harness(5);
  h.view.go(5000);
  expect(h.commands).toHaveLength(1);
  h.sync(room(5), false, "main", 2);
  h.time.flush();
  expect(h.commands).toHaveLength(2);
  expect(h.commands.at(-1)).toMatchObject({ t: "older", thread: "main" });
  h.view.dispose();
});
test("a late scroll event at the bottom right after a message link reveal does not pin the reader again", () => {
  const h = harness();
  h.draw(true);
  // A message near the newest one: its window reaches the newest message, so the bottom is the room's bottom.
  h.view.go(110);
  expect(h.view.pinned()).toBe(false);
  // The scroll event of the room's first bottom scroll arrives while the smooth scroll is still at the bottom.
  h.metrics.top = h.metrics.height - h.metrics.client;
  h.scroll();
  expect(h.view.pinned()).toBe(false);
  h.time.flush(); // the reveal settled: at the bottom pins again, as before
  h.scroll();
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});
test("old render captures and canonical nonmember data cannot affect a replacement viewport", () => {
  const h = harness();
  const old = h.view.capture();
  h.sync({ ...room(), id: "bbbbbb" }, false, "main", 2);
  h.metrics.top = 333;
  h.view.afterRender(undefined, old);
  expect(h.metrics.top).toBe(333);
  h.sync({ ...room(), members: [] });
  expect(h.view.selection().list).toEqual([]);
  h.view.go(999);
  h.growth();
  expect(h.commands).toEqual([]);
  expect(h.listeners()).toBe(0);
  h.view.dispose();
});
test("reentrant navigation from reveal does not highlight old content or cancel a new message intent", () => {
  const h = harness();
  h.visible.add(1);
  h.onReveal(() => {
    h.sync({ ...room(5), id: "bbbbbb" }, false, "main", 2);
    h.view.go(999);
  });
  h.view.go(1);
  h.view.go(999);
  expect(h.highlighted).toEqual([]);
  expect(h.notices.filter((kind) => kind === "searching")).toHaveLength(1);
  h.view.dispose();
});
test("refused or timed-out initial fill is not resent by passive renders; explicit retry queues one read", () => {
  for (const timeout of [false, true]) {
    const h = harness(5);
    h.queued(timeout);
    h.view.ensureFilled();
    if (timeout) h.time.flush();
    expect(h.notices.at(-1)).toBe("offline");
    h.queued(true);
    for (let index = 0; index < 4; index++) {
      h.sync(room(5));
      h.view.ensureFilled();
    }
    expect(h.commands).toHaveLength(1);
    h.view.loadOlder();
    h.view.ensureFilled();
    expect(h.commands).toHaveLength(2);
    h.view.dispose();
  }
});
test("empty failed initial history exposes the existing older control and explicit retry uses before zero", () => {
  const h = harness(0);
  h.queued(false);
  h.view.ensureFilled();
  expect(h.view.selection().more).toBe(true);
  h.time.flush();
  expect(h.renders.at(-1)).toBe("stay");
  h.view.ensureFilled();
  expect(h.commands).toHaveLength(1);
  h.queued(true);
  h.view.loadOlder();
  expect(h.commands).toEqual([
    { t: "older", thread: "main", before: 0 },
    { t: "older", thread: "main", before: 0 },
  ]);
  h.view.dispose();
});

test("Board hide, hidden frame growth, and pre-flush show preserve the visible unpinned reading anchor", () => {
  const h = harness(),
    presentation = createChatPresentation(h.view);
  let hidden = false;
  h.surface.connected = () => !hidden;
  h.metrics.top = 300;
  h.scroll();
  expect(h.view.pinned()).toBe(false);
  presentation.capture("stay", true);
  presentation.capture("stay", false); // Board state changes before CSS flush.
  hidden = true;
  h.metrics.top = 0;
  h.metrics.height = 0;
  h.metrics.client = 0;
  h.sync(room(121));
  h.growth();
  presentation.capture("stay", false);
  expect(presentation.rendered(false)).toBe(false);
  presentation.capture("stay", true); // Chat state changes while its DOM is still hidden.
  hidden = false;
  h.metrics.height = 1400;
  h.metrics.client = 100;
  expect(presentation.rendered(true)).toBe(true);
  expect(h.metrics.top).toBe(300);
  expect(h.view.pinned()).toBe(false);
  h.view.dispose();
});

test("hidden new-message bottom intent survives passive Board renders until chat becomes visible", () => {
  const h = harness(),
    presentation = createChatPresentation(h.view);
  let hidden = false;
  h.surface.connected = () => !hidden;
  presentation.capture("stay", true);
  presentation.capture("stay", false);
  hidden = true;
  h.metrics.top = 0;
  h.metrics.height = 0;
  h.metrics.client = 0;
  presentation.capture(undefined, false);
  presentation.capture("stay", false);
  presentation.capture("stay", true);
  hidden = false;
  h.metrics.height = 1400;
  h.metrics.client = 100;
  presentation.rendered(true);
  // DOM scrollTop clamps at scrollHeight - clientHeight, although the owner
  // requests scrollHeight to stay pinned through late content growth.
  expect(h.metrics.top).toBe(h.metrics.height - h.metrics.client);
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});

test("real selection append cannot replace a row of an unpinned hidden Board reading window", () => {
  const h = harness(),
    presentation = createChatPresentation(h.view);
  let hidden = false;
  h.surface.connected = () => !hidden;
  h.metrics.top = 300;
  h.scroll();
  const before = h.view.selection().list.map((item) => item.id),
    anchorId = 100;
  const beforeY = before.indexOf(anchorId) * 10 - h.metrics.top;
  presentation.capture("stay", true);
  // A manual scroll since the preceding projection must be captured at the
  // pre-hide state publication, while the actual DOM geometry is still visible.
  h.metrics.top = 320;
  h.scroll();
  presentation.capture("stay", false);
  hidden = true;
  h.metrics.top = 0;
  h.metrics.height = 0;
  h.metrics.client = 0;
  h.sync(room(121));
  presentation.capture("stay", false);
  expect(h.view.selection().list.map((item) => item.id)).toEqual(before);
  expect(h.view.selection().list).toHaveLength(60);
  presentation.capture("stay", true);
  hidden = false;
  h.metrics.height = 1000;
  h.metrics.client = 100;
  presentation.rendered(true);
  expect(h.metrics.top).toBe(320);
  const afterY =
    h.view.selection().list.findIndex((item) => item.id === anchorId) * 10 -
    h.metrics.top;
  expect(afterY).toBe(beforeY - 20);
  h.metrics.top = h.metrics.height - h.metrics.client;
  h.scroll();
  expect(h.view.selection().list.at(-1)?.id).toBe(121);
  expect(h.view.selection().list).toHaveLength(60);
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});

test("unpinned incoming bursts keep sixty rows; explicit latest and deep links include new targets", () => {
  const h = harness();
  h.metrics.top = 300;
  h.scroll();
  const retained = h.view.selection().list.map((item) => item.id);
  h.sync(room(600));
  expect(h.view.selection().list.map((item) => item.id)).toEqual(retained);
  expect(h.view.selection().list).toHaveLength(60);
  h.view.followLatest();
  expect(h.view.selection().list).toHaveLength(60);
  expect(h.view.selection().list.at(-1)?.id).toBe(600);
  expect(h.view.pinned()).toBe(true);
  h.metrics.top = 200;
  h.scroll();
  h.sync(room(601));
  h.draw(true);
  h.view.go(601);
  expect(h.revealed.at(-1)).toBe(601);
  expect(h.view.selection().list.at(-1)?.id).toBe(601);
  expect(h.view.selection().list).toHaveLength(60);
  expect(h.commands).toEqual([]);
  h.view.dispose();
});

test("older expands before the retained end, and new tail rows do not masquerade as older history", () => {
  const h = harness();
  h.sync({ ...room(), complete: true });
  h.metrics.top = 300;
  h.scroll();
  h.sync({ ...room(200), complete: true });
  h.view.loadOlder();
  const selected = h.view.selection();
  expect(selected.list).toHaveLength(120);
  expect(selected.list[0]?.id).toBe(1);
  expect(selected.list.at(-1)?.id).toBe(120);
  expect(selected.more).toBe(false);
  h.view.loadOlder();
  expect(h.view.selection().list).toEqual(selected.list);
  expect(h.commands).toEqual([]);
  h.sync({ ...room(200), id: "bbbbbb" }, false, "main", 2);
  expect(h.view.selection().list).toHaveLength(60);
  expect(h.view.selection().list.at(-1)?.id).toBe(200);
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});

test("force-bottom completion releases an end refrozen by intervening scroll before the render flush", () => {
  const h = harness();
  h.metrics.top = 300;
  h.scroll();
  h.sync(room(121));
  h.view.followLatest();
  h.metrics.top = 200;
  h.scroll();
  expect(h.view.pinned()).toBe(false);
  h.view.afterRender(undefined, h.view.capture());
  expect(h.view.pinned()).toBe(true);
  h.sync(room(122));
  expect(h.view.selection().list.at(-1)?.id).toBe(122);
  expect(h.view.selection().list).toHaveLength(60);
  h.view.dispose();
});

const inThread = (id: number, thread: string): Message => ({
  ...message(id),
  thread,
});
test("a jump to a loaded message owns the scroll until it lands: a late scroll at the bottom does not pull it back", () => {
  const h = harness();
  h.draw(true);
  h.view.go(100);
  expect(h.revealed).toEqual([100]);
  expect(h.highlighted).toEqual([100]);
  expect(h.view.pinned()).toBe(false);
  // The scroll event of the position before the jump (still at the bottom) arrives after the smooth scroll began.
  const renders = h.renders.length;
  h.metrics.top = 900;
  h.scroll();
  expect(h.view.pinned()).toBe(false);
  expect(h.renders).toHaveLength(renders);
  h.growth();
  expect(h.metrics.top).toBe(900);
  // A render that holds the reader's place would write scrollTop and cancel the smooth scroll.
  const before = h.view.capture();
  h.metrics.top = 500;
  h.view.afterRender("stay", before);
  expect(h.metrics.top).toBe(500);
  // Near the top of the history, the scroll-back waits too.
  h.metrics.top = 20;
  h.scroll();
  expect(h.commands).toHaveLength(0);
  // Landed off the middle (something moved it): centered at once.
  h.centered(false);
  h.time.flush();
  expect(h.instant).toEqual([100]);
  // After landing, the chat behaves as before: reaching the bottom pins it.
  h.metrics.top = 900;
  h.scroll();
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});
test("a jump that lands centered is left alone, and an own send ends the jump", () => {
  const h = harness();
  h.draw(true);
  h.view.go(100);
  h.time.flush();
  expect(h.instant).toEqual([]);
  h.view.go(90);
  h.view.followLatest();
  h.centered(false);
  h.time.flush();
  expect(h.instant).toEqual([]);
  expect(h.view.pinned()).toBe(true);
  h.view.dispose();
});
test("a quote in another thread switches to it, loads its history and then reveals the message", () => {
  const h = harness(5);
  h.view.go(7, "other");
  expect(h.commands.at(-1)).toEqual({ t: "older", thread: "other", before: 0 });
  expect(h.notices.at(-1)).toBe("searching");
  const quoted = inThread(7, "other");
  h.sync({ ...room(5), messages: [...room(5).messages, quoted] });
  h.view.older({
    t: "older",
    thread: "other",
    messages: [quoted],
    more: false,
  });
  h.visible.add(7);
  h.time.flush();
  expect(h.revealed).toEqual([7]);
  expect(h.highlighted).toEqual([7]);
  expect(h.view.pinned()).toBe(false);
  h.view.dispose();
});
test("a quote not loaded in this thread pages back until it is found, then reveals it", () => {
  const h = harness(0);
  const recent = Array.from({ length: 5 }, (_, index) => message(50 + index));
  h.sync({ ...room(0), messages: recent });
  h.view.go(10);
  expect(h.commands.at(-1)).toEqual({ t: "older", thread: "main", before: 50 });
  const first = Array.from({ length: 30 }, (_, index) => message(20 + index));
  h.sync({ ...room(0), messages: [...first, ...recent] });
  h.view.older({ t: "older", thread: "main", messages: first, more: true });
  expect(h.commands.at(-1)).toEqual({ t: "older", thread: "main", before: 20 });
  const second = Array.from({ length: 10 }, (_, index) => message(10 + index));
  h.sync({ ...room(0), messages: [...second, ...first, ...recent] });
  h.view.older({ t: "older", thread: "main", messages: second, more: true });
  h.draw(true);
  h.time.flush();
  expect(h.revealed).toEqual([10]);
  expect(h.highlighted).toEqual([10]);
  expect(h.commands).toHaveLength(2);
  h.view.dispose();
});
// A thread of a few old messages, all older than the newest messages a saved room keeps (the cut of savedRoom). The
// server lists it in `full`, but a resume does not send its rows again: it drew as empty and no read ever went out.
const cutRoom = (inThread: number) => {
  const thread = (id: number): Message => ({ ...message(id), thread: "other" });
  const old = Array.from({ length: inThread }, (_, index) => thread(index + 1));
  const main = Array.from({ length: REPLICA_MAX_MESSAGES + 50 }, (_, index) =>
    message(10 + index),
  );
  const state: Extract<RoomEvent, { t: "state" }> = {
    ...room(0),
    t: "state",
    messages: [...old, ...main],
    origins: [],
    counts: { other: inThread, main: main.length },
    countsAt: main.at(-1)!.id,
    full: ["other"],
    complete: false,
    at: 1,
    eh: "h",
    rev: 5,
    acks: [],
  };
  // What a resumed room.get answers with "main" open: main's window, and `full` and `counts` as for a whole state.
  const resume: RoomEvent = {
    ...state,
    resume: true,
    epicsSame: true,
    epics: [],
    messages: main.slice(-60),
  };
  return { old, state, resume, whole: reduceRoom(null, state, "aaaaaa")! };
};
function openThread(value: Room) {
  const commands: RoomCommand[] = [];
  const view = createChatViewport({
    current: () => true,
    send: (command) => (commands.push(command), true),
    render() {},
    selectThread() {},
    notice() {},
    schedule: () => 0,
    cancel() {},
  });
  view.sync(value, "other", 1, true, true);
  view.ensureFilled();
  return { view, commands };
}
test("a small old thread cut from the saved room is read again after a resume, and its messages draw", () => {
  const { old, resume, whole } = cutRoom(2);
  expect(whole.full).toEqual(["other"]);
  const saved = savedRoom(whole);
  expect(saved.messages.some((m) => m.thread === "other")).toBe(false);
  expect(saved.full).toEqual([]);
  let value = reduceRoom(saved, resume, "aaaaaa")!;
  expect(value.full).toEqual([]);
  const { view, commands } = openThread(value);
  expect(view.selection()).toMatchObject({ list: [], more: false });
  expect(commands).toEqual([{ t: "older", thread: "other", before: 0 }]);
  const page: Extract<RoomEvent, { t: "older" }> = {
    t: "older",
    thread: "other",
    messages: old,
    more: false,
  };
  value = reduceRoom(value, page, "aaaaaa")!;
  view.sync(value, "other", 1, true);
  view.older(page);
  expect(view.selection().list.map((m) => m.id)).toEqual([1, 2]);
  expect(view.selection().more).toBe(false);
  view.loadOlder();
  expect(commands).toHaveLength(1);
  view.dispose();
});
test("a saved room from before the fix (the thread in full, its messages cut) heals on the next resume", () => {
  const { resume, whole } = cutRoom(2);
  // The row an older build wrote: the newest messages only, `full` as the server sent it.
  const stale: Room = {
    ...whole,
    messages: whole.messages.slice(-REPLICA_MAX_MESSAGES),
  };
  expect(stale.full).toEqual(["other"]);
  const value = reduceRoom(stale, resume, "aaaaaa")!;
  expect(value.full).toEqual([]);
  expect(value.counts?.other).toBe(2);
  const { view, commands } = openThread(value);
  expect(commands).toEqual([{ t: "older", thread: "other", before: 0 }]);
  view.dispose();
});
test("a thread that lost only some messages to the cut shows the older line and reads before its oldest", () => {
  const { resume, whole } = cutRoom(5);
  // Three of the thread's five messages are in the cut; two stay.
  const kept = [
    ...whole.messages.filter((m) => m.thread === "other").slice(-2),
    ...whole.messages
      .filter((m) => m.thread === "main")
      .slice(2 - REPLICA_MAX_MESSAGES),
  ];
  const saved = savedRoom({ ...whole, messages: kept });
  expect(saved.full).toEqual(["other"]);
  const stale: Room = { ...whole, messages: kept };
  const value = reduceRoom(stale, resume, "aaaaaa")!;
  expect(value.full).toEqual([]);
  const { view, commands } = openThread(value);
  expect(view.selection().list.map((m) => m.id)).toEqual([4, 5]);
  expect(view.selection().more).toBe(true);
  expect(commands).toEqual([{ t: "older", thread: "other", before: 4 }]);
  view.dispose();
});
test("a resume keeps a thread in full while the room holds all of its messages", () => {
  const { resume, whole } = cutRoom(2);
  const value = reduceRoom(whole, resume, "aaaaaa")!;
  expect(value.full).toEqual(["other"]);
  const { view, commands } = openThread(value);
  expect(view.selection().list.map((m) => m.id)).toEqual([1, 2]);
  expect(view.selection().more).toBe(false);
  expect(commands).toEqual([]);
  view.dispose();
});
test("a run of approvals is one row of the window, not one per approval (no empty chat)", () => {
  const h = harness(120, () => CHAT_WINDOW_PHONE);
  const approvals: Message[] = [];
  for (let n = 0; n < 30; n++) {
    const id = 1_000 + n * 2;
    approvals.push(
      {
        id,
        thread: "main",
        author: "a@test",
        ts: id,
        text: "⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__computer** · clica",
        kind: "agent",
        agent_name: "claude",
        choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
      },
      {
        id: id + 1,
        thread: "main",
        author: "a@test",
        ts: id + 1,
        text: "Aprovar",
        kind: null,
        reply_to: id,
      },
    );
  }
  const base = room(120);
  h.sync({
    ...base,
    messages: [...base.messages, ...approvals, message(2_000)],
  });
  const list = h.view.selection().list.map((item) => item.id);
  // Eight rows: six messages, the run (all its 30 approvals) and the last message.
  expect(list.filter((id) => id < 1_000)).toEqual([
    115, 116, 117, 118, 119, 120,
  ]);
  expect(list.filter((id) => id >= 1_000 && id < 2_000)).toHaveLength(30);
  expect(list.at(-1)).toBe(2_000);
  h.view.dispose();
});
for (const rows of [159, 300]) {
  test(`a late history row keeps the first drawn message in a window of ${rows}`, () => {
    const h = harness(0, () => rows);
    const next = room(rows + 1);
    h.sync({ ...next, messages: next.messages.filter((m) => m.id !== 70) });
    h.metrics.top = 300;
    h.scroll();
    h.view.loadOlder();
    expect(h.commands).toHaveLength(1);
    expect(
      h.view.historyStart({ thread: "main", before: 1, dataOnly: false }),
    ).toBeUndefined();
    const first = h.view.historyStart({
      thread: "main",
      before: 100,
      dataOnly: rows === 159,
    });
    expect(first).toBe(1);
    const presentation = createChatPresentation(h.view);
    h.surface.anchor = () => ({ id: 80, offset: 10 });
    h.surface.offset = (id) => (id === 80 ? 104 : undefined);
    presentation.capture("anchor", true);
    h.view.sync(next, "main", 1, true, false, first);
    presentation.rendered(true);
    expect(h.metrics.top).toBe(394);
    const list = h.view.selection().list;
    expect(list[0]?.id).toBe(1);
    expect(list).toHaveLength(Math.min(rows + 1, 300));
    expect(list[69]?.id).toBe(70);
    h.view.loadOlder();
    expect(h.commands).toHaveLength(1);
    h.view.dispose();
  });
}
for (const side of ["above", "below"] as const) {
  test(`a late row ${side} a group preserves its position when the first member changes`, () => {
    const h = harness(0, () => 15);
    const presence = (id: number): Message => ({
      ...message(id),
      tag: "presence",
    });
    const messages = [
      message(1),
      presence(4),
      presence(5),
      ...room(19).messages.slice(6),
    ];
    h.sync({ ...room(0), messages });
    const rows = () => foldMessages(h.view.selection().list);
    const offset = (id: number) => {
      const index = rows().findIndex((row) => row.id === id);
      return index < 0 ? undefined : index * 70 - h.metrics.top;
    };
    h.metrics.top = 70;
    h.scroll();
    h.view.loadOlder();
    h.surface.anchor = () => ({ id: 4, offset: offset(4)! });
    h.surface.offset = offset;
    const before = h.view.capture(true);
    expect(before?.anchor).toEqual({ id: 4, offset: 0 });
    const first = h.view.historyStart({
      thread: "main",
      before: 10,
      dataOnly: true,
    });
    h.view.sync(
      {
        ...room(0),
        messages: [
          ...messages,
          presence(3),
          message(side === "above" ? 2 : 6),
        ].sort((a, b) => a.id - b.id),
      },
      "main",
      1,
      true,
      false,
      first,
    );
    expect(offset(4)).toBeUndefined();
    expect(
      rows()
        .find((row) => row.id === 3)
        ?.system?.map((m) => m.id),
    ).toEqual([3, 4, 5]);
    h.view.afterRender("anchor", before);
    expect(offset(3)).toBe(0);
    h.view.loadOlder();
    expect(h.commands).toHaveLength(1);
    h.view.dispose();
  });
}
for (const boundary of ["day", "thread"]) {
  test(`a late approval keeps the anchor after a separate approval across a ${boundary} boundary`, () => {
    const h = harness(0, () => 20);
    const pair = (id: number): Message[] => {
      const ts =
        Date.UTC(2026, 11, boundary === "day" && id === 3 ? 12 : 13, 14) + id;
      return [
        {
          ...message(id),
          ts,
          text: "⏸ Seu Claude pede permissão: **mcp__claude-in-chrome__computer** · clica",
          kind: "agent",
          agent_name: "claude",
          choices: JSON.stringify({ options: ["Aprovar", "Negar"] }),
        },
        { ...message(id + 1), ts: ts + 1, text: "Aprovar", reply_to: id },
      ];
    };
    let shown: Room = {
      ...room(0),
      epics:
        boundary === "thread"
          ? [{ id: "other", title: "Other", tasks: [], from_msg: 3 }]
          : [],
      messages: [
        message(1),
        ...pair(3),
        ...pair(7),
        ...room(20).messages.slice(8),
      ],
    };
    h.sync(shown);
    const rows = () => {
      const replies = replyIndex(shown.messages);
      return foldMessages(
        h.view.selection().list,
        {
          approved: (m) => approvedPermission(shown, m, replies),
          held: (m) => heldByComposer(shown, m, replies),
          line: askLines(shown, replies),
        },
        standaloneLines(shown),
      );
    };
    const offset = (id: number) => {
      const index = rows().findIndex((row) => row.id === id);
      return index < 0 ? undefined : index * 70 - h.metrics.top;
    };
    h.metrics.top = 140;
    h.scroll();
    h.surface.anchor = () => ({ id: 7, offset: offset(7)! });
    h.surface.offset = offset;
    const before = h.view.capture(true);
    expect(before?.anchor).toEqual({ id: 7, offset: 0 });
    expect(
      rows()
        .slice(0, 3)
        .map((m) => m.id),
    ).toEqual([1, 3, 7]);
    const first = h.view.historyStart({
      thread: "main",
      before: 9,
      dataOnly: true,
    });
    shown = {
      ...shown,
      messages: [...shown.messages, ...pair(5)].sort((a, b) => a.id - b.id),
    };
    h.view.sync(shown, "main", 1, true, false, first);
    expect(
      rows()
        .slice(0, 3)
        .map((m) => m.id),
    ).toEqual([1, 3, 5]);
    expect(rows()[2].system?.map((m) => m.id)).toEqual([5, 7]);
    h.view.afterRender("anchor", before);
    expect(h.metrics.top).toBe(140);
    expect(offset(5)).toBe(0);
    h.view.dispose();
  });
}
for (const anchorId of [300, 301]) {
  test(`a late row keeps the tall last message visible with the reader on message ${anchorId}`, () => {
    const h = harness(0, () => 300);
    const next = room(301);
    h.sync({ ...next, messages: next.messages.filter((m) => m.id !== 70) });
    const offset = (id: number) => {
      const list = h.view.selection().list;
      const index = list.findIndex((m) => m.id === id);
      if (index < 0) return;
      return (
        list
          .slice(0, index)
          .reduce((height, m) => height + (m.id === 70 ? 30 : 10), 0) -
        h.metrics.top
      );
    };
    h.metrics.height = 3990;
    h.metrics.top = 3890;
    h.scroll();
    h.metrics.top = anchorId === 300 ? 2985 : 3190;
    h.scroll();
    h.surface.anchor = (edge) => {
      const id = edge === "last" ? 301 : anchorId;
      return { id, offset: offset(id)! };
    };
    h.surface.offset = offset;
    const first = h.view.historyStart({
      thread: "main",
      before: 100,
      dataOnly: true,
    });
    expect(first).toBe(1);
    const before = h.view.capture(true);
    expect(before?.anchor?.offset).toBe(anchorId === 300 ? -5 : -200);
    h.view.sync(next, "main", 1, true, false, first);
    h.metrics.height = 4010;
    h.view.afterRender("anchor", before);
    const list = h.view.selection().list;
    expect(list.at(-1)?.id).toBe(301);
    expect(list[0]?.id).toBe(2);
    expect(list).toHaveLength(300);
    expect(offset(301)).toBe(anchorId === 300 ? 5 : -200);
    expect(offset(anchorId)).toBe(before?.anchor?.offset);
    expect(h.view.pinned()).toBe(false);
    h.view.loadOlder();
    expect(h.view.selection().list[0]?.id).toBe(1);
    expect(h.commands).toHaveLength(0);
    h.view.dispose();
  });
}
test("a late row keeps the first message when the reader is at the top of a full window", () => {
  const h = harness(0, () => 300);
  const next = room(301);
  h.sync({ ...next, messages: next.messages.filter((m) => m.id !== 70) });
  h.metrics.top = 0;
  h.scroll();
  h.surface.anchor = (edge) =>
    edge === "last" ? { id: 10, offset: 90 } : { id: 1, offset: 0 };
  h.surface.offset = (id) => (id === 1 ? 0 : undefined);
  const before = h.view.capture(true);
  const first = h.view.historyStart({
    thread: "main",
    before: 100,
    dataOnly: true,
  });
  h.view.sync(next, "main", 1, true, false, first);
  h.view.afterRender("anchor", before);
  const list = h.view.selection().list;
  expect(list[0].id).toBe(1);
  expect(list.at(-1)?.id).toBe(300);
  expect(list).toHaveLength(300);
  expect(h.metrics.top).toBe(0);
  h.view.dispose();
});

test("the first jump unfolds a message before scrolling to its final height", () => {
  const doc = new Window().document as unknown as Document;
  const chat = doc.createElement("div");
  const row = doc.createElement("article");
  row.id = "m42";
  chat.append(row);
  doc.body.append(chat);
  Object.defineProperty(chat, "clientHeight", { value: 400 });
  chat.getClientRects = () => [{}] as unknown as DOMRectList;
  const steps: string[] = [];
  row.addEventListener("vb:message-unfold", () => steps.push("unfold"));
  row.scrollIntoView = () => steps.push("scroll");

  const hit = createChatSurface(chat).message(42)!;
  hit.reveal();
  expect(steps).toEqual(["unfold", "scroll"]);
  hit.reveal(true);
  expect(steps).toEqual(["unfold", "scroll", "scroll"]);
});

test("history anchors the text when a message loses its author header", () => {
  const doc = new Window().document as unknown as Document;
  const chat = doc.createElement("div");
  doc.body.append(chat);
  chat.innerHTML = `<div data-chat-message="42"><div data-message-body>
    <div data-message-head>Author</div><p>Message</p>
  </div></div>`;
  const row = chat.firstElementChild!;
  const text = row.querySelector("p")!;
  function place(element: Element, top: number, height: number) {
    const box = { top, height, bottom: top + height } as DOMRect;
    element.getBoundingClientRect = () => box;
    element.getClientRects = () => [box] as unknown as DOMRectList;
  }
  Object.defineProperty(chat, "clientHeight", { value: 400 });
  place(chat, 10, 400);
  place(row, 98, 46);
  place(text, 120, 24);
  const surface = createChatSurface(chat);
  expect(surface.anchor?.()).toEqual({ id: 42, offset: 110 });
  row.querySelector("[data-message-head]")!.remove();
  place(row, 1064, 24);
  place(text, 1064, 24);
  expect(surface.offset?.(42)).toBe(1054);
  place(text, 0, 0);
  text.getClientRects = () => [] as unknown as DOMRectList;
  expect(surface.offset?.(42)).toBe(1054);
  place(row, 98, 46);
  place(text, 120, 24);
  const system = doc.createElement("div");
  system.dataset.chatMessage = "43";
  chat.append(system);
  place(system, 150, 24);
  expect(surface.anchor?.()).toEqual({ id: 42, offset: 110 });
  expect(surface.anchor?.("last")).toEqual({ id: 43, offset: 140 });
});
