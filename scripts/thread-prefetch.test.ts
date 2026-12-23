// The thread prefetch (web/features/thread-prefetch): what a saved thread may draw, what it never draws, and that a
// person without the flag gets nothing of it.
import { describe, expect, test } from "bun:test";
import { threadPrefetchOn } from "../src/flags";
import { ContentErrorCode } from "../shared/contentRpc";
import type { Message, Room, RoomEvent } from "../shared/room";
import type { MeResult } from "../shared/schemas";
import type { Server } from "../shared/state/types";
import { resumeOf } from "../shared/replica/sync";
import { reduceRoom } from "../shared/replica/reduce";
import {
  createPrefetchGate,
  START_MS,
} from "../web/features/thread-prefetch/gate";
import {
  createThreadPrefetch,
  LIMITS,
  type PrefetchEnvironment,
} from "../web/features/thread-prefetch/prefetch";
import { prefetchCandidates } from "../web/features/thread-prefetch/candidates";
import type { ThreadWindow } from "../web/features/thread-prefetch/store";
import { fillRoom, takeRead } from "../web/features/thread-prefetch/window";
import { createRootRoomSession } from "../web/features/root-room/session";
import { lazyChunkFiles } from "../web/build/lazyChunks";
import { createNavTracker } from "../web/features/rum/nav";

const ME = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";
const msg = (id: number, thread = "t1", more: Partial<Message> = {}) =>
  ({
    id,
    thread,
    author: "bia@example.com",
    ts: id,
    text: `m${id}`,
    ...more,
  }) as Message;
const range = (from: number, to: number, thread = "t1") =>
  Array.from({ length: to - from + 1 }, (_, i) => msg(from + i, thread));
const room = (messages: Message[], more: Partial<Room> = {}) =>
  ({
    id: ROOM,
    me: ME,
    book: { title: "Sala" },
    messages,
    epics: [
      { id: "t1", title: "Um", tasks: [], last: 500 },
      { id: "t2", title: "Dois", tasks: [], last: 400 },
    ],
    members: [ME, "bia@example.com"],
    online: [],
    suggestions: [],
    typing: {},
    at: 1,
    rev: 1,
    ...more,
  }) as unknown as Room;
const window = (
  messages: Message[],
  more: Partial<ThreadWindow> = {},
): ThreadWindow => ({
  key: `${ROOM}/t1`,
  account: ME,
  room: ROOM,
  thread: "t1",
  messages,
  acks: [],
  at: 500,
  savedAt: Date.now(),
  ...more,
});
const ids = (value: Room, thread = "t1") =>
  value.messages.filter((m) => m.thread === thread).map((m) => m.id);

/** The part of IndexedDB that the store uses. */
function memoryDb() {
  const dbs = new Map<string, Map<string, unknown>>();
  const later = (fn: () => void) => void setImmediate(fn);
  const open = new Map<string, { onversionchange?: () => void }[]>();
  const factory = {
    open(name: string) {
      const req: Record<string, unknown> & {
        onupgradeneeded?: () => void;
        onsuccess?: () => void;
      } = {};
      later(() => {
        const fresh = !dbs.has(name);
        const rows = dbs.get(name) ?? new Map<string, unknown>();
        dbs.set(name, rows);
        const db = {
          onversionchange: undefined as (() => void) | undefined,
          close() {},
          createObjectStore() {},
          transaction() {
            const tx = {
              oncomplete: undefined as (() => void) | undefined,
              objectStore: () => ({
                getAll: () => ({
                  result: [...rows.values()].map((r) => structuredClone(r)),
                }),
                put: (row: { key: string }) =>
                  void rows.set(row.key, structuredClone(row)),
                delete: (key: string) => void rows.delete(key),
              }),
            };
            later(() => tx.oncomplete?.());
            return tx;
          },
        };
        open.set(name, [...(open.get(name) ?? []), db]);
        req.result = db;
        if (fresh) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
    deleteDatabase(name: string) {
      for (const db of open.get(name) ?? []) db.onversionchange?.();
      dbs.delete(name);
      return {};
    },
  };
  return { factory: factory as unknown as IDBFactory, dbs };
}
const tick = async (n = 20) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r));
};
const server = (value: Partial<Server> = {}): Server =>
  ({
    account: ME,
    me: null,
    threads: new Map(),
    room: null,
    online: {},
    dismissed: new Map(),
    ...value,
  }) as Server;

/** A server with one thread, and a prefetch over it. Timers run only when the test says. */
function rig(more: Partial<PrefetchEnvironment> = {}) {
  const db = memoryDb();
  const timers: (() => void)[] = [];
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const merged: RoomEvent[] = [];
  const opened: boolean[] = [];
  const denied: string[] = [];
  const state = {
    messages: range(1, 90),
    refuse: null as number | null,
    hold: null as Promise<void> | null,
    room: room([...range(86, 90), msg(100, "t2")]),
    generation: 1,
    thread: "main",
  };
  const answer = (method: string, params: Record<string, unknown>) => {
    if (state.refuse)
      return { ok: false, error: { code: state.refuse, message: "x" } };
    if (method === "messages.list") {
      const items = state.messages
        .filter((m) => m.thread === params.thread)
        .slice(-Number(params.limit));
      return {
        ok: true,
        result: { items, acks: [], nextCursor: "c", hasMore: true },
      };
    }
    const want = params.ids as number[];
    const items = state.messages.filter((m) => want.includes(m.id));
    return {
      ok: true,
      result: {
        items,
        acks: [],
        missing: want.filter((id) => !items.some((m) => m.id === id)),
      },
    };
  };
  const rpc = {
    async call(method: string, params: Record<string, unknown>) {
      calls.push({ method, params });
      const out = answer(method, params);
      await state.hold;
      return out;
    },
    async batch(list: { method: string; params: Record<string, unknown> }[]) {
      return Promise.all(list.map((c) => rpc.call(c.method, c.params)));
    },
  };
  const env: PrefetchEnvironment = {
    account: ME,
    idb: db.factory,
    rpc: rpc as unknown as PrefetchEnvironment["rpc"],
    schedule: (fn) => void timers.push(fn),
    server: () => server({ room: state.room }),
    allowed: () => true,
    open: () =>
      ({
        roomId: state.room.id,
        room: state.room,
        thread: state.thread,
        phase: "live",
        generation: state.generation,
      }) as ReturnType<PrefetchEnvironment["open"]>,
    merge(id, events) {
      merged.push(...events);
      for (const event of events)
        state.room = reduceRoom(state.room, event, id)!;
    },
    denied: (id) => void denied.push(id),
    opened: (_room, _thread, hit) => void opened.push(hit),
    ...more,
  };
  const run = async () => {
    await tick();
    for (const fn of timers.splice(0)) fn();
    await tick();
  };
  const start = () => createThreadPrefetch(env);
  return { db, calls, merged, opened, denied, state, env, start, run };
}

describe("the flag", () => {
  const people = new Set([
    new Bun.CryptoHasher("sha256").update(ME).digest("hex"),
  ]);
  test("is for the people of the list, by hash", async () => {
    expect(await threadPrefetchOn({}, " Ana@Example.com ", people)).toBe(true);
    expect(await threadPrefetchOn({}, "bia@example.com", people)).toBe(false);
    expect(await threadPrefetchOn({}, "", people)).toBe(false);
  });
  test("the Worker var replaces the list", async () => {
    expect(await threadPrefetchOn({ THREAD_PREFETCH: "off" }, ME, people)).toBe(
      false,
    );
    expect(
      await threadPrefetchOn(
        { THREAD_PREFETCH: "on" },
        "bia@example.com",
        people,
      ),
    ).toBe(true);
    expect(
      await threadPrefetchOn(
        { THREAD_PREFETCH: "bia@example.com" },
        ME,
        people,
      ),
    ).toBe(false);
  });
  test("local development has it", async () => {
    expect(
      await threadPrefetchOn(
        { DEV_EMAIL: "dev@example.com" },
        "dev@example.com",
        people,
      ),
    ).toBe(true);
  });
});

describe("the gate", () => {
  const me = (on: boolean, email = ME) =>
    ({
      email,
      books: [],
      flags: on ? { thread_prefetch: true } : {},
    }) as unknown as MeResult;
  function gate(saved: Record<string, string> = {}) {
    const timers: [() => void, number][] = [];
    const kept = new Map(Object.entries(saved));
    const log: string[] = [];
    let loads = 0;
    const deleted: string[] = [];
    const value = createPrefetchGate({
      idb: {
        deleteDatabase: (name: string) => void deleted.push(name),
      } as unknown as IDBFactory,
      storage: {
        getItem: (k) => kept.get(k) ?? null,
        setItem: (k, v) => void kept.set(k, v),
      },
      schedule: (fn, ms) => void timers.push([fn, ms]),
      environment: {} as never,
      load: async () => {
        loads++;
        return {
          createThreadPrefetch: (env: PrefetchEnvironment) =>
            ({
              stop: () => log.push(`stop ${env.account}`),
              notice: (n: { ids: number[] }) => log.push(`notice ${n.ids}`),
              fill: () => {
                throw new Error("bug");
              },
            }) as never,
        };
      },
    });
    const run = async () => {
      for (const [fn] of timers.splice(0)) fn();
      await tick(3);
    };
    return { value, timers, run, log, deleted, loads: () => loads };
  }
  test("without the flag: no chunk, no timer, no database", async () => {
    const g = gate();
    g.value.follow(me(false));
    g.value.notice({ book: ROOM, ids: [1], change: "new" });
    const r = room([]);
    expect(g.value.fill(r, "t1")).toBe(r);
    g.value.clear();
    await g.run();
    expect([g.loads(), g.timers.length, g.deleted.length]).toEqual([0, 0, 0]);
  });
  test("with it: loads once the page settled, with what /realtime said meanwhile; a bug in it changes nothing", async () => {
    const g = gate();
    g.value.follow(me(true));
    g.value.follow(me(true));
    expect(g.timers.map(([, ms]) => ms)).toEqual([START_MS]);
    g.value.notice({ book: ROOM, ids: [7], change: "delete" });
    await g.run();
    expect(g.loads()).toBe(1);
    expect(g.log).toEqual(["notice 7"]);
    const r = room([]);
    expect(g.value.fill(r, "t1")).toBe(r);
  });
  test("the flag went off while the app was closed: the first answer deletes the copies, once", () => {
    const g = gate({ "deco-thread-prefetch": "1" });
    g.value.follow(me(false));
    g.value.follow(me(false));
    expect(g.deleted).toEqual(["deco-thread-windows"]);
  });
  test("a sign-out, another account or the flag going off stop it and delete the copies", async () => {
    const g = gate();
    g.value.follow(me(true));
    await g.run();
    g.value.follow(me(false));
    expect(g.log).toEqual([`stop ${ME}`]);
    expect(g.deleted).toEqual(["deco-thread-windows"]);
    g.value.follow(me(true));
    g.value.clear();
    await g.run();
    // It was still loading: it never starts.
    expect(g.loads()).toBe(1);
  });
});

test("the build's warm list, which every tab downloads, leaves its chunk out", () => {
  const chunk = (fileName: string, facadeModuleId: string | null, more = {}) =>
    ({
      type: "chunk",
      fileName,
      facadeModuleId,
      imports: [],
      dynamicImports: [],
      ...more,
    }) as const;
  expect(
    lazyChunkFiles(
      {
        "assets/main.js": chunk("assets/main.js", "/x/web/main.ts", {
          dynamicImports: ["assets/app.js"],
        }),
        "assets/app.js": chunk("assets/app.js", "/x/web/app.ts", {
          dynamicImports: ["assets/p.js", "assets/v.js"],
        }),
        "assets/p.js": chunk(
          "assets/p.js",
          "/x/web/features/thread-prefetch/prefetch.ts",
        ),
        "assets/v.js": chunk(
          "assets/v.js",
          "/x/web/features/files/FileViewer.svelte",
        ),
      },
      "assets/main.js",
    ),
  ).toEqual(["assets/v.js"]);
});

describe("a window in the room", () => {
  test("adds the older lines and nothing about the thread's end or the resume point", () => {
    const before = room([...range(86, 90), msg(100, "t2")]);
    const after = fillRoom(before, window(range(40, 90)));
    expect(ids(after)).toEqual(range(40, 90).map((m) => m.id));
    expect(after.full).toBe(before.full);
    expect(resumeOf(after)).toEqual(resumeOf(before)!);
  });
  test("the room's own copy of a message wins", () => {
    const after = fillRoom(
      room([msg(89, "t1", { text: "novo", deleted: null }), msg(90)]),
      window([msg(88), msg(89), msg(90)]),
    );
    expect(after.messages.find((m) => m.id === 89)!.text).toBe("novo");
  });
  test("a line newer than the room's newest waits for the server", () => {
    const after = fillRoom(
      room([msg(90)]),
      window([msg(89), msg(90), msg(95)]),
    );
    expect(ids(after)).toEqual([89, 90]);
  });
  test("a possible gap draws nothing", () => {
    const before = room(range(200, 204));
    expect(fillRoom(before, window(range(40, 90)))).toBe(before);
  });
  test("another account's, another room's, or a whole thread: nothing", () => {
    const before = room([msg(90)]);
    expect(
      fillRoom(before, window(range(80, 90), { account: "bia@example.com" })),
    ).toBe(before);
    expect(
      fillRoom(before, window(range(80, 90), { room: "bbbbbbbbbbbb" })),
    ).toBe(before);
    const whole = room([msg(90)], { full: ["t1"] });
    expect(fillRoom(whole, window(range(80, 90)))).toBe(whole);
  });
  test("a read updates it: new, edited, moved away, gone, and never one before its first", () => {
    const next = takeRead(window(range(10, 14)), {
      messages: [
        msg(5),
        msg(11, "t1", { text: "editada" }),
        msg(12, "t2"),
        msg(20),
      ],
      acks: [],
      missing: [13],
    });
    expect(next.messages.map((m) => [m.id, m.text])).toEqual([
      [10, "m10"],
      [11, "editada"],
      [14, "m14"],
      [20, "m20"],
    ]);
  });
});

describe("the prefetch", () => {
  test("reads the likely threads and draws one from the first frame, then checks it", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    expect(
      r.calls.filter((c) => c.method === "messages.list").length,
    ).toBeGreaterThan(0);
    r.state.room = p.fill(r.state.room, "t1");
    expect(ids(r.state.room)).toHaveLength(LIMITS.page);
    expect(r.opened).toEqual([true]);
    // An edit and a reaction that it missed.
    r.state.messages = r.state.messages.map((m) =>
      m.id === 50 ? { ...m, text: "editada", edited: 9 } : m,
    );
    r.state.thread = "t1";
    p.shown(r.env.open());
    await tick();
    expect(r.state.room.messages.find((m) => m.id === 50)!.text).toBe(
      "editada",
    );
    expect(r.merged.some((e) => e.t === "msg")).toBe(false);
    // Checked once.
    const n = r.calls.length;
    p.shown(r.env.open());
    await tick();
    expect(r.calls.length).toBe(n);
  });
  test("a click while it downloads opens as today", async () => {
    const r = rig();
    let release = () => {};
    r.state.hold = new Promise((done) => (release = done));
    const p = r.start();
    await r.run();
    expect(p.fill(r.state.room, "t1")).toBe(r.state.room);
    expect(r.opened).toEqual([false]);
    release();
    await tick();
    expect(p.fill(r.state.room, "t1")).not.toBe(r.state.room);
  });
  test("a live message during the download is not lost by it", async () => {
    const r = rig();
    let release = () => {};
    r.state.hold = new Promise((done) => (release = done));
    const p = r.start();
    await r.run();
    p.notice({ book: ROOM, ids: [91], change: "new" });
    p.read(ROOM, { messages: [msg(91)], acks: [], missing: [] });
    release();
    await tick();
    expect(ids(p.fill(room([msg(91)]), "t1")).at(-2)).toBe(90);
    expect(ids(p.fill(room([msg(91)]), "t1")).at(-1)).toBe(91);
  });
  test("a message deleted or edited, not read yet: its window does not draw", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    p.notice({ book: ROOM, ids: [60], change: "delete" });
    expect(p.fill(r.state.room, "t1")).toBe(r.state.room);
    p.read(ROOM, {
      messages: [msg(60, "t1", { text: "", deleted: 5 })],
      acks: [],
      missing: [],
    });
    expect(
      p.fill(r.state.room, "t1").messages.find((m) => m.id === 60)!.deleted,
    ).toBe(5);
  });
  test("nobody else reads a room that is not saved: it reads what changed itself", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    p.notice({ book: ROOM, ids: [60], change: "edit" });
    await r.run();
    expect(r.calls).toContainEqual({
      method: "messages.getMany",
      params: { room: ROOM, ids: [60] },
    });
    expect(p.fill(r.state.room, "t1")).not.toBe(r.state.room);
  });
  test("a refusal deletes the room's windows, a removed room too", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    p.keep([]);
    expect(p.fill(r.state.room, "t1")).toBe(r.state.room);
    await r.run();
    expect([...(r.db.dbs.get("deco-thread-windows")?.keys() ?? [])]).toEqual(
      [],
    );
    r.state.refuse = ContentErrorCode.FORBIDDEN;
    p.wake();
    await r.run();
    expect(r.denied).toContain(ROOM);
  });
  test("a refusal at the check deletes it", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    r.state.room = p.fill(r.state.room, "t1");
    r.state.thread = "t1";
    r.state.refuse = ContentErrorCode.FORBIDDEN;
    p.shown(r.env.open());
    await tick();
    expect(r.denied).toEqual([ROOM]);
    expect(p.fill(room([msg(90)]), "t1").messages).toHaveLength(1);
  });
  test("saved: the next page draws it with no request; another account never", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    await r.run();
    p.stop();
    const n = r.calls.length;
    const again = createThreadPrefetch(r.env);
    await tick();
    expect(again.fill(r.state.room, "t1")).not.toBe(r.state.room);
    expect(r.calls.length).toBe(n);
    again.stop();
    const other = createThreadPrefetch({
      ...r.env,
      account: "bia@example.com",
    });
    await tick();
    expect(
      other.fill({ ...r.state.room, me: "bia@example.com" }, "t1").messages,
    ).toHaveLength(6);
    expect(r.db.dbs.get("deco-thread-windows")!.size).toBe(0);
  });
  test("a sign-out during a download or a write leaves nothing", async () => {
    const r = rig();
    let release = () => {};
    r.state.hold = new Promise((done) => (release = done));
    const p = r.start();
    await r.run();
    p.stop();
    r.db.factory.deleteDatabase("deco-thread-windows");
    release();
    await r.run();
    await r.run();
    expect(r.db.dbs.get("deco-thread-windows")?.size ?? 0).toBe(0);
    expect(p.fill(r.state.room, "t1")).toBe(r.state.room);
  });
  test("hidden, offline or save-data: no request; no answer: it waits", async () => {
    let on = false;
    const r = rig({ allowed: () => on });
    r.start();
    await r.run();
    expect(r.calls).toEqual([]);
    on = true;
    r.state.refuse = -32603;
    await r.run();
    // Both workers asked once, then the pass stopped.
    expect(r.calls.length).toBeLessThanOrEqual(LIMITS.parallel);
  });
  test("a whole life of it asks for messages only, and saves no read point", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    p.notice({ book: ROOM, ids: [60], change: "edit" });
    await r.run();
    const unread = r.state.room.unread;
    r.state.room = p.fill(r.state.room, "t1");
    r.state.thread = "t1";
    p.shown(r.env.open());
    await tick();
    p.resync();
    await r.run();
    expect([...new Set(r.calls.map((c) => c.method))].sort()).toEqual([
      "messages.getMany",
      "messages.list",
    ]);
    expect(r.state.room.unread).toEqual(unread);
  });
  test("its hourly budget", async () => {
    const r = rig();
    const p = r.start();
    for (let i = 0; i < 300; i++) {
      p.resync();
      p.wake();
      for (let k = 0; k < 2; k++) await r.run();
    }
    expect(r.calls.length).toBeLessThanOrEqual(
      LIMITS.requests + LIMITS.parallel,
    );
  });
});

test("the likely threads: the open room's, the Inbox's, the newest rooms' main; done ones never", () => {
  const list = prefetchCandidates(
    server({
      room: room([], {
        epics: [
          { id: "a", last: 1, tasks: [] },
          { id: "b", last: 2, tasks: [] },
          { id: "c", last: 3, tasks: [], done: 1 },
        ] as unknown as Room["epics"],
      }),
      threads: new Map([
        [
          "x",
          {
            book_id: "bbbbbbbbbbbb",
            thread: "x",
            ts: 5,
            done: false,
            last: { id: 9 },
          },
        ],
        [
          "y",
          {
            book_id: "bbbbbbbbbbbb",
            thread: "y",
            ts: 6,
            done: true,
            last: null,
          },
        ],
      ]) as unknown as Server["threads"],
      me: {
        books: [{ id: "cccccccccccc", updated_at: 1 }],
      } as unknown as MeResult,
    }),
  );
  expect(list.map((c) => `${c.room[0]}/${c.thread}`)).toEqual([
    "a/b",
    "a/a",
    "b/x",
    "c/main",
  ]);
});

describe("the room session", () => {
  function session(prefetched?: (room: Room, thread: string) => Room) {
    const seen: number[][] = [];
    let event: (e: RoomEvent) => void = () => {};
    const transitions: string[] = [];
    const sent: string[] = [];
    const s = createRootRoomSession({
      url: () => "",
      acceptIdentity: () => false,
      onOpen() {},
      onTransition: (t) => void transitions.push(t.event.t),
      onTerminal() {},
      ...(prefetched ? { prefetched } : {}),
      connection: ((o: { onEvent(e: RoomEvent): void }) => {
        event = o.onEvent;
        return {
          start() {},
          dispose() {},
          send: (c: { t: string }) => !!sent.push(c.t),
          request: async () => ({ ok: true }),
          resync() {},
        };
      }) as never,
    });
    s.state.subscribe((v) => {
      if (v.room && v.thread === "t1") seen.push(ids(v.room));
    });
    s.open(ROOM);
    const {
      id: _id,
      typing: _typing,
      ...state
    } = room([...range(86, 90), msg(100, "t2")]);
    event({ t: "state", ...state } as unknown as RoomEvent);
    return { s, seen, transitions, sent };
  }
  test("the thread's first state has the saved lines", () => {
    const { s, seen } = session((r) => fillRoom(r, window(range(40, 90))));
    s.selectThread("t1");
    expect(seen[0]).toHaveLength(51);
  });
  test("without the flag: as today", () => {
    const { s, seen } = session();
    s.selectThread("t1");
    expect(seen[0]).toEqual([86, 87, 88, 89, 90]);
  });
  test("merge: older lines join with no transition, an edit is one", () => {
    const { s, transitions, sent } = session();
    transitions.length = 0;
    sent.length = 0;
    s.merge(ROOM, [
      { t: "older", thread: "t1", messages: [msg(85)], more: true },
      { t: "msgEdit", id: 86, text: "x" },
    ]);
    expect(ids(s.read().room!)).toEqual([85, 86, 87, 88, 89, 90]);
    expect(transitions).toEqual(["msgEdit"]);
    // Nothing goes to the server for it: no thread.open, so nothing is read.
    expect(sent).toEqual([]);
    s.merge("bbbbbbbbbbbb", [{ t: "msgEdit", id: 86, text: "y" }]);
    expect(s.read().room!.messages.find((m) => m.id === 86)!.text).toBe("x");
  });
});

test("RUM: the thread's source and its fill, once each", () => {
  let now = 0;
  const out: unknown[] = [];
  const t = createNavTracker({
    skipFirst: false,
    now: () => now,
    afterPaint: (fn) => fn(),
    started() {},
    measured: (kind, src, ms, more) =>
      void out.push([kind, src, ms, more.rows]),
    filled: (src, ms) => void out.push(["fill", src, ms]),
    synced() {},
  });
  t.rendered(ROOM, "main", 60, true);
  out.length = 0;
  t.intent(0);
  t.prefetched(ROOM, "t1", true);
  now = 20;
  t.rendered(ROOM, "t1", 60, true);
  expect(out).toEqual([
    ["thread", "prefetch_hit", 20, 60],
    ["fill", "prefetch_hit", 20],
  ]);
  out.length = 0;
  t.intent(20);
  t.prefetched(ROOM, "t2", false);
  now = 30;
  t.rendered(ROOM, "t2", 5, true);
  now = 220;
  t.rendered(ROOM, "t2", 60, true);
  t.rendered(ROOM, "t2", 61, true);
  expect(out).toEqual([
    ["thread", "prefetch_miss", 10, 5],
    ["fill", "prefetch_miss", 200],
  ]);
  out.length = 0;
  t.intent(220);
  now = 230;
  t.rendered(ROOM, "t1", 60, true);
  expect(out[0]).toEqual(["thread", "idb_full", 10, 60]);
});
