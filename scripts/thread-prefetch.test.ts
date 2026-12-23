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
                getAll: () => {
                  const req = {
                    result: [...rows.values()].map((r) => structuredClone(r)),
                    onsuccess: undefined as (() => void) | undefined,
                  };
                  queueMicrotask(() => req.onsuccess?.());
                  return req;
                },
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
    /** Holds only this method. */
    holdOn: null as string | null,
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
      if (!state.holdOn || state.holdOn === method) await state.hold;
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
    tabs: () => null,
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
  test("a room that is not in your list any more is not taken from the disk", async () => {
    const r = rig();
    const p = r.start();
    for (let i = 0; i < 3; i++) await r.run();
    p.stop();
    const again = createThreadPrefetch(r.env);
    again.keep([]);
    await tick();
    expect(again.fill(r.state.room, "t1")).toBe(r.state.room);
    expect(r.db.dbs.get("deco-thread-windows")!.size).toBe(0);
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
  test("a list or a room that just came is read soon, not at the next slow pass; after a failure it waits", async () => {
    const waits: number[] = [];
    const queue: (() => void)[] = [];
    let threads = new Map() as Server["threads"];
    const r = rig({
      schedule: (fn, ms) => {
        waits.push(ms);
        queue.push(fn);
      },
      server: () => server({ threads }),
    });
    const p = r.start();
    const run = async () => {
      await tick();
      for (const fn of queue.splice(0)) fn();
      await tick();
    };
    await run();
    // The phone's Inbox: no thread list yet, and a slow pass is on its way.
    p.wake();
    expect(waits.at(-1)).toBe(LIMITS.passMs);
    const list = (id: string) =>
      new Map([
        [
          id,
          { book_id: ROOM, thread: id, ts: 5, done: false, last: { id: 90 } },
        ],
      ]) as unknown as Server["threads"];
    threads = list("t1");
    p.wake();
    expect(waits.at(-1)).toBe(LIMITS.soonMs);
    await run();
    // Once: the slow timer that it passed does nothing.
    expect(r.calls.filter((c) => c.method === "messages.list")).toHaveLength(1);
    // The same list again: the slow pass.
    p.wake();
    expect(waits.at(-1)).toBe(LIMITS.passMs);
    threads = new Map();
    p.wake();
    r.state.refuse = -32603;
    threads = list("t2");
    p.wake();
    await run();
    const n = waits.length;
    threads = new Map();
    p.wake();
    threads = list("t3");
    p.wake();
    expect(waits.slice(n)).toEqual([]);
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

describe("what arrives during a read of it is newer than the read", () => {
  /** The thread drawn from its window, with a check whose `method` waits. */
  async function checking(
    method: string,
    change: (r: ReturnType<typeof rig>) => void,
  ) {
    const r = rig();
    const p = r.start();
    await r.run();
    change(r);
    let release = () => {};
    r.state.hold = new Promise((done) => (release = done));
    r.state.holdOn = method;
    r.state.room = p.fill(r.state.room, "t1");
    r.state.thread = "t1";
    p.shown(r.env.open());
    await tick();
    /** A live event, as the session applies it. */
    const live = (event: RoomEvent) =>
      (r.state.room = reduceRoom(r.state.room, event, ROOM)!);
    const end = async () => {
      release();
      await tick();
      return (id: number) => r.state.room.messages.find((m) => m.id === id);
    };
    return { r, p, live, end };
  }
  test("an edit, a reaction, a delete and a move while the check reads a moved message", async () => {
    const { r, live, end } = await checking("messages.getMany", (r) => {
      r.state.messages = r.state.messages.map((m) =>
        m.id === 70
          ? { ...m, thread: "t2" }
          : m.id >= 50 && m.id <= 54
            ? { ...m, text: "servidor", edited: 1 }
            : m,
      );
    });
    expect(r.calls.at(-1)!.method).toBe("messages.getMany");
    live({ t: "msgEdit", id: 50, text: "viva", edited: 2 });
    live({ t: "reactions", id: 51, reactions: { "👍": [ME] } });
    live({ t: "msgEdit", id: 52, text: "", deleted: 3 });
    live({ t: "moved", id: 53, thread: "t3" });
    live({ t: "msgEdit", id: 70, text: "viva também", edited: 2 });
    const at = await end();
    expect(at(50)!.text).toBe("viva");
    expect(at(51)!.reactions).toEqual({ "👍": [ME] });
    expect(at(52)!.deleted).toBe(3);
    expect(at(53)!.thread).toBe("t3");
    expect(at(70)!.text).toBe("viva também");
    // One that nothing touched takes the server's.
    expect(at(54)!.text).toBe("servidor");
  });
  test("a line that the room lacks, edited while the check reads the page", async () => {
    const { r, p, end } = await checking("messages.list", (r) => {
      // Written after the window was read, and before the room's newest.
      r.state.messages = [...r.state.messages, msg(95)];
    });
    expect(r.state.room.messages.some((m) => m.id === 95)).toBe(false);
    p.notice({ book: ROOM, ids: [95], change: "edit" });
    p.read(
      ROOM,
      {
        messages: [msg(95, "t1", { text: "viva", edited: 2 })],
        acks: [],
        missing: [],
      },
      p.mark(),
    );
    expect((await end())(95)!.text).toBe("viva");
  });
  test("a second edit of a message while the prefetch reads the first", async () => {
    const r = rig();
    const p = r.start();
    await r.run();
    r.state.messages = r.state.messages.map((m) =>
      m.id === 60 ? { ...m, text: "um" } : m,
    );
    let release = () => {};
    r.state.hold = new Promise((done) => (release = done));
    p.notice({ book: ROOM, ids: [60], change: "edit" });
    await r.run();
    r.state.messages = r.state.messages.map((m) =>
      m.id === 60 ? { ...m, text: "dois" } : m,
    );
    p.notice({ book: ROOM, ids: [60], change: "edit" });
    release();
    await tick();
    // Not drawn while it can be old, then right.
    expect(p.fill(r.state.room, "t1")).toBe(r.state.room);
    await r.run();
    expect(
      p.fill(r.state.room, "t1").messages.find((m) => m.id === 60)!.text,
    ).toBe("dois");
  });
  test("a live read before the saved windows came from the disk", async () => {
    const r = rig();
    const p = r.start();
    for (let i = 0; i < 3; i++) await r.run();
    p.stop();
    const again = createThreadPrefetch(r.env);
    again.notice({ book: ROOM, ids: [60], change: "edit" });
    again.read(
      ROOM,
      { messages: [msg(60, "t1", { text: "viva" })], acks: [], missing: [] },
      again.mark(),
    );
    await tick();
    expect(
      again.fill(r.state.room, "t1").messages.find((m) => m.id === 60)!.text,
    ).toBe("viva");
  });
});

describe("two tabs with the same room open, and you lose it", () => {
  /** Two tabs over one browser: the same database and channel, each with the app's own room session. */
  async function tabs() {
    const db = memoryDb();
    const channels: { onmessage: ((e: MessageEvent) => void) | null }[] = [];
    const server$ = {
      refuse: false,
      down: false,
      asked: 0,
      hold: null as Promise<void> | null,
    };
    const tab = () => {
      const timers: (() => void)[] = [];
      const dropped: string[] = [];
      let event: (e: RoomEvent) => void = () => {};
      let prefetch: ReturnType<typeof createThreadPrefetch> | null = null;
      const s = createRootRoomSession({
        url: () => "",
        acceptIdentity: () => false,
        onOpen() {},
        onTransition() {},
        onTerminal: (snapshot) => void prefetch?.lose(snapshot.roomId!),
        persist: {
          load: async () => null,
          save() {},
          drop: (id: string) => void dropped.push(id),
        } as never,
        prefetched: (r, thread) => prefetch?.fill(r, thread) ?? r,
        connection: ((o: { onEvent(e: RoomEvent): void }) => {
          event = o.onEvent;
          return {
            start() {},
            dispose() {},
            send: () => true,
            request: async () => ({ ok: true }),
            resync() {},
          };
        }) as never,
      });
      const me: (typeof channels)[number] & {
        postMessage(m: unknown): void;
        close(): void;
      } = {
        onmessage: null,
        postMessage(data) {
          for (const other of channels)
            if (other !== me)
              setImmediate(() => other.onmessage?.({ data } as MessageEvent));
        },
        close() {},
      };
      channels.push(me);
      const rpc = {
        async call(_method: string, params: { limit: number; thread: string }) {
          const { refuse, down } = server$;
          server$.asked++;
          await server$.hold;
          if (down) return { ok: false, error: { code: -32603, message: "x" } };
          if (refuse)
            return {
              ok: false,
              error: { code: ContentErrorCode.FORBIDDEN, message: "x" },
            };
          const items =
            params.thread === "t1" ? range(1, 90).slice(-params.limit) : [];
          return {
            ok: true,
            result: { items, acks: [], nextCursor: null, hasMore: true },
          };
        },
      };
      prefetch = createThreadPrefetch({
        account: ME,
        idb: db.factory,
        rpc: rpc as never,
        schedule: (fn) => void timers.push(fn),
        server: () => server({ room: s.read().room }),
        allowed: () => true,
        open: () => s.read(),
        merge: (id, events) => s.merge(id, events),
        denied(id) {
          const open = s.read();
          if (open.roomId === id && open.room)
            s.denyMembership(id, open.room.me, open.generation);
          else dropped.push(id);
        },
        tabs: () => me as never,
      });
      s.state.subscribe((v) => prefetch?.shown(v));
      const {
        id: _id,
        typing: _typing,
        ...state
      } = room([...range(86, 90), msg(100, "t2")]);
      /** The room opens, and the server's snapshot says that you are in it (services.ts wraps this read). */
      const reopen = () => {
        s.open("bbbbbbbbbbbb");
        s.open(ROOM);
        const asked = prefetch!.asking();
        event({ t: "state", ...state } as unknown as RoomEvent);
        prefetch!.authorized(ROOM, asked);
      };
      reopen();
      const run = async () => {
        await tick();
        for (const fn of timers.splice(0)) fn();
        await tick();
      };
      const tell = (data: unknown) => me.onmessage?.({ data } as MessageEvent);
      return { s, prefetch, run, dropped, reopen, tell };
    };
    const a = tab(),
      b = tab();
    for (let i = 0; i < 3; i++) {
      await a.run();
      await b.run();
    }
    const saved = () => [...(db.dbs.get("deco-thread-windows")?.keys() ?? [])];
    return { a, b, saved, server$ };
  }
  test("the check is refused in one: both hide the room, the windows go, neither writes one back", async () => {
    const { a, b, saved, server$ } = await tabs();
    expect(saved()).toContain(`${ROOM}/t1`);
    server$.refuse = true;
    // Tab A opens the thread from its window; the check of it is refused. Tab B asks for nothing.
    a.s.selectThread("t1");
    expect(ids(a.s.read().room!)).toHaveLength(60);
    // Tab B has a write on its way.
    b.prefetch.read(ROOM, {
      messages: [msg(90, "t1", { text: "editada" })],
      acks: [],
      missing: [],
    });
    await a.run();
    for (const tab of [a, b]) {
      expect(tab.s.read().phase).toBe("removed");
      expect(tab.s.read().room).toBeNull();
      expect(tab.dropped).toEqual([ROOM]);
    }
    // Late reads, notices and timers in both.
    for (let i = 0; i < 3; i++) {
      for (const tab of [a, b]) {
        tab.prefetch.read(ROOM, { messages: [msg(91)], acks: [], missing: [] });
        tab.prefetch.notice({ book: ROOM, ids: [92], change: "new" });
        await tab.run();
      }
      expect(saved()).toEqual([]);
    }
    const before = room([msg(90)]);
    expect(b.prefetch.fill(before, "t1")).toBe(before);
  });
  test("the tab closes right after the refusal: also a window that only another tab knew is gone", async () => {
    const r = rig();
    const p = r.start();
    for (let i = 0; i < 3; i++) await r.run();
    const rows = r.db.dbs.get("deco-thread-windows")!;
    rows.set(
      `${ROOM}/t9`,
      window([msg(3, "t9")], { key: `${ROOM}/t9`, thread: "t9" }),
    );
    rows.set(
      "bbbbbbbbbbbb/t1",
      window([msg(4)], { key: "bbbbbbbbbbbb/t1", room: "bbbbbbbbbbbb" }),
    );
    p.lose(ROOM);
    // No timer runs: only what the refusal itself started.
    await tick();
    p.stop();
    expect([...rows.keys()]).toEqual(["bbbbbbbbbbbb/t1"]);
  });
  test("a page that the other tab asked for before the refusal does not come back as a window", async () => {
    const { a, b, saved, server$ } = await tabs();
    let release = () => {};
    server$.hold = new Promise((done) => (release = done));
    b.prefetch.resync();
    await b.run();
    server$.refuse = true;
    server$.hold = null;
    a.s.selectThread("t1");
    await a.run();
    release();
    for (let i = 0; i < 3; i++) await b.run();
    expect(b.s.read().phase).toBe("removed");
    expect(saved()).toEqual([]);
  });
  /** Tab A opens the thread, and the refusal of its check waits. The answer was made while you were out. */
  async function late() {
    const all = await tabs();
    let release = () => {};
    all.server$.hold = new Promise((done) => (release = done));
    all.server$.refuse = true;
    all.a.s.selectThread("t1");
    await tick();
    all.server$.hold = null;
    return { ...all, release };
  }
  const phases = (...list: { s: { read(): { phase: string } } }[]) =>
    list.map((tab) => tab.s.read().phase);
  test("a refusal from before both tabs opened the room again closes nothing and deletes nothing", async () => {
    const { a, b, saved, server$, release } = await late();
    server$.refuse = false;
    a.reopen();
    b.reopen();
    const before = saved();
    release();
    for (let i = 0; i < 3; i++) for (const tab of [a, b]) await tab.run();
    expect(phases(a, b)).toEqual(["live", "live"]);
    expect([...a.dropped, ...b.dropped]).toEqual([]);
    expect(saved()).toEqual(before);
    // Lost now, for real: the same refusal acts in both.
    server$.refuse = true;
    a.s.selectThread("t1");
    await a.run();
    expect(phases(a, b)).toEqual(["removed", "removed"]);
    expect(saved()).toEqual([]);
  });
  test("opened again, and lost again before the old refusal came: both still hide it", async () => {
    const { a, b, saved, release } = await late();
    a.reopen();
    b.reopen();
    release();
    for (let i = 0; i < 3; i++) for (const tab of [a, b]) await tab.run();
    expect(phases(a, b)).toEqual(["removed", "removed"]);
    expect(saved()).toEqual([]);
  });
  test("only the other tab opened it again: what this one tells is checked there, not believed", async () => {
    const { a, b, server$, release } = await late();
    server$.refuse = false;
    b.reopen();
    release();
    for (let i = 0; i < 3; i++) for (const tab of [a, b]) await tab.run();
    expect(phases(a, b)).toEqual(["removed", "live"]);
    expect(b.dropped).toEqual([]);
  });
  test("back in the room in the same page, then lost again: the second loss acts too", async () => {
    const { a, b, saved, server$ } = await tabs();
    server$.refuse = true;
    a.s.selectThread("t1");
    await a.run();
    expect(phases(a, b)).toEqual(["removed", "removed"]);
    server$.refuse = false;
    a.reopen();
    b.reopen();
    for (let i = 0; i < 3; i++) for (const tab of [a, b]) await tab.run();
    expect(phases(a, b)).toEqual(["live", "live"]);
    expect(saved()).toContain(`${ROOM}/t1`);
    server$.refuse = true;
    a.s.selectThread("t1");
    await a.run();
    expect(phases(a, b)).toEqual(["removed", "removed"]);
    expect(saved()).toEqual([]);
  });
  test("a doubt that got no answer is asked again", async () => {
    const { a, b, server$, release } = await late();
    a.reopen();
    b.reopen();
    server$.down = true;
    release();
    await a.run();
    expect(phases(a, b)).toEqual(["live", "live"]);
    server$.down = false;
    for (let i = 0; i < 3; i++) await a.run();
    expect(phases(a, b)).toEqual(["removed", "removed"]);
  });
  test("a loss that another tab tells during a check of a doubt is not forgotten", async () => {
    const { a, b, server$, release } = await late();
    server$.refuse = false;
    b.reopen();
    let answer = () => {};
    server$.hold = new Promise((done) => (answer = done));
    // B doubts what A tells, and its own read (you are in) waits. Then you are out, and a third tab tells it.
    release();
    await a.run();
    server$.hold = null;
    server$.refuse = true;
    // Its room session closed it, so the time of the read is not known.
    b.tell({ account: ME, lost: ROOM, asked: 0 });
    expect(phases(b)).toEqual(["live"]);
    answer();
    // No timer: not the next pass of the prefetch, which would find it too.
    await tick();
    expect(phases(b)).toEqual(["removed"]);
  });
  test("after a sign-out, a refusal and another tab's word do nothing", async () => {
    const { a, b, server$, release } = await late();
    a.prefetch.stop();
    b.prefetch.stop();
    const asked = server$.asked;
    release();
    b.tell({ account: ME, lost: ROOM, asked: Date.now() });
    await tick();
    expect(phases(a, b)).toEqual(["live", "live"]);
    expect(server$.asked).toBe(asked);
  });
  test("another account's word does nothing", async () => {
    const { b } = await tabs();
    b.tell({ account: "bia@example.com", lost: ROOM, asked: Date.now() });
    await tick();
    expect(phases(b)).toEqual(["live"]);
  });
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
