// The picture of a page that slides in on a phone while the page is built: what it may show
// (web/features/room-shell/keptThread.ts), when the page takes its place (web/features/navigation/slide.ts),
// and that the room draws at the same place (chat-viewport `opensAfter`).
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import { createChatViewport } from "../web/features/chat-viewport/controller";
import { slidePages } from "../web/features/navigation/slide";
import { keptThread } from "../web/features/room-shell/keptThread";

const ME = "ana@example.com",
  BRUNO = "bruno@example.com";
const line = (id: number, more: Partial<Message> = {}) =>
  ({
    id,
    thread: "t1",
    author: BRUNO,
    ts: 1_000 + id,
    text: `line ${id}`,
    ...more,
  }) as Message;
const room = (more: object = {}) =>
  ({
    id: "aaaaaaaaaaaa",
    me: ME,
    members: [ME, BRUNO],
    book: { title: "Sala" },
    messages: Array.from({ length: 100 }, (_, index) => line(index + 1)),
    epics: [{ id: "t1", title: "Tema", tasks: [{ done: true }, {}] }],
    suggestions: [],
    acks: [],
    online: [],
    typing: {},
    ...more,
  }) as unknown as Room;
const picture = (value: Room, readFrom?: number, thread = "t1") =>
  keptThread({ room: value, thread, readFrom });

test("a read thread shows its end, an unread one its first unread message", () => {
  const end = picture(room(), 100)!;
  expect(end.unread).toBeNull();
  expect(end.list.at(-1)!.id).toBe(100);
  expect(end.more).toBe(true);
  expect(end.tasks).toEqual({ done: 1, total: 2 });
  const unread = picture(room(), 30)!;
  expect(unread.unread).toEqual({ id: 31, count: 70 });
  expect(unread.list[0]!.id).toBe(28);
});

test("your own messages do not start the unread line", () => {
  const value = room({
    messages: [line(1), line(2, { author: ME }), line(3)],
  });
  expect(picture(value, 1)!.unread).toEqual({ id: 3, count: 1 });
});

test("a page with a part that the picture does not have is built first", () => {
  expect(picture(room(), 100, "gone")).toBeNull();
  expect(picture(room({ messages: [] }), 100)).toBeNull();
  expect(picture(room({ book: { title: "", archived: {} } }))).toBeNull();
  expect(picture(room({ call: [{}] }))).toBeNull();
});

test("a thread whose new messages are not on this phone has no picture: its page shows loading rows", () => {
  const from = { room: room(), thread: "t1", readFrom: 100 };
  const at = (one: number, thread = one) =>
    keptThread({ ...from, newest: { room: one, thread } });
  expect(at(100)).not.toBeNull();
  // A message of the thread, or of a thread that the account does not name.
  expect(at(101)).toBeNull();
  expect(at(101, 0)).toBeNull();
  // It has 5 messages, all of them new: the first new one can be older.
  const few = (readFrom: number, more: object = {}) =>
    picture(
      room({
        messages: Array.from({ length: 5 }, (_, index) => line(index + 96)),
        ...more,
      }),
      readFrom,
    );
  expect(few(95)).toBeNull();
  expect(few(96)!.unread).toEqual({ id: 97, count: 4 });
  expect(few(95, { full: ["t1"] })!.unread).toEqual({ id: 96, count: 5 });
});

test("the room puts its unread line where the picture has it", () => {
  const viewport = createChatViewport({
    current: () => true,
    send: () => true,
    render() {},
    selectThread() {},
    notice() {},
    schedule: () => 0,
    cancel() {},
    readPoint: () => 30,
  });
  const value = room();
  viewport.sync(value, "main", 1, true);
  const drawn = picture(value, viewport.opensAfter("t1"))!;
  viewport.sync(value, "t1", 1, true);
  expect(viewport.selection().unread).toEqual(drawn.unread);
  // You read it to its end: it opens there the next time, in both.
  viewport.sync(value, "main", 1, true);
  const again = picture(value, viewport.opensAfter("t1"))!;
  viewport.sync(value, "t1", 1, true);
  expect(again.unread).toBeNull();
  expect(viewport.selection().unread).toBeNull();
});

function page(ready: Promise<void>) {
  const log: string[] = [],
    listeners = new Map<string, (event: unknown) => void>();
  const doc = {
    documentElement: {
      animate: () => ({ ready: Promise.resolve(), cancel() {} }),
    },
    defaultView: {
      requestAnimationFrame: (fn: () => void) => setTimeout(fn, 1),
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    },
    getAnimations: () => [],
    addEventListener: (name: string, fn: (event: unknown) => void) =>
      listeners.set(name, fn),
    removeEventListener: (name: string) => listeners.delete(name),
    startViewTransition(update: () => Promise<void>) {
      void update();
      return {
        ready,
        finished: new Promise(() => {}),
        skipTransition: () => log.push("skip"),
      };
    },
  };
  slidePages(
    doc as unknown as Document,
    "in",
    async () => void log.push("picture"),
    () => log.push("page"),
  );
  return { log, press: () => listeners.get("pointerdown")!({}) };
}
const wait = () => new Promise((done) => setTimeout(done, 20));

test("the page is built once the slide moves", async () => {
  const { log } = page(Promise.resolve());
  expect(log).toEqual(["picture"]);
  await wait();
  expect(log).toEqual(["picture", "page"]);
});

test("a touch builds the page before the slide ends, so the tap is on the page", () => {
  const { log, press } = page(new Promise(() => {}));
  press();
  expect(log).toEqual(["picture", "page", "skip"]);
});

test("a slide that the browser refuses still brings the page", async () => {
  const { log } = page(Promise.reject(new Error("skipped")));
  await wait();
  expect(log).toEqual(["picture", "page"]);
});

test("the picture is one to look at: nothing in it takes text, and the messages are inert", async () => {
  const read = (name: string) =>
    Bun.file(`web/features/room-shell/${name}.svelte`).text();
  const [skeleton, thread] = await Promise.all([
    read("RoomSkeleton"),
    read("KeptThread"),
  ]);
  expect(skeleton).not.toMatch(/<(input|textarea)|contenteditable|<Composer/);
  expect(thread).toMatch(/use:land\s+inert/);
  // The chat gets actions that do nothing: no command leaves from here.
  expect(thread).not.toMatch(/services\.(actions|rootRoom)/);
});
