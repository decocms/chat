// A closed room takes messages: the next open draws all of them in its first frame, also when they came in the second
// that a save waits for its write (room-cache/store.ts, ws-me-dataflow/dataflow.ts).
// scripts/thread-first-frame-browser.ts is the same in a real browser.
import { expect, test } from "bun:test";
import type { Message, Room } from "../shared/room";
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
  const root = createRootRoomSession({
    url: () => "ws://x",
    acceptIdentity: () => false,
    onOpen() {},
    onTransition() {},
    onTerminal() {},
    persist: cache,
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
    api: {
      byIds: async (_room: string, ids: readonly number[]) => ({
        messages: ids.map(message),
        acks: [],
        missing: [],
      }),
    } as unknown as DataflowApi,
    cache,
    account: () => ME,
  });
  return {
    cache,
    root,
    hub,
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
