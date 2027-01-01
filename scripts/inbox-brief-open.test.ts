// chat's summary of the day in a smart Inbox comes when its owner opens the room (a socket, or room.here), not only
// from POST /api/smart-inbox: since #1432 the app keeps the Inbox's id and opens the room without that request, so
// each browser got one summary. Once a day still (BRIEF_KEY), and never for another person or another room.
//   bun test scripts/inbox-brief-open.test.ts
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

const OWNER = "ana@x.com";
const OTHER = "bia@x.com";
const INBOX = "si0123456789abcdef0123";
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

// D1 with the rows this path reads: the room's owner and members. Every other read finds nothing.
function d1(room: string) {
  const answer = (q: string, binds: unknown[]) => {
    if (/FROM books b LEFT JOIN users u/.test(q))
      return binds[0] === room ? [{ owner: OWNER, lang: "pt-BR" }] : [];
    if (/SELECT email FROM members WHERE book_id/.test(q))
      return binds[0] === room ? [{ email: OWNER }] : [];
    return [];
  };
  const prepare = (q: string) => {
    let binds: unknown[] = [];
    const stmt = {
      bind: (...b: unknown[]) => ((binds = b), stmt),
      first: async () => answer(q, binds)[0] ?? null,
      all: async () => ({ results: answer(q, binds) }),
      run: async () => ({ meta: { changes: 0 } }),
      raw: async () => [],
    };
    return stmt;
  };
  return { prepare, batch: async () => [] };
}

function book(room = INBOX) {
  const waits: Promise<unknown>[] = [];
  const kv = new Map<string, unknown>();
  const ctx = {
    storage: {
      sql: sqlStorage(new Database(":memory:")),
      // No mark of a deleted room.
      kv: {
        get: (key: string) => kv.get(key),
        put: (key: string, value: unknown) => void kv.set(key, value),
      },
      setAlarm: async () => {},
      getAlarm: async () => null,
    },
    waitUntil: (p: Promise<unknown>) => void waits.push(p.catch(() => {})),
    getWebSockets: () => [],
    blockConcurrencyWhile: (f: () => Promise<unknown>) => f(),
  };
  const b = new Book(ctx as never, { DB: d1(room) } as never);
  b.bind(room);
  return { b, waits };
}

// chat's lines in the room (author ai): the summary is the only one this path writes. Its id is in BRIEF_KEY.
const allBriefs = (b: InstanceType<typeof Book>) =>
  b.sql.exec(`SELECT id FROM messages WHERE author = 'ai'`).toArray().length;
const kept = (b: InstanceType<typeof Book>) =>
  JSON.parse(b.get("inbox_brief") ?? "null") as { day: string } | null;

// 21 Dec 2026, 10h and 15h in São Paulo; the next day at 9h.
const DAY = Date.parse("2026-12-21T10:00:00-03:00");
const LATER = Date.parse("2026-12-21T15:00:00-03:00");
const NEXT = Date.parse("2026-12-22T09:00:00-03:00");

describe("the owner opens their smart Inbox", () => {
  test("a new day posts one summary; a second open the same day posts none", async () => {
    const { b } = book();
    expect(allBriefs(b)).toBe(0);
    expect(await b.ownerReview(INBOX, OWNER, DAY)).toBe("no_agent");
    expect(allBriefs(b)).toBe(1);
    expect(kept(b)?.day).toBe("2026-12-21");
    await b.ownerReview(INBOX, OWNER, LATER);
    expect(allBriefs(b)).toBe(1);
    await b.ownerReview(INBOX, OWNER.toUpperCase(), LATER);
    expect(allBriefs(b)).toBe(1);
    await b.ownerReview(INBOX, OWNER, NEXT);
    expect(allBriefs(b)).toBe(2);
    expect(kept(b)?.day).toBe("2026-12-22");
  });
  test("two opens at once post one summary", async () => {
    const { b } = book();
    await Promise.all([
      b.ownerReview(INBOX, OWNER, DAY),
      b.ownerReview(INBOX, OWNER, DAY),
    ]);
    expect(allBriefs(b)).toBe(1);
  });
  test("room.here: an open runs it in the background, a heartbeat does not", async () => {
    const { b, waits } = book();
    b.roomHere(INBOX, OWNER, "main", true);
    expect(waits.length).toBeGreaterThan(0);
    await Promise.all(waits);
    expect(allBriefs(b)).toBe(1);
    const n = waits.length;
    b.roomHere(INBOX, OWNER, "main", true); // the heartbeat
    await Promise.all(waits);
    expect(waits.length).toBe(n);
    expect(allBriefs(b)).toBe(1);
  });
  test("room.here: a look from the Home (peek) is an open too", async () => {
    const { b, waits } = book();
    b.roomHere(INBOX, OWNER, "main", true, true, true);
    await Promise.all(waits);
    expect(allBriefs(b)).toBe(1);
  });
});

describe("no summary", () => {
  test("for another person", async () => {
    const { b, waits } = book();
    expect(await b.ownerReview(INBOX, OTHER, DAY)).toBe("skip");
    b.roomHere(INBOX, OTHER, "main", true);
    await Promise.all(waits);
    expect(allBriefs(b)).toBe(0);
  });
  test("in a room that is not a smart Inbox", async () => {
    const { b, waits } = book(ROOM);
    expect(await b.ownerReview(ROOM, OWNER, DAY)).toBe("skip");
    b.roomHere(ROOM, OWNER, "main", true);
    await Promise.all(waits);
    expect(allBriefs(b)).toBe(0);
  });
});
