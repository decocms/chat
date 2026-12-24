// While the app's socket is up, what comes to a closed room goes into its saved copy (ws-me-dataflow/dataflow.ts): a
// burst is one read, a new thread comes too, and a gap that the log does not have is read again for a few rooms.
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
import { createRoomCache } from "../web/features/room-cache/store";
import {
  createDataflowHub,
  type DataflowApi,
} from "../web/features/ws-me-dataflow/dataflow";

const ME = "ana@example.com";
const roomId = (index: number) => String(index).padStart(12, "a");
const message = (id: number, thread = "t1") =>
  ({
    id,
    thread,
    author: "bia@example.com",
    ts: id,
    text: `m${id}`,
  }) as Message;
const room = (id: string, ids: number[], threads = ["t1"]) =>
  ({
    id,
    me: ME,
    members: [ME],
    book: { title: "Sala", owner: ME },
    messages: ids.map((one) => message(one)),
    epics: threads.map((thread) => ({ id: thread, title: thread, tasks: [] })),
    suggestions: [],
    online: [],
    acks: [],
    typing: {},
    at: 5,
    rev: 1,
  }) as unknown as Room;

/** `world.slow`: the API answers when `release` runs. */
function device(unread: string[] = []) {
  const cache = createRoomCache(undefined, { schedule: () => 0 }),
    reads: { room: string; ids: number[] }[] = [],
    states: { room: string; resume: unknown }[] = [],
    waiting: (() => void)[] = [],
    world = {
      account: ME as string | null,
      slow: false,
      state: {} as object | null,
      unread: null as string[] | null,
      thread: null as string | null,
      busy: 0,
      most: 0,
    };
  const answered = async () => {
    world.most = Math.max(world.most, ++world.busy);
    if (world.slow) await new Promise<void>((done) => waiting.push(done));
    world.busy--;
  };
  const hub = createDataflowHub({
    api: {
      async byIds(id: string, ids: readonly number[]) {
        reads.push({ room: id, ids: [...ids] });
        await answered();
        return {
          messages: ids.map((one) =>
            message(one, world.thread ?? (one > 50 ? "t2" : "t1")),
          ),
          acks: [],
          missing: [],
        };
      },
      async room(id: string, thread: string, resume: unknown) {
        states.push({ room: id, resume });
        await answered();
        if (!world.state) return null;
        const {
          typing: _typing,
          id: _id,
          ...rest
        } = room(id, [], ["t1", "t2"]);
        return {
          ...rest,
          t: "state",
          resume: true,
          messages: [message(9)],
          ...(world.unread && {
            unread: world.unread.filter((one) => one !== thread),
          }),
          ...world.state,
        };
      },
    } as unknown as DataflowApi,
    cache,
    account: () => world.account,
    unreadRooms: async () => unread,
  });
  const ids = async (id: string) =>
    (await cache.load(ME, id))?.messages.map((one) => one.id);
  /** Answers the requests that wait, and the ones that they start. */
  const release = async () => {
    world.slow = false;
    for (const done of waiting.splice(0)) done();
    await hub.settled();
  };
  const listener = { notice() {}, live() {}, resync() {} };
  return { cache, hub, reads, states, ids, world, release, listener };
}

test("a burst in a closed room is one read, and the saved room has each message", async () => {
  const { cache, hub, reads, states, ids } = device();
  const id = roomId(1);
  cache.save(ME, room(id, [1, 2]));
  for (let one = 3; one <= 40; one++)
    hub.receive({ book: id, ids: [one], change: "new", seq: one });
  // The live state change of the same burst reads nothing.
  hub.receive({ book: id, ids: [], change: "state", what: "epics", seq: 41 });
  await hub.settled();
  expect(reads).toHaveLength(1);
  expect(await ids(id)).toEqual(Array.from({ length: 40 }, (_, at) => at + 1));
  expect(states).toEqual([]);
  // A room that this device never had reads nothing.
  hub.receive({ book: roomId(2), ids: [3], change: "new", seq: 42 });
  await hub.settled();
  expect(reads).toHaveLength(1);
});

test("a message of a thread that the saved room does not have: the room is read again, one time", async () => {
  const { cache, hub, states } = device();
  const id = roomId(1);
  cache.save(ME, room(id, [1, 2]));
  hub.receive({ book: id, ids: [51, 52], change: "new", seq: 1 });
  await hub.settled();
  expect(states).toEqual([{ room: id, resume: { since: 52, at: 5, rev: 1 } }]);
  const saved = (await cache.load(ME, id))!;
  expect(saved.epics.map((one) => one.id)).toEqual(["t1", "t2"]);
  expect(saved.messages.map((one) => one.id)).toEqual([1, 2, 9, 51, 52]);
  hub.receive({ book: id, ids: [53], change: "new", seq: 2 });
  await hub.settled();
  expect(states).toHaveLength(1);
});

test("the log lost the gap: at most 5 saved rooms with unread messages are read again, the newest first", async () => {
  const rooms = Array.from({ length: 9 }, (_, index) => roomId(index + 1)),
    { cache, hub, states } = device(rooms);
  // This device does not have the first one, and the second one is open.
  for (const id of rooms.slice(1)) cache.save(ME, room(id, [1, 2]));
  const close = hub.listen(rooms[1]!, {
    notice() {},
    live() {},
    resync() {},
  });
  hub.resync(900);
  await Bun.sleep(20);
  expect(states.map((one) => one.room)).toEqual(rooms.slice(2, 7));
  expect(hub.seq()).toBe(900);
  close();
});

const wait = () => Bun.sleep(130);

test("a background read asks for no thread of the room, so the server says if main is unread", async () => {
  const one = async (saved: string[], server: string[]) => {
    const { cache, hub, world } = device([roomId(1)]);
    // As Book.unreadThreads: never the thread that the read asks for.
    world.unread = server;
    cache.save(ME, { ...room(roomId(1), [1, 2]), unread: saved } as Room);
    hub.resync(900);
    await Bun.sleep(20);
    return (await cache.load(ME, roomId(1)))!.unread;
  };
  expect(await one(["main"], ["main"])).toEqual(["main"]);
  // What this device missed made it unread.
  expect(await one([], ["main"])).toEqual(["main"]);
  // You read it on another device.
  expect(await one(["main"], [])).toEqual([]);
});

test("a whole state in the background does not cut main, also when it is read", async () => {
  const id = roomId(1),
    { cache, hub, world } = device([id]);
  world.thread = "main";
  const main = Array.from({ length: 60 }, (_, at) => message(at + 1, "main"));
  const have = { counts: { main: 60 }, countsAt: 60 };
  cache.save(ME, { ...room(id, []), ...have, messages: main } as Room);
  world.state = { ...have, resume: undefined, messages: main.slice(-5) };
  hub.resync(900);
  await Bun.sleep(20);
  expect((await cache.load(ME, id))!.messages).toHaveLength(60);
});

test("reads that never answer give their place to the next rooms, and save nothing when they answer late", async () => {
  const real = globalThis.setTimeout;
  // 15 s (STEP_MS) are 50 ms here.
  globalThis.setTimeout = ((fn: () => void, ms = 0) =>
    real(fn, ms === 15_000 ? 50 : ms)) as typeof setTimeout;
  try {
    const { cache, hub, world, reads, ids, release } = device();
    const rooms = Array.from({ length: 6 }, (_, index) => roomId(index + 1));
    for (const id of rooms) cache.save(ME, room(id, [1, 2]));
    world.slow = true;
    for (const [at, id] of rooms.slice(0, 4).entries())
      hub.receive({ book: id, ids: [3], change: "new", seq: at + 1 });
    await wait();
    world.slow = false;
    for (const [at, id] of rooms.slice(4).entries())
      hub.receive({ book: id, ids: [3], change: "new", seq: at + 5 });
    // The same room goes on too.
    hub.receive({ book: rooms[0]!, ids: [4], change: "new", seq: 7 });
    await wait();
    await wait();
    for (const id of rooms.slice(4)) expect(await ids(id)).toEqual([1, 2, 3]);
    expect(await ids(rooms[0]!)).toEqual([1, 2, 4]);
    await release();
    await wait();
    expect(await ids(rooms[0]!)).toEqual([1, 2, 4]);
    expect(reads).toHaveLength(7);
  } finally {
    globalThis.setTimeout = real;
  }
});

test("a room that opened and closed during its background read keeps what the open saved", async () => {
  const { cache, hub, world, release, listener, ids } = device([roomId(1)]);
  const id = roomId(1);
  cache.save(ME, room(id, [1, 2]));
  world.slow = true;
  hub.resync(900);
  await Bun.sleep(20);
  const close = hub.listen(id, listener);
  cache.save(ME, room(id, [1, 2, 3, 4]));
  close();
  await release();
  expect(await ids(id)).toEqual([1, 2, 3, 4]);
  // Messages by id: they go into the copy that the open saved.
  world.slow = true;
  hub.receive({ book: id, ids: [6], change: "new", seq: 901 });
  await wait();
  const again = hub.listen(id, listener);
  cache.save(ME, room(id, [1, 2, 3, 4, 5]));
  again();
  await release();
  expect(await ids(id)).toEqual([1, 2, 3, 4, 5, 6]);
});

test("the read for a new thread failed: the thread's next message asks again", async () => {
  const { cache, hub, world, states } = device();
  const id = roomId(1);
  cache.save(ME, room(id, [1, 2]));
  world.state = null;
  hub.receive({ book: id, ids: [51], change: "new", seq: 1 });
  await hub.settled();
  world.state = {};
  hub.receive({ book: id, ids: [52], change: "new", seq: 2 });
  await hub.settled();
  expect(states).toHaveLength(2);
  expect((await cache.load(ME, id))!.epics.map((one) => one.id)).toEqual([
    "t1",
    "t2",
  ]);
});

test("a read that ends after the sign-out saves nothing", async () => {
  for (const ids of [[3], []]) {
    const { cache, hub, world, release } = device([roomId(1)]);
    const id = roomId(1);
    cache.save(ME, room(id, [1, 2]));
    world.slow = true;
    if (ids.length) hub.receive({ book: id, ids, change: "new", seq: 1 });
    else hub.resync(900);
    await wait();
    hub.close();
    cache.clear();
    await release();
    expect(await cache.load(ME, id)).toBeNull();
  }
});

test("a read that ends after the account changed saves nothing", async () => {
  const { cache, hub, world, release } = device();
  const id = roomId(1);
  cache.save(ME, room(id, [1, 2]));
  world.slow = true;
  hub.receive({ book: id, ids: [3], change: "new", seq: 1 });
  await wait();
  world.account = "bia@example.com";
  cache.clear();
  await release();
  expect(await cache.load(ME, id)).toBeNull();
});

test("a catch-up with news of many rooms reads 4 of them at a time", async () => {
  const { cache, hub, world, reads, ids, release } = device();
  const rooms = Array.from({ length: 20 }, (_, index) => roomId(index + 1));
  for (const id of rooms) cache.save(ME, room(id, [1, 2]));
  world.slow = true;
  for (const [at, id] of rooms.entries())
    hub.receive({ book: id, ids: [3], change: "new", seq: at + 1 });
  await wait();
  expect(reads).toHaveLength(4);
  await release();
  expect(world.most).toBe(4);
  expect(reads.map((one) => one.room)).toEqual(rooms);
  for (const id of rooms) expect(await ids(id)).toEqual([1, 2, 3]);
});

test("a whole state in the background: the kept messages are read again before the room is saved", async () => {
  const id = roomId(1),
    { cache, hub, world, reads } = device([id]);
  const have = { counts: { t1: 8 }, countsAt: 8, unread: ["t1"] };
  cache.save(ME, { ...room(id, [1, 2, 3, 4, 5, 6, 7, 8]), ...have } as Room);
  world.state = { ...have, resume: undefined, messages: [message(8)] };
  hub.resync(900);
  await Bun.sleep(20);
  expect(reads).toEqual([{ room: id, ids: [1, 2, 3, 4, 5, 6, 7] }]);
  const saved = (await cache.load(ME, id))!;
  expect(saved.messages).toHaveLength(8);
  expect(saved.kept).toBeUndefined();
});
