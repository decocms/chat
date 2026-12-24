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

function device(unread: string[] = []) {
  const cache = createRoomCache(undefined, { schedule: () => 0 }),
    reads: { room: string; ids: number[] }[] = [],
    states: { room: string; resume: unknown }[] = [];
  const hub = createDataflowHub({
    api: {
      async byIds(id: string, ids: readonly number[]) {
        reads.push({ room: id, ids: [...ids] });
        return {
          messages: ids.map((one) => message(one, one > 50 ? "t2" : "t1")),
          acks: [],
          missing: [],
        };
      },
      async room(id: string, _thread: string, resume: unknown) {
        states.push({ room: id, resume });
        const {
          typing: _typing,
          id: _id,
          ...rest
        } = room(id, [], ["t1", "t2"]);
        return { ...rest, t: "state", resume: true, messages: [message(9)] };
      },
    } as unknown as DataflowApi,
    cache,
    account: () => ME,
    unreadRooms: async () => unread,
  });
  const ids = async (id: string) =>
    (await cache.load(ME, id))?.messages.map((one) => one.id);
  return { cache, hub, reads, states, ids };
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
