// "Programar envio" on the server (src/scheduled.ts, Book's schedule.* commands): one message always, whatever races or
// restarts; the check at send time; who can see what; the limits. A real Book on SQLite.
//   bun test scripts/scheduled-messages.test.ts
import { Database } from "bun:sqlite";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  mock,
  setSystemTime,
  test,
} from "bun:test";
import type { RoomCommand } from "../shared/commands";
import {
  SCHEDULE_AHEAD_MS,
  SCHEDULE_LATE_MS,
  SCHEDULE_MAX,
  SCHEDULE_REFUSED,
  SCHEDULE_UNDO_MS,
  type ScheduledItem,
} from "../shared/schedule";
import { MESSAGE_TEXT_LIMIT } from "../shared/composition";
import { handleContentRpc, type ContentPorts } from "../src/contentRpc";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
const { Book } = await import("../src/book");
type BookObject = InstanceType<typeof Book>;

const ANA = "ana@x.com",
  BIA = "bia@x.com",
  ROOM = "b1e9be13fb69",
  TEXT = "O catálogo novo está no ar",
  MIN = 60_000,
  NOW = Date.parse("2026-12-28T12:00:00Z");
afterEach(() => void setSystemTime());
// No model and no network: a posted line asks the router, which fails here.
const realFetch = globalThis.fetch;
beforeAll(() => {
  globalThis.fetch = (async () => new Response("", { status: 503 })) as never;
});
afterAll(() => void (globalThis.fetch = realFetch));

// The DO's SQLite (ctx.storage.sql) over bun:sqlite.
function sqlStorage(db: Database) {
  return {
    exec(query: string, ...binds: unknown[]) {
      const many = query.split(";").filter((q) => q.trim()).length > 1;
      let rows: Record<string, unknown>[] = [];
      let written = 0;
      if (many && !binds.length) db.run(query);
      else {
        const stmt = db.query(query);
        if (stmt.columnNames.length)
          rows = stmt.all(...(binds as never[])) as Record<string, unknown>[];
        else written = db.run(query, binds as never[]).changes;
      }
      return {
        toArray: () => rows,
        one: () => {
          if (!rows[0]) throw new Error("no row");
          return rows[0];
        },
        rowsWritten: written,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
    get databaseSize() {
      return 0;
    },
  };
}

/** The room's storage, its alarm and D1's members outlive the object: `open` is a restart. */
function world() {
  const db = new Database(":memory:"),
    members = new Set([ANA, BIA]),
    kv = new Map<string, unknown>(),
    tracked: string[] = [],
    poked: { email: string; body: string }[] = [];
  const w = {
    db,
    members,
    tracked,
    poked,
    alarm: null as number | null,
    /** Runs inside the membership read of a send; a throw is D1 away. */
    onMemberRead: undefined as (() => unknown) | undefined,
    waits: [] as Promise<unknown>[],
  };
  const answer = async (q: string, binds: unknown[]) => {
    if (/^\s*SELECT 1 FROM members WHERE book_id/.test(q)) {
      await w.onMemberRead?.();
      return members.has(String(binds[1])) ? [{ 1: 1 }] : [];
    }
    if (/SELECT email FROM members WHERE book_id/.test(q))
      return [...members].map((email) => ({ email }));
    if (/INSERT INTO events/.test(q)) tracked.push(binds.join(" "));
    return [];
  };
  const prepare = (q: string) => {
    let binds: unknown[] = [];
    const stmt = {
      bind: (...b: unknown[]) => ((binds = b), stmt),
      first: async () => (await answer(q, binds))[0] ?? null,
      all: async () => ({ results: await answer(q, binds) }),
      run: async () => (await answer(q, binds), { meta: { changes: 0 } }),
      raw: async () => [],
    };
    return stmt;
  };
  const open = async (): Promise<BookObject> => {
    const ctx = {
      storage: {
        sql: sqlStorage(db),
        kv: {
          get: (k: string) => kv.get(k),
          put: (k: string, v: unknown) => void kv.set(k, v),
        },
        setAlarm: async (at: number) => void (w.alarm = at),
        getAlarm: async () => w.alarm,
        deleteAlarm: async () => void (w.alarm = null),
      },
      waitUntil: (p: Promise<unknown>) => void w.waits.push(p.catch(() => {})),
      getWebSockets: () => [],
      getTags: () => [],
      blockConcurrencyWhile: (f: () => Promise<unknown>) => f(),
    };
    const b = new Book(
      ctx as never,
      {
        DB: { prepare, batch: async () => [] },
        DOC_ROOMS: {
          idFromName: (name: string) => name,
          get: () => new Proxy({}, { get: () => async () => undefined }),
        },
        PEOPLE: {
          idFromName: (email: string) => email,
          get: (email: string) => ({
            fetch: async (_url: string, init?: { body?: string }) => (
              poked.push({ email, body: init?.body ?? "" }),
              Response.json({})
            ),
          }),
        },
      } as never,
    );
    b.bind(ROOM);
    // What the object does before its first event (blockConcurrencyWhile).
    await Bun.sleep(0);
    return b;
  };
  /** The platform's alarm: it is off while it runs, and only comes when it is set and due. */
  const ring = async (b: BookObject) => {
    if (w.alarm === null || w.alarm > Date.now()) return false;
    w.alarm = null;
    await b.alarm();
    return true;
  };
  return Object.assign(w, { open, ring });
}
type Out = {
  ok: boolean;
  error?: string;
  code?: string;
  items: ScheduledItem[];
};
async function run(
  b: BookObject,
  email: string,
  command: RoomCommand,
): Promise<Out> {
  const out = await b.httpCommand(ROOM, email, command);
  if (!out.ok)
    return { ok: false, error: out.error, code: out.code, items: [] };
  const event = out.events.find(
    (e) => (e as { t: string }).t === "scheduled",
  ) as { items?: ScheduledItem[] } | undefined;
  return { ok: true, items: event?.items ?? [] };
}
const ID = "11111111-aaaa-4bbb-8ccc-000000000001";
const add = (b: BookObject, over: object = {}, email = ANA) =>
  run(b, email, {
    t: "schedule.add",
    id: ID,
    thread: "main",
    text: TEXT,
    at: NOW + 10 * MIN,
    ...over,
  });
const list = async (b: BookObject, email = ANA) =>
  (await run(b, email, { t: "schedule.list" })).items;
const posts = (w: { db: Database }) =>
  w.db
    .query(
      `SELECT author, text, thread, reply_to, client_id, ts FROM messages WHERE author != 'ai' ORDER BY id`,
    )
    .all() as {
    author: string;
    text: string;
    thread: string;
    reply_to: number | null;
    client_id: string;
    ts: number;
  }[];

describe("the time comes", () => {
  test("the alarm sends it as its author's own message, and the row is gone", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    expect((await add(b)).items).toMatchObject([
      { id: ID, text: TEXT, at: NOW + 10 * MIN, state: "waiting" },
    ]);
    expect<number | null>(w.alarm).toBe(NOW + 10 * MIN);
    expect(posts(w)).toEqual([]);
    setSystemTime(NOW + 10 * MIN);
    expect(await w.ring(b)).toBe(true);
    expect(posts(w)).toMatchObject([
      { author: ANA, text: TEXT, thread: "main", ts: NOW + 10 * MIN },
    ]);
    expect(await list(b)).toEqual([]);
  });
  test("other users of the alarm keep theirs: an early alarm sends nothing and is set again", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    await b.wakeAt(NOW + MIN);
    setSystemTime(NOW + MIN);
    await w.ring(b);
    expect(posts(w)).toEqual([]);
    expect(w.alarm).not.toBeNull();
    expect(w.alarm!).toBeLessThanOrEqual(NOW + 10 * MIN);
  });
  test("a restart keeps the row and sets a lost alarm again", async () => {
    setSystemTime(NOW);
    const w = world();
    await add(await w.open());
    w.alarm = null;
    const b = await w.open();
    expect<number | null>(w.alarm).toBe(NOW + 10 * MIN);
    setSystemTime(NOW + 11 * MIN);
    await w.ring(b);
    expect(posts(w)).toHaveLength(1);
  });
  test("several due go in the order of their times", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b, { id: "second-0001", text: "dois", at: NOW + 3 * MIN });
    await add(b, { id: "first-00001", text: "um", at: NOW + 2 * MIN });
    setSystemTime(NOW + 4 * MIN);
    await w.ring(b);
    expect(posts(w).map((m) => m.text)).toEqual(["um", "dois"]);
  });
  test("a server away for longer than an hour sends nothing old: it fails with its text", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    setSystemTime(NOW + 10 * MIN + SCHEDULE_LATE_MS + 1);
    await w.ring(b);
    expect(posts(w)).toEqual([]);
    expect(await list(b)).toMatchObject([
      { text: TEXT, state: "failed", error: "late" },
    ]);
  });
});

describe("exactly one message", () => {
  test("two alarms, and an alarm after it was sent", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    setSystemTime(NOW + 10 * MIN);
    await Promise.all([b.alarm(), b.alarm()]);
    await b.alarm();
    expect(posts(w)).toHaveLength(1);
  });
  test("a double 'Enviar agora' and the alarm at the same moment", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    setSystemTime(NOW + 10 * MIN);
    const now = () => run(b, ANA, { t: "schedule.now", id: ID });
    const [one, two] = await Promise.all([now(), now(), b.alarm()]);
    expect([one.ok, two.ok]).toEqual([true, true]);
    expect((await now()).ok).toBe(true);
    expect(posts(w)).toHaveLength(1);
    expect(await list(b)).toEqual([]);
  });
  test("the same add twice is one row, and after it was sent it is nothing", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await Promise.all([add(b), add(b)]);
    expect(await list(b)).toHaveLength(1);
    await run(b, ANA, { t: "schedule.now", id: ID });
    expect((await add(b)).ok).toBe(true);
    expect(await list(b)).toEqual([]);
    expect(posts(w)).toHaveLength(1);
  });
  test("a run cut before the message: the next object sends it once", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    setSystemTime(NOW + 10 * MIN);
    // The object stops in the membership read and never comes back.
    w.onMemberRead = () => new Promise(() => {});
    void b.alarm();
    await Bun.sleep(1);
    w.onMemberRead = undefined;
    w.alarm = null;
    const next = await w.open();
    expect(w.alarm).not.toBeNull();
    await w.ring(next);
    expect(posts(w)).toHaveLength(1);
    expect(await list(next)).toEqual([]);
  });
  test("a run cut after the message: the row goes and nothing is sent again", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    await run(b, ANA, { t: "schedule.now", id: ID });
    // As the storage is when the object stopped between the message and the end of the run.
    w.db.run(
      `INSERT INTO scheduled (id, author, thread, text, at, state, due, ts) VALUES ('${ID}', '${ANA}', 'main', '${TEXT}', ${NOW}, 'sending', ${NOW}, ${NOW})`,
    );
    const next = await w.open();
    await w.ring(next);
    expect(posts(w)).toHaveLength(1);
    expect(await list(next)).toEqual([]);
  });
  test("D1 away: it tries again and sends one; after every try it fails and keeps the text", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    let away = true;
    w.onMemberRead = () => {
      if (away) throw new Error("D1 away");
    };
    setSystemTime(NOW + 10 * MIN);
    await w.ring(b);
    expect(posts(w)).toEqual([]);
    expect(await list(b)).toMatchObject([{ state: "waiting" }]);
    away = false;
    setSystemTime(NOW + 10 * MIN + 10_000);
    await w.ring(b);
    expect(posts(w)).toHaveLength(1);

    away = true;
    let at = NOW + 20 * MIN;
    await add(b, { id: "second-0001", at });
    for (let n = 0; n < 6; n++) {
      setSystemTime(at);
      await b.alarm();
      at += 301_000;
    }
    expect(posts(w)).toHaveLength(1);
    expect(await list(b)).toMatchObject([
      { id: "second-0001", text: TEXT, state: "failed", error: "error" },
    ]);
  });
  test("'Enviar agora' with D1 away says so and leaves the row at its time", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    w.onMemberRead = () => {
      throw new Error("D1 away");
    };
    expect(await run(b, ANA, { t: "schedule.now", id: ID })).toMatchObject({
      ok: false,
      error: SCHEDULE_REFUSED.failed,
    });
    expect(await list(b)).toMatchObject([
      { state: "waiting", at: NOW + 10 * MIN },
    ]);
    expect(posts(w)).toEqual([]);
  });
});

describe("a change that races the send", () => {
  // The send stops in the membership read; the change comes then.
  async function during(change: RoomCommand) {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    setSystemTime(NOW + 10 * MIN);
    let out: Out | undefined;
    w.onMemberRead = async () => {
      w.onMemberRead = undefined;
      out = await run(b, ANA, change);
    };
    await w.ring(b);
    return { w, b, out: out! };
  }
  test("too late for an edit, a new time or a cancel: refused, and the message is the old one", async () => {
    for (const change of [
      { t: "schedule.edit", id: ID, text: "outro" },
      { t: "schedule.time", id: ID, at: NOW + 60 * MIN },
      { t: "schedule.cancel", id: ID },
    ] as const) {
      const { w, b, out } = await during(change);
      expect(out).toMatchObject({ ok: false, error: SCHEDULE_REFUSED.sent });
      expect(posts(w).map((m) => m.text)).toEqual([TEXT]);
      expect(await list(b)).toEqual([]);
      expect((await run(b, ANA, change)).error).toBe(SCHEDULE_REFUSED.sent);
    }
  });
  test("before the alarm the change wins", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    await run(b, ANA, { t: "schedule.edit", id: ID, text: "  outro  " });
    await run(b, ANA, { t: "schedule.time", id: ID, at: NOW + 20 * MIN });
    setSystemTime(NOW + 10 * MIN);
    await b.alarm();
    expect(posts(w)).toEqual([]);
    setSystemTime(NOW + 20 * MIN);
    await w.ring(b);
    expect(posts(w).map((m) => m.text)).toEqual(["outro"]);
  });
  test("a cancelled one never goes out; Desfazer brings it back as it was, for a minute", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    expect((await run(b, ANA, { t: "schedule.cancel", id: ID })).items).toEqual(
      [],
    );
    expect((await run(b, ANA, { t: "schedule.now", id: ID })).error).toBe(
      SCHEDULE_REFUSED.unknown,
    );
    expect(
      (await run(b, ANA, { t: "schedule.undo", id: ID })).items,
    ).toMatchObject([{ at: NOW + 10 * MIN, state: "waiting" }]);
    await run(b, ANA, { t: "schedule.cancel", id: ID });
    setSystemTime(NOW + SCHEDULE_UNDO_MS);
    await w.ring(b);
    expect(w.db.query(`SELECT * FROM scheduled`).all()).toEqual([]);
    expect((await run(b, ANA, { t: "schedule.undo", id: ID })).error).toBe(
      SCHEDULE_REFUSED.unknown,
    );
    setSystemTime(NOW + 10 * MIN);
    await b.alarm();
    expect(posts(w)).toEqual([]);
  });
  test("Desfazer after its time passed sends it then", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b, { at: NOW + 2_000 });
    await run(b, ANA, { t: "schedule.cancel", id: ID });
    setSystemTime(NOW + 4_000);
    await run(b, ANA, { t: "schedule.undo", id: ID });
    await w.ring(b);
    expect(posts(w)).toHaveLength(1);
  });
});

describe("the check at send time", () => {
  test("removed from the room: failed, the text stays, and only its author reads it", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    w.members.delete(ANA);
    setSystemTime(NOW + 10 * MIN);
    await w.ring(b);
    expect(posts(w)).toEqual([]);
    expect(b.scheduledUnsent(ROOM, ANA)).toMatchObject([
      { text: TEXT, state: "failed", error: "not_member" },
    ]);
    expect(b.scheduledUnsent(ROOM, BIA)).toEqual([]);
    // Back in the room: it is the author's choice, nothing goes by itself.
    w.members.add(ANA);
    await b.alarm();
    expect(posts(w)).toEqual([]);
    await run(b, ANA, { t: "schedule.now", id: ID });
    expect(posts(w)).toHaveLength(1);
    expect(b.scheduledUnsent(ROOM, ANA)).toEqual([]);
  });
  test("an archived room and a thread that is gone", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    const thread = b.createEpic("Catálogo", [], [ANA], "");
    await add(b, { thread });
    await add(b, { id: "second-0001", at: NOW + 11 * MIN });
    w.db.run(`UPDATE epics SET killed = 1 WHERE id = '${thread}'`);
    setSystemTime(NOW + 10 * MIN);
    await b.alarm();
    b.set("archived", JSON.stringify({ at: NOW, by: BIA }));
    expect(
      (await run(b, ANA, { t: "schedule.now", id: "second-0001" })).ok,
    ).toBe(false);
    setSystemTime(NOW + 11 * MIN);
    await b.alarm();
    expect(posts(w).filter((m) => m.client_id)).toEqual([]);
    expect((await list(b)).map((i) => [i.state, i.error])).toEqual([
      ["failed", "thread_gone"],
      ["failed", "archived"],
    ]);
  });
  test("a done thread opens again, and a reply keeps its message, also a deleted one", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    const thread = b.createEpic("Catálogo", [], [ANA], ""),
      asked = b.addMessage(thread, BIA, "consegue olhar?");
    w.db.run(`UPDATE epics SET done = 1 WHERE id = '${thread}'`);
    w.db.run(`UPDATE messages SET deleted = 1 WHERE id = ${asked.id}`);
    await add(b, { thread, reply_to: asked.id });
    setSystemTime(NOW + 10 * MIN);
    await w.ring(b);
    expect(posts(w).at(-1)).toMatchObject({ thread, reply_to: asked.id });
    expect(
      w.db.query(`SELECT done FROM epics WHERE id = '${thread}'`).get(),
    ).not.toEqual({ done: 1 });
  });
  test("a deleted room keeps nothing and sends nothing", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    await b.roomDeleted();
    expect(w.db.query(`SELECT * FROM scheduled`).all()).toEqual([]);
    setSystemTime(NOW + 10 * MIN);
    await b.alarm();
    expect(posts(w)).toEqual([]);
    expect(b.scheduledUnsent(ROOM, ANA)).toEqual([]);
  });
});

describe("only its author", () => {
  test("another member sees nothing and changes nothing", async () => {
    setSystemTime(NOW);
    const b = await world().open();
    await add(b);
    expect(await list(b, BIA)).toEqual([]);
    for (const command of [
      { t: "schedule.edit", id: ID, text: "x" },
      { t: "schedule.time", id: ID, at: NOW + 20 * MIN },
      { t: "schedule.now", id: ID },
      { t: "schedule.cancel", id: ID },
      { t: "schedule.undo", id: ID },
    ] as const)
      expect(await run(b, BIA, command)).toMatchObject({
        ok: false,
        error: SCHEDULE_REFUSED.unknown,
      });
    // The same id by another person is another message: it says nothing about the first.
    expect((await add(b, { text: "meu" }, BIA)).items).toMatchObject([
      { text: "meu" },
    ]);
    expect(await list(b)).toMatchObject([{ text: TEXT }]);
  });
  test("the text is nowhere before the time: not in the room, its log, analytics or a live event", async () => {
    setSystemTime(NOW);
    const w = world(),
      b = await w.open();
    await add(b);
    await run(b, ANA, { t: "schedule.edit", id: ID, text: `${TEXT}!` });
    await Promise.all(w.waits);
    for (const email of [ANA, BIA])
      expect(
        JSON.stringify(await b.roomState(ROOM, email, { t: "main" })),
      ).not.toContain("catálogo");
    expect(w.tracked.some((row) => row.includes("schedule"))).toBe(true);
    expect(JSON.stringify([w.tracked, w.poked])).not.toContain("catálogo");
    const tables = (
      w.db
        .query(`SELECT name FROM sqlite_master WHERE type = 'table'`)
        .all() as { name: string }[]
    ).map((t) => t.name);
    for (const name of tables)
      if (name !== "scheduled")
        expect(
          JSON.stringify(w.db.query(`SELECT * FROM "${name}"`).all()),
        ).not.toContain("catálogo");
  });
  test("scheduled.unsent takes no membership; every schedule command does", async () => {
    const asked: string[] = [];
    const ports = {
      isMember: async () => false,
      unsent: async (room: string) => (asked.push(room), []),
    } as unknown as ContentPorts;
    const call = async (method: string, params: object) =>
      JSON.parse(
        (await handleContentRpc(
          JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
          ports,
        ))!,
      ) as { result?: unknown; error?: { code: number } };
    expect((await call("scheduled.unsent", { room: ROOM })).result).toEqual({
      items: [],
    });
    expect(asked).toEqual([ROOM]);
    expect(
      (
        await call("room.command", {
          room: ROOM,
          command: { t: "schedule.list" },
        })
      ).error?.code,
    ).toBe(-32001);
  });
});

describe("the limits", () => {
  test("a time in the past, now, or too far", async () => {
    setSystemTime(NOW);
    const b = await world().open();
    for (const at of [NOW, NOW - 1, 0, NOW + 0.5])
      expect((await add(b, { at })).error).toBe(SCHEDULE_REFUSED.past);
    expect((await add(b, { at: NOW + SCHEDULE_AHEAD_MS + 1 })).error).toBe(
      SCHEDULE_REFUSED.far,
    );
    expect((await add(b, { at: NOW + SCHEDULE_AHEAD_MS })).ok).toBe(true);
    expect(
      (await run(b, ANA, { t: "schedule.time", id: ID, at: NOW })).error,
    ).toBe(SCHEDULE_REFUSED.past);
  });
  test("the text: empty, too long, a secret; also in an edit", async () => {
    setSystemTime(NOW);
    const b = await world().open();
    const long = "a".repeat(MESSAGE_TEXT_LIMIT + 1),
      secret = `sk-ant-api03-${"a1B2".repeat(24)}-AAAAAAAA`;
    expect((await add(b, { text: "  " })).error).toBe("empty message");
    expect((await add(b, { text: long })).error).toBe(SCHEDULE_REFUSED.long);
    expect((await add(b, { text: secret })).code).toBe("secret");
    expect((await add(b, { text: long.slice(1) })).ok).toBe(true);
    for (const text of ["", long, secret])
      expect((await run(b, ANA, { t: "schedule.edit", id: ID, text })).ok).toBe(
        false,
      );
    expect((await add(b, { id: "other-0001", thread: "nope" })).error).toBe(
      "unknown thread",
    );
  });
  test("so many for each person", async () => {
    setSystemTime(NOW);
    const b = await world().open();
    for (let n = 0; n < SCHEDULE_MAX; n++)
      expect((await add(b, { id: `message-${n}` })).ok).toBe(true);
    expect((await add(b)).error).toBe(SCHEDULE_REFUSED.limit);
    expect((await add(b, {}, BIA)).ok).toBe(true);
  });
  test("a restart that cuts every run ends as failed, not as a loop", async () => {
    setSystemTime(NOW);
    const w = world();
    await add(await w.open());
    setSystemTime(NOW + 10 * MIN);
    w.onMemberRead = () => new Promise(() => {});
    for (let n = 0; n < 9; n++) {
      void (await w.open()).alarm();
      await Bun.sleep(1);
    }
    expect(await list(await w.open())).toMatchObject([{ state: "failed" }]);
    expect(posts(w)).toEqual([]);
  });
});
