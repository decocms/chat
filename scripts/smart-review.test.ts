// The smart Inbox's daily review (everyone since 2026-12-15): opening it asks the owner's agents for the day's review,
// at most once a day (UTC) a room, and never without an agent of the owner on there. The actual Book over
// an in-memory SQLite (as scripts/answer-epic.test.ts); D1 is a fake that answers the room's seats.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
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
  env: {},
}));
const { Book } = await import("../src/book");
const { openSmartInbox, reviewDay, reviewDue } =
  await import("../src/smartInbox");
const { reviewLinked } = await import("../web/features/smart-inbox/agents");
const OWNER = "ana@example.test";
const ROOM = "si" + "a".repeat(20);
const DAY = Date.parse("2026-12-15T10:00:00Z");

type Seat = { name: string; on: boolean };
function fixture(room = ROOM) {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      const rows = (r: Record<string, unknown>[], written: number) => ({
        toArray: () => r,
        one: () => r[0],
        rowsWritten: written,
        [Symbol.iterator]: () => r[Symbol.iterator](),
      });
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return rows([], 0);
      }
      const st = db.query(text);
      if (st.columnNames.length)
        return rows(st.all(...params) as Record<string, unknown>[], 0);
      return rows([], st.run(...params).changes);
    },
  };
  const seats: Seat[] = [];
  const prepare = (query: string) => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({
        results: /FROM room_agents ra/.test(query)
          ? seats.map((s, i) => ({
              id: `s${i}`,
              email: OWNER,
              agent_id: `a_${i}`,
              name: s.name,
              role: null,
              kind: "claude",
              agent: null,
              on_: s.on ? 1 : 0,
              online: 1,
              resumes: 0,
            }))
          : [],
      }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = {
    DB: { prepare, batch: async () => [] },
    PEOPLE: {
      idFromName: () => "p",
      get: () => new Proxy({}, { get: () => async () => {} }),
    },
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env as unknown as ConstructorParameters<typeof Book>[1],
  );
  // In one `bun test` run another file's mock of cloudflare:workers can win (a DurableObject that keeps nothing).
  Object.assign(book, { ctx, env });
  book.set("book_id", room);
  book.wakeAt = async () => {};
  book.members = async () => [OWNER];
  const posted = () =>
    db
      .query(`SELECT author, kind, tag, text FROM messages ORDER BY id`)
      .all() as {
      author: string;
      kind: string | null;
      tag: string | null;
      text: string;
    }[];
  return { book, seats, posted };
}

test("the day's review: due once a day (UTC), not after an agent's post today, and a hint with no agent on", () => {
  expect(reviewDay(DAY)).toBe("2026-12-15");
  expect(reviewDay(Date.parse("2026-12-15T23:59:59-03:00"))).toBe("2026-12-16");
  const base = { day: "2026-12-15", marker: null, reviewed: false };
  expect(reviewDue({ ...base, linked: 1 })).toBe("wake");
  expect(reviewDue({ ...base, marker: "2026-12-15", linked: 1 })).toBe("done");
  expect(reviewDue({ ...base, marker: "2026-12-14", linked: 1 })).toBe("wake");
  expect(reviewDue({ ...base, reviewed: true, linked: 1 })).toBe("done");
  expect(reviewDue({ ...base, linked: 0 })).toBe("no_agent");
  // The app's hint reads the same rule: an agent of yours on here.
  expect(reviewLinked({ mine: [] })).toBe(false);
  expect(reviewLinked({ mine: [{ on: false }] as never })).toBe(false);
  expect(reviewLinked({ mine: [{ on: true }] as never })).toBe(true);
});

test("opening wakes the owner's agents once a day: one 'Revisão do dia' that names each agent on here", async () => {
  const f = fixture();
  f.seats.push({ name: "claude", on: true }, { name: "codex", on: false });
  expect(await f.book.smartReview(ROOM, OWNER, false, DAY)).toBe("wake");
  expect(await f.book.smartReview(ROOM, OWNER, false, DAY + 3600_000)).toBe(
    "done",
  );
  const lines = f.posted();
  expect(lines).toHaveLength(1);
  expect(lines[0].author).toBe(OWNER);
  expect(lines[0].tag).toBe("reminder");
  expect(lines[0].text).toContain("Revisão do dia");
  expect(lines[0].text).toContain("ana-claude");
  expect(lines[0].text).not.toContain("codex");
  // The next day (UTC) it wakes again.
  expect(await f.book.smartReview(ROOM, OWNER, false, DAY + 86_400_000)).toBe(
    "wake",
  );
  expect(f.posted()).toHaveLength(2);
});

test("no wake when an agent already reviewed today, with no agent on here, or in a room that is not a smart Inbox", async () => {
  const reviewed = fixture();
  reviewed.seats.push({ name: "claude", on: true });
  reviewed.book.addMessage("main", OWNER, "Bom dia, Ana.", { kind: "agent" });
  expect(await reviewed.book.smartReview(ROOM, OWNER, false, Date.now())).toBe(
    "done",
  );
  expect(reviewed.posted()).toHaveLength(1);

  const none = fixture();
  none.seats.push({ name: "claude", on: false });
  expect(await none.book.smartReview(ROOM, OWNER, false, DAY)).toBe("no_agent");
  expect(none.posted()).toEqual([]);
  // Linked later the same day: that open wakes it.
  none.seats[0].on = true;
  expect(await none.book.smartReview(ROOM, OWNER, false, DAY)).toBe("wake");

  const room = fixture("abcdef123456");
  room.seats.push({ name: "claude", on: true });
  expect(await room.book.smartReview("abcdef123456", OWNER, false, DAY)).toBe(
    "skip",
  );
  expect(room.posted()).toEqual([]);
});

test("everyone has the Inbox: a person with no agent at all gets no post (the app's hint), and opening asks the room", async () => {
  const fresh = fixture();
  expect(await fresh.book.smartReview(ROOM, OWNER, false, DAY)).toBe("no_agent");
  expect(fresh.posted()).toEqual([]);
  // Another person's agent never counts: only the owner's.
  fresh.seats.push({ name: "claude", on: true });
  expect(
    await fresh.book.smartReview(ROOM, "bia@example.test", false, DAY),
  ).toBe("no_agent");
  expect(fresh.posted()).toEqual([]);

  const asked: string[] = [];
  const env = {
    DB: {
      prepare: () => ({
        bind: () => ({ first: async () => ({ id: ROOM }) }),
      }),
    },
    SESSION_SECRET: "test",
    BOOK: {
      idFromName: (id: string) => id,
      get: () => ({
        smartReview: async (id: string) => void asked.push(id),
      }),
    },
  } as never;
  const waits: Promise<unknown>[] = [];
  expect(
    await openSmartInbox(env, "bia@example.test", false, {
      waitUntil: (p) => void waits.push(p),
    }),
  ).toBe(ROOM);
  await Promise.all(waits);
  expect(asked).toEqual([ROOM]);
});
