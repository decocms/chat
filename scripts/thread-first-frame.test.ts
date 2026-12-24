// A closed room takes messages: the next open draws all of them in its first frame, also when they came in the second
// that a save waits for its write (room-cache/store.ts, ws-me-dataflow/dataflow.ts).
// scripts/thread-first-frame-browser.ts is the same in a real browser.
import { expect, test } from "bun:test";
import type { Message, Room, RoomEvent } from "../shared/room";
import { checkKept, reduceState } from "../shared/replica/sync";
import { savedRoom } from "../shared/replica/storage";
import { createRoomCache } from "../web/features/room-cache/store";
import {
  createRootRoomSession,
  type RootConnection,
} from "../web/features/root-room/session";
import {
  createDataflowHub,
  type DataflowApi,
} from "../web/features/ws-me-dataflow/dataflow";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const message = (id: number) =>
  ({
    id,
    thread: "t1",
    author: "bia@example.com",
    ts: id,
    text: `m${id}`,
  }) as Message;
const room = (ids: number[]) =>
  ({
    id: ROOM,
    me: ME,
    members: [ME],
    book: { title: "Sala", owner: ME },
    messages: ids.map(message),
    epics: [{ id: "t1", title: "Tema", tasks: [] }],
    suggestions: [],
    online: [],
    acks: [],
    typing: {},
    at: 5,
    rev: 1,
  }) as unknown as Room;
const settle = () => new Promise((done) => setTimeout(done, 5));

/** The app's saved rooms: no write comes to an end here, as in the second after a message. */
function device() {
  const cache = createRoomCache(undefined, { schedule: () => 0 });
  const events: ((event: unknown) => void)[] = [];
  /** The messages that the server has now, when they are not `message(id)`. */
  const server = new Map<number, Message>(),
    reads: number[][] = [];
  let failing = false;
  const byIds = async (_room: string, ids: readonly number[]) =>
    failing
      ? null
      : {
          messages: ids.map((id) => server.get(id) ?? message(id)),
          acks: [],
          missing: [],
        };
  const root = createRootRoomSession({
    url: () => "ws://x",
    acceptIdentity: () => false,
    onOpen() {},
    onTransition() {},
    onTerminal() {},
    persist: cache,
    byIds(id, ids) {
      reads.push([...ids]);
      return byIds(id, ids);
    },
    schedule: () => 0,
    connection: (options) => {
      events.push(options.onEvent as (event: unknown) => void);
      return {
        start() {},
        dispose() {},
        send: () => true,
        request: async () => ({ ok: true }),
        resync() {},
      } as unknown as RootConnection;
    },
  });
  const hub = createDataflowHub({
    api: { byIds } as unknown as DataflowApi,
    cache,
    account: () => ME,
  });
  return {
    cache,
    root,
    hub,
    server,
    reads,
    fail: (value: boolean) => (failing = value),
    answer: (event: unknown) => events.at(-1)!(event),
  };
}

test("a burst of messages in a closed room: the saved copy has each one, and the open draws them", async () => {
  const { root, hub, answer, cache } = device();
  root.open(ROOM, "t1");
  const { typing: _typing, id: _id, ...state } = room([1, 2]);
  answer({ t: "state", ...state });
  expect(root.read().phase).toBe("live");
  root.leave();
  // The app forgets a room that you left (application/services.ts `appsAuthority`).
  root.cache.delete(ROOM);
  // A burst: each one is on top of the one before, also before the first is written.
  hub.receive({ book: ROOM, ids: [3], change: "new", seq: 1 });
  hub.receive({ book: ROOM, ids: [4], change: "new", seq: 2 });
  await hub.settled();
  const ids = (value: Room | null | undefined) =>
    value?.messages.map((one) => one.id);
  expect(ids(await cache.load(ME, ROOM))).toEqual([1, 2, 3, 4]);
  // The phone's picture, then the page.
  await root.warm(ROOM, ME);
  expect(ids(root.kept(ROOM, ME))).toEqual([1, 2, 3, 4]);
  root.open(ROOM, "t1");
  expect(root.read().phase).toBe("cached");
  expect(ids(root.read().room)).toEqual([1, 2, 3, 4]);
  await settle();
  root.dispose();
});

/** A room with `counts` (each thread's real total), as the server's last state gave them at message `at`. */
const counted = (ids: number[], total: number, at: number, extra = {}) =>
  ({ ...room(ids), counts: { t1: total }, countsAt: at, ...extra }) as Room;
const span = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);
const whole = (value: Room) => {
  const { id: _id, typing: _typing, ...rest } = value;
  return { ...rest, t: "state" } as RoomEvent;
};
const idsOf = (value: Room | null) => value!.messages.map((one) => one.id);

test("a whole state keeps the unread messages that this device has of a thread, when no message is missing between", () => {
  const have = counted(span(1, 8), 5, 5, { unread: ["t1"] }),
    after = (ids: number[], total: number, extra = {}) => {
      const state = counted(ids, total, ids.at(-1)!, extra);
      return idsOf(reduceState(have, whole(state), ROOM));
    };
  expect(after(span(4, 8), 8, { unread: ["t1"] })).toEqual(span(1, 8));
  // The state's own messages can be the ones that follow the copy.
  expect(after(span(9, 13), 13, { unread: ["t1"] })).toEqual(span(1, 13));
  // Message 9 is in no place: only the server's.
  expect(after(span(10, 14), 14, { unread: ["t1"] })).toEqual(span(10, 14));
  // The counts are not known: nothing proves it.
  expect(after(span(4, 8), 8, { unread: ["t1"], counts: undefined })).toEqual(
    span(4, 8),
  );
  // Read on both sides, and not on screen: the server's window, as before.
  const read = { ...have, unread: [] } as Room;
  expect(
    idsOf(reduceState(read, whole(counted(span(4, 8), 8, 8)), ROOM)),
  ).toEqual(span(4, 8));
});

test("a gap inside the copy: a whole state does not keep what is before it", () => {
  // 1-100, then the prefetch added 251-255. Messages 101-250 never came (the log lost them, or a read failed).
  const have = counted([...span(1, 100), ...span(251, 255)], 100, 100, {
    unread: ["t1"],
  });
  const state = counted(span(251, 255), 255, 255, { unread: ["t1"], rev: 9 });
  const next = reduceState(have, whole(state), ROOM)!;
  // With its first message at 251, the thread asks for the page before it when it opens.
  expect(idsOf(next)).toEqual(span(251, 255));
  expect(next.kept).toBeUndefined();
});

test("a whole state does not cut the thread on screen, which is in no list of unread threads", async () => {
  const { root, answer } = device();
  root.open(ROOM, "t1");
  answer(whole(counted(span(1, 90), 90, 90)));
  // Hours later: the server sends its newest 60.
  answer(whole(counted(span(32, 91), 91, 91)));
  expect(idsOf(root.read().room)).toEqual(span(1, 91));
  await settle();
  root.dispose();
});

test("the messages that a whole state kept are read one time: an edit, a delete and a hidden one apply", async () => {
  const { root, answer, cache, reads, server } = device();
  root.open(ROOM, "t1");
  answer(whole(counted(span(1, 90), 90, 90)));
  server.set(3, { ...message(3), text: "", deleted: 7 });
  server.set(4, { ...message(4), text: "novo", edited: 8 });
  answer(whole(counted(span(31, 90), 90, 90)));
  expect(root.read().room!.kept).toEqual(span(1, 30));
  await settle();
  expect(reads).toEqual([span(1, 30)]);
  const check = (value: Room) => {
    const at = (id: number) => value.messages.find((one) => one.id === id)!;
    expect(at(3)).toMatchObject({ text: "", deleted: 7 });
    expect(at(4)).toMatchObject({ text: "novo", edited: 8 });
    expect(idsOf(value)).toEqual(span(1, 90));
    expect(value.kept).toBeUndefined();
  };
  check(root.read().room!);
  check((await cache.load(ME, ROOM))!);
  root.dispose();
});

test("a kept message that is not in its thread any more: the counts proved nothing, and only the server's stay", () => {
  const kept = {
    ...counted(span(1, 8), 8, 8),
    kept: [1, 2, 3],
  } as Room;
  const read = {
    messages: [message(1), { ...message(2), thread: "main" }, message(3)],
    acks: [],
    missing: [],
  };
  expect(idsOf(checkKept(kept, kept, read))).toEqual(span(4, 8));
  expect(
    idsOf(
      checkKept(kept, kept, {
        ...read,
        messages: [message(1), message(3)],
        missing: [2],
      }),
    ),
  ).toEqual(span(4, 8));
});

test("a kept message that changed during its read keeps the newer change, and is read again", async () => {
  const { root, answer, reads } = device();
  root.open(ROOM, "t1");
  answer(whole(counted(span(1, 90), 90, 90)));
  answer(whole(counted(span(31, 90), 90, 90)));
  answer({ t: "msgEdit", id: 5, text: "", deleted: 9 });
  await settle();
  expect(reads[1]).toEqual([5]);
  root.dispose();
});

test("a read of the kept messages that failed: the next state asks again, also after a reload", async () => {
  const { root, answer, cache, reads, fail } = device();
  root.open(ROOM, "t1");
  answer(whole(counted(span(1, 90), 90, 90)));
  fail(true);
  answer(whole(counted(span(31, 90), 90, 90)));
  await settle();
  expect((await cache.load(ME, ROOM))!.kept).toEqual(span(1, 30));
  fail(false);
  root.leave();
  root.cache.delete(ROOM);
  root.open(ROOM, "t1");
  await settle();
  answer({ ...whole(counted([90], 90, 90)), resume: true });
  await settle();
  expect(reads).toHaveLength(2);
  expect(root.read().room!.kept).toBeUndefined();
  root.dispose();
});

test("a saved room does not lose unread messages to the newest 400", () => {
  const main = Array.from({ length: 450 }, (_, index) => ({
    ...message(1001 + index),
    thread: "main",
  }));
  const saved = (unread: string[], count: number) =>
    savedRoom({
      ...room(Array.from({ length: count }, (_, index) => index + 1)),
      unread,
      messages: [
        ...Array.from({ length: count }, (_, index) => message(index + 1)),
        ...main,
      ],
      full: ["t1"],
    } as Room);
  const count = (value: Room, thread: string) =>
    value.messages.filter((one) => one.thread === thread).length;
  expect(count(saved(["t1"], 90), "t1")).toBe(90);
  expect(saved(["t1"], 90).full).toEqual(["t1"]);
  expect(count(saved([], 90), "t1")).toBe(0);
  expect(count(saved(["t1"], 90), "main")).toBe(400);
  // Not without a limit: the newest 200.
  const long = saved(["t1"], 250);
  expect(count(long, "t1")).toBe(200);
  expect(long.messages[0]!.id).toBe(51);
  expect(long.full).toEqual([]);
});

const msg = (id: number, thread = "t1") =>
  ({ t: "msg", m: { ...message(id), thread } }) as RoomEvent;

test("an edit of a message that is older than the copy's first one makes no hole", async () => {
  const have = counted(span(241, 300), 300, 300);
  // The background read of a notice brings it alone (batchEvents), and so does a resume.
  const resumed = {
    ...whole(counted([7], 300, 300)),
    resume: true,
  } as RoomEvent;
  for (const event of [msg(7), resumed]) {
    const next = reduceState(have, event, ROOM)!;
    expect(idsOf(next)).toEqual(span(241, 300));
    // The thread did not get news.
    expect(next.unread ?? []).toEqual([]);
    expect(
      idsOf(
        reduceState(next, whole(counted(span(242, 301), 301, 301)), ROOM, "t1"),
      ),
    ).toEqual(span(241, 301));
  }
  // The same with nothing of the thread here, when the counts say that it has messages.
  const none = { ...have, messages: [] } as Room;
  expect(idsOf(reduceState(none, msg(7), ROOM))).toEqual([]);
  expect(idsOf(reduceState(none, resumed, ROOM))).toEqual([]);
});

test("the older messages that do join: a page, the window of the asked thread, a message moved to a new thread", () => {
  const have = counted(span(296, 300), 300, 300);
  // A page of the scroll-back.
  const page = {
    t: "older",
    thread: "t1",
    messages: span(200, 295).map(message),
    more: true,
  } as unknown as RoomEvent;
  expect(idsOf(reduceState(have, page, ROOM))).toEqual(span(200, 300));
  // A resume has the newest 60 of the thread it asked for, and message 7 changed.
  const window = {
    ...whole(counted([7, ...span(241, 300)], 300, 300)),
    resume: true,
  } as RoomEvent;
  expect(idsOf(reduceState(have, window, ROOM))).toEqual(span(241, 300));
  // A short thread comes whole.
  const short = {
    ...whole(counted(span(1, 8), 8, 300)),
    resume: true,
  } as RoomEvent;
  expect(idsOf(reduceState(counted(span(4, 8), 8, 300), short, ROOM))).toEqual(
    span(1, 8),
  );
  // The counts do not know the thread: nothing of it is missing here.
  const moved = reduceState(have, msg(7, "t2"), ROOM);
  expect(idsOf(moved)).toEqual([7, ...span(296, 300)]);
  // News, also out of order.
  const late = reduceState(reduceState(have, msg(302), ROOM), msg(301), ROOM);
  expect(idsOf(late)).toEqual(span(296, 302));
});

test("a thread that is newer than the copy's counts keeps its messages too", () => {
  const have = counted(span(1, 90), 0, 0, { counts: { main: 3 } });
  const next = (from: number) =>
    idsOf(
      reduceState(have, whole(counted(span(from, 91), 91, 91)), ROOM, "t1"),
    );
  expect(next(32)).toEqual(span(1, 91));
  // 91 came with the state, so nothing is missing.
  expect(
    idsOf(reduceState(have, whole(counted(span(33, 92), 92, 92)), ROOM, "t1")),
  ).toEqual(span(1, 92));
  // 91 and 92 are missing between.
  expect(
    idsOf(
      reduceState(have, whole(counted(span(93, 152), 152, 152)), ROOM, "t1"),
    ),
  ).toEqual(span(93, 152));
  // No counts at all prove nothing.
  expect(
    idsOf(
      reduceState(
        { ...have, counts: undefined },
        whole(counted(span(32, 91), 91, 91)),
        ROOM,
        "t1",
      ),
    ),
  ).toEqual(span(32, 91));
});
