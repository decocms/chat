// "Lido" under a message is a person who looked at it: a tab that shows that thread, focused, or their own post there.
// Before, a person's read point under the messages was the room's unread point: a post anywhere in the room was "read"
// by everyone with the room open on any thread, and opening the room "read" every thread. Agents' reads stay theirs.
//   bun test scripts/read-receipts.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, mock, test } from "bun:test";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
const { Book } = await import("../src/book");
const { footerReceipts } = await import("../web/features/chat/model");

const ANA = "ana@x.com";
const BIA = "bia@x.com";
const ROOM = "b1e9be13fb69";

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

// D1 that answers nothing and counts the writes of the room's unread point (human_reads).
function d1() {
  const humanReads: unknown[][] = [];
  const prepare = (q: string) => {
    let binds: unknown[] = [];
    const stmt = {
      q,
      bind: (...b: unknown[]) => ((binds = b), stmt),
      first: async () => null,
      all: async () => ({ results: [] }),
      run: async () => {
        if (q.includes("INTO human_reads")) humanReads.push(binds);
        return { meta: { changes: 0 } };
      },
      raw: async () => [],
    };
    return stmt;
  };
  return {
    humanReads,
    db: {
      prepare,
      batch: async (stmts: { run: () => Promise<unknown> }[]) => {
        for (const s of stmts) await s.run();
        return [];
      },
    },
  };
}

/** A room socket of the phone apps: its tags (the person) and what the room keeps on it. */
type Tab = { tags: string[]; kept: unknown };
function book() {
  const tabs: Tab[] = [];
  const waits: Promise<unknown>[] = [];
  const ctx = {
    storage: {
      sql: sqlStorage(new Database(":memory:")),
      setAlarm: async () => {},
      getAlarm: async () => null,
      kv: { get: () => undefined },
    },
    waitUntil: (p: Promise<unknown>) => void waits.push(p.catch(() => {})),
    acceptWebSocket: (tab: Tab, tags: string[]) => {
      tab.tags = tags;
      tabs.push(tab);
    },
    getWebSockets: () => tabs,
    getTags: (tab: Tab) => tab.tags,
    blockConcurrencyWhile: (f: () => Promise<unknown>) => f(),
  };
  const D1 = d1();
  const b = new Book(ctx as never, { DB: D1.db } as never);
  b.bind(ROOM);
  // Each thread starts from a message of the main.
  for (const id of ["t1", "t2"]) {
    const from = b.sql
      .exec<{
        id: number;
      }>(
        `INSERT INTO messages (thread, author, text, ts) VALUES ('main', ?, ?, ?) RETURNING id`,
        BIA,
        id,
        Date.now(),
      )
      .one().id;
    b.sql.exec(
      `INSERT INTO epics (id, title, ts, from_msg) VALUES (?, ?, ?, ?)`,
      id,
      id,
      Date.now(),
      from,
    );
  }
  const settle = async () => {
    while (waits.length) await Promise.all(waits.splice(0));
  };
  return { b, settle, humanReads: D1.humanReads };
}

/** A message in `thread`, as post() runs it after the insert: the room's read point, then the thread's viewers. */
async function post(
  t: ReturnType<typeof book>,
  author: string,
  thread: string,
) {
  const id = t.b.sql
    .exec<{
      id: number;
    }>(
      `INSERT INTO messages (thread, author, text, ts) VALUES (?, ?, 'oi', ?) RETURNING id`,
      thread,
      author,
      Date.now(),
    )
    .one().id;
  await t.b.readOnPost(author, true, id);
  t.b.readInThread(thread, id, author);
  await t.settle();
  return id;
}

const seenOf = (b: InstanceType<typeof Book>, email: string) =>
  Object.fromEntries(
    b
      .seenFor()
      .filter((s) => s.email === email)
      .map((s) => [s.thread, s.read]),
  );
const legacyOf = (b: InstanceType<typeof Book>, email: string) =>
  b.receiptsFor().find((r) => r.person && r.email === email)?.read ?? 0;

describe("a person's Lido is what they looked at", () => {
  test("a post in another thread is not seen by who has the room open on t1", async () => {
    const t = book();
    const first = await post(t, BIA, "t1");
    t.b.roomHere(ROOM, ANA, "t1", true); // Ana opens the room on t1, focused
    await t.settle();
    expect(seenOf(t.b, ANA)).toEqual({ t1: first });
    const other = await post(t, BIA, "t2");
    // The room's unread point still moves for Ana (her dot), as before.
    expect(t.humanReads.some((r) => r[0] === ANA && r[2] === other)).toBe(true);
    // Her "seen" does not: she never looked at t2.
    expect(seenOf(t.b, ANA)).toEqual({ t1: first });
    expect(legacyOf(t.b, ANA)).toBe(first);
    // The footer of t2 has no face of Ana; t1's has.
    const room = { receipts: t.b.receiptsFor(), seen: t.b.seenFor() };
    expect(footerReceipts(room, "t2").some((r) => r.email === ANA)).toBe(false);
    expect(footerReceipts(room, "t1").find((r) => r.email === ANA)?.read).toBe(
      first,
    );
  });

  test("a post in the thread on screen is seen at once", async () => {
    const t = book();
    t.b.roomHere(ROOM, ANA, "t2", true);
    await t.settle();
    const id = await post(t, BIA, "t2");
    expect(seenOf(t.b, ANA).t2).toBe(id);
  });

  test("opening the room reads its unread point, and sees only the thread shown", async () => {
    const t = book();
    const a = await post(t, BIA, "t1");
    const b = await post(t, BIA, "t2");
    t.b.roomHere(ROOM, ANA, "t1", true);
    await t.settle();
    expect(t.humanReads.some((r) => r[0] === ANA && r[2] === b)).toBe(true);
    expect(seenOf(t.b, ANA)).toEqual({ t1: a });
  });

  test("a hidden or unfocused tab sees nothing", async () => {
    const t = book();
    await post(t, BIA, "t1");
    t.b.roomHere(ROOM, ANA, "t1", true, false, false, false);
    await t.settle();
    await post(t, BIA, "t1");
    expect(seenOf(t.b, ANA)).toEqual({});
    expect(legacyOf(t.b, ANA)).toBe(0);
  });

  test("a phone's threads list over the main chat reads nothing, and is one open of the room", async () => {
    const t = book();
    const list = () =>
      t.b.roomHere(ROOM, ANA, "main", true, false, false, false, true);
    // The app reads the room as it opens (room.get), which sets where Ana's unread starts.
    expect(t.b.unreadThreads(ANA, "")).toEqual([]);
    expect(list().opened).toBe(true);
    // Its heartbeat is not an open.
    expect(list().opened).toBe(false);
    await post(t, BIA, "main");
    expect(seenOf(t.b, ANA)).toEqual({});
    expect(t.humanReads.some(([email]) => email === ANA)).toBe(false);
    expect(t.b.unreadThreads(ANA, "")).toContain("main");
    // Chat: the main chat shows.
    expect(t.b.roomHere(ROOM, ANA, "main", true).opened).toBe(true);
    await t.settle();
    expect(Object.keys(seenOf(t.b, ANA))).toEqual(["main"]);
    // From a thread to the list: the room was open already.
    t.b.roomHere(ROOM, ANA, "t1", true);
    expect(list().opened).toBe(false);
  });
  test("a hidden tab is not an open of the room", () => {
    const t = book();
    expect(
      t.b.roomHere(ROOM, ANA, "main", true, false, false, false).opened,
    ).toBe(false);
  });
  /** The apps' room socket (/ws/:id), light: `query` as the app sends it. */
  async function socket(t: ReturnType<typeof book>, query: string) {
    const tab = {
      tags: [] as string[],
      kept: null as unknown,
      readyState: 1,
      send() {},
      close() {},
      serializeAttachment: (v: unknown) => void (tab.kept = v),
      deserializeAttachment: () => tab.kept,
    };
    const world = globalThis as Record<string, unknown>,
      before = { pair: world.WebSocketPair, response: world.Response };
    world.WebSocketPair = class {
      0 = {};
      1 = tab;
    };
    // Only workerd makes a 101 answer.
    world.Response = class {};
    try {
      const { bookSocketUrl } = await import("../src/bookSocket");
      const asked = new URLSearchParams(query);
      await t.b.fetch(
        new Request(
          bookSocketUrl(ROOM, (name) => asked.get(name) ?? undefined),
          {
            headers: { upgrade: "websocket", "x-email": ANA },
          },
        ),
      );
    } finally {
      world.WebSocketPair = before.pair;
      world.Response = before.response;
    }
    await t.settle();
    return async (thread: string, covered?: boolean) => {
      await t.b.webSocketMessage(
        tab as never,
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "thread.open",
          params: { thread, ...(covered === undefined ? {} : { covered }) },
        }),
      );
      await t.settle();
    };
  }
  const roomRead = (t: ReturnType<typeof book>) =>
    t.humanReads.filter(([email]) => email === ANA).length;

  test("a phone app that opens the room on its threads list reads nothing, and is online", async () => {
    const t = book();
    const open = await socket(t, "t=main&lite=1&covered=1");
    t.b.unreadThreads(ANA, "");
    await post(t, BIA, "main");
    expect(t.b.online()).toContain(ANA);
    expect(seenOf(t.b, ANA)).toEqual({});
    expect(roomRead(t)).toBe(0);
    expect(t.b.unreadThreads(ANA, "")).toContain("main");
    // Chat, on the same socket: the main chat shows, and what comes in it is read.
    await open("main");
    expect(Object.keys(seenOf(t.b, ANA))).toEqual(["main"]);
    expect(roomRead(t)).toBe(1);
    expect(t.b.unreadThreads(ANA, "")).not.toContain("main");
    const next = await post(t, BIA, "main");
    expect(seenOf(t.b, ANA).main).toBe(next);
  });
  test("a phone app, in a thread: the room's icon reads neither the main chat nor what then comes in the thread", async () => {
    const t = book();
    const open = await socket(t, "t=t1&lite=1");
    t.b.unreadThreads(ANA, "");
    await open("main", true);
    await post(t, BIA, "main");
    await post(t, BIA, "t1");
    expect(seenOf(t.b, ANA)).toEqual({});
    expect(t.b.unreadThreads(ANA, "").sort()).toEqual(["main", "t1"]);
    // To a thread of the list: that one is read, and the main chat is not.
    await open("t1");
    expect(Object.keys(seenOf(t.b, ANA))).toEqual(["t1"]);
    expect(t.b.unreadThreads(ANA, "")).toEqual(["main"]);
  });
  test("an app that sends no covered reads as before", async () => {
    const t = book();
    const open = await socket(t, "t=main&lite=1");
    const first = await post(t, BIA, "main");
    expect(seenOf(t.b, ANA)).toEqual({ main: first });
    expect(roomRead(t)).toBe(2);
    await post(t, BIA, "t1");
    await open("t1");
    expect(Object.keys(seenOf(t.b, ANA)).sort()).toEqual(["main", "t1"]);
    // room.here: shown reads, hidden does not, and neither says covered.
    const web = book();
    expect(web.b.roomHere(ROOM, ANA, "main", true).opened).toBe(true);
    expect(Object.keys(seenOf(web.b, ANA))).toEqual(["main"]);
  });
  test("a server that does not know covered ignores it", async () => {
    const { ContentMethods } = await import("../shared/contentRpc");
    const { RoomCommandSchema } = await import("../shared/commands");
    const asked = { room: ROOM, thread: "main", here: true, visible: false };
    // The schemas drop a field they do not know, as the server before this one does with covered.
    expect(
      ContentMethods["room.here"].params.parse({ ...asked, unknown: true }),
    ).toEqual(asked);
    expect(
      RoomCommandSchema.parse({
        t: "thread.open",
        thread: "main",
        unknown: true,
      }),
    ).toEqual({ t: "thread.open", thread: "main" });
  });
  test("the author saw their own post", async () => {
    const t = book();
    const id = await post(t, BIA, "t2");
    expect(seenOf(t.b, BIA)).toEqual({ t2: id });
  });
});

describe("an agent's read is the agent's own receipt", () => {
  test("it is never a person's seen", async () => {
    const t = book();
    const id = await post(t, BIA, "t1");
    t.b.receipt({
      agent: "conn-of-anas-claude",
      email: ANA,
      who: "claude",
      read: id,
      delivered: id,
      name: "claude",
    });
    expect(seenOf(t.b, ANA)).toEqual({});
    const rows = t.b.receiptsFor().filter((r) => r.email === ANA);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.person).toBeUndefined();
    expect(rows[0]!.read).toBe(id);
  });
});

describe("an older server (no seen)", () => {
  test("the footer keeps its person rows", () => {
    const receipts = [
      { email: ANA, who: "", read: 9, delivered: 9, person: true },
      { email: ANA, who: "claude", read: 9, delivered: 9 },
    ];
    expect(footerReceipts({ receipts }, "t1")).toEqual(receipts);
  });
});

describe("seen in a busy room", () => {
  test("every thread keeps its people's seen past 200 (person, thread) pairs", async () => {
    const t = book();
    const threads = Array.from({ length: 21 }, (_, i) => `b${i}`);
    const people = Array.from({ length: 11 }, (_, i) => `p${i}@x.com`);
    for (const thread of threads) {
      const id = await post(t, BIA, thread);
      for (const email of people) t.b.seenIn(email, thread, id);
    }
    const seen = t.b.seenFor();
    for (const thread of threads)
      expect(
        seen.filter((s) => s.thread === thread && s.email !== BIA),
      ).toHaveLength(people.length);
  });

  test("a look that moves nothing keeps the thread's seen past 14 days", async () => {
    const t = book();
    const id = await post(t, BIA, "t1");
    t.b.seenIn(ANA, "t1", id);
    const old = Date.now() - 15 * 864e5;
    t.b.sql.exec(
      `UPDATE receipts SET ts = ? WHERE agent = ?`,
      old,
      `s:t1:${ANA}`,
    );
    t.b.sql.exec(`UPDATE receipts SET ts = ? WHERE agent = ?`, old, `p:${ANA}`);
    expect(seenOf(t.b, ANA)).toEqual({});
    t.b.seenIn(ANA, "t1", id); // Ana opens t1 again; nothing new there
    expect(seenOf(t.b, ANA)).toEqual({ t1: id });
    expect(legacyOf(t.b, ANA)).toBe(id);
  });
});

describe("the first seen rows come from thread_reads", () => {
  test("old messages keep their faces after the deploy", async () => {
    const t = book();
    const id = await post(t, BIA, "t1");
    // A room from before seen: per-thread read points, no s: rows.
    t.b.sql.exec(`DELETE FROM receipts WHERE substr(agent, 1, 2) = 's:'`);
    for (const email of [ANA, "ai", "rec@call-recorder.invalid"])
      t.b.sql.exec(
        `INSERT OR REPLACE INTO thread_reads (email, thread, last_id) VALUES (?, 't1', ?)`,
        email,
        id,
      );
    t.b.seedSeen();
    expect(seenOf(t.b, ANA)).toEqual({ t1: id });
    expect(
      t.b
        .seenFor()
        .map((s) => s.email)
        .sort(),
    ).toEqual([ANA, BIA].sort());
    const room = { receipts: t.b.receiptsFor(), seen: t.b.seenFor() };
    expect(footerReceipts(room, "t1").find((r) => r.email === ANA)?.read).toBe(
      id,
    );
  });

  test("a seen row that exists stays, and the room seeds once", async () => {
    const t = book();
    const a = await post(t, BIA, "t1");
    const b = await post(t, BIA, "t1");
    t.b.seenIn(ANA, "t1", b);
    t.b.sql.exec(
      `INSERT OR REPLACE INTO thread_reads (email, thread, last_id) VALUES (?, 't1', ?)`,
      ANA,
      a,
    );
    t.b.seedSeen();
    expect(seenOf(t.b, ANA)).toEqual({ t1: b });
    expect(t.b.get("seen_seed_v1")).toBe("1");
  });
});

describe("the triage shows a thread without reading it (Dex)", () => {
  test("its preview of the thread and a peek look move no read and no seen", async () => {
    const t = book();
    await post(t, BIA, "t1");
    t.b.triageThread(ROOM, "t1", ANA);
    t.b.roomHere(ROOM, ANA, "t1", true, true); // a peek (the Home's look), not a reading one
    await t.settle();
    await post(t, BIA, "t1"); // a message while the triage shows it
    expect(seenOf(t.b, ANA)).toEqual({});
    expect(legacyOf(t.b, ANA)).toBe(0);
    expect(
      t.b.sql.exec(`SELECT 1 FROM thread_reads WHERE email = ?`, ANA).toArray(),
    ).toHaveLength(0);
  });
});
