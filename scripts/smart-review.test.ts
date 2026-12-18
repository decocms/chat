// The smart Inbox's daily review (everyone since 2026-12-15): opening it posts chat's summary of the day (no agent
// needed, Pamela 2026-12-17: Book.inboxBrief, shared/inboxBrief.ts) and asks the owner's agents for the day's review,
// at most once a day (São Paulo) a room, and never without an agent of the owner on there. The actual Book over
// an in-memory SQLite (as scripts/answer-epic.test.ts); D1 is a fake that answers the room's seats and the waits.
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
const { briefOf } = await import("../shared/inboxBrief");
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
  // The owner's waits in other rooms (D1 waits, as src/rooms.ts waitsFor reads them).
  const waits: Record<string, unknown>[] = [];
  const prepare = (query: string) => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({
        results: /FROM waits w/.test(query)
          ? waits
          : /FROM room_agents ra/.test(query)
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
  const rows = () =>
    db
      .query(
        `SELECT id, author, kind, tag, text, card FROM messages ORDER BY id`,
      )
      .all() as {
      id: number;
      author: string;
      kind: string | null;
      tag: string | null;
      text: string;
      card: string | null;
    }[];
  // The owner's own lines (the agents' wake); chat's summary is `briefs`.
  const posted = () =>
    rows()
      .filter((r) => r.author !== "ai")
      .map(({ author, kind, tag, text }) => ({ author, kind, tag, text }));
  const briefs = () => rows().filter((r) => r.author === "ai");
  return { book, seats, waits, posted, briefs };
}

test("the day's review: due once a day (São Paulo), not after an agent's post today, and a hint with no agent on", () => {
  expect(reviewDay(DAY)).toBe("2026-12-15");
  // São Paulo's day, as the catch-up e-mail's: 23:59 there is still that day (it was the next one in UTC).
  expect(reviewDay(Date.parse("2026-12-15T23:59:59-03:00"))).toBe("2026-12-15");
  expect(reviewDay(Date.parse("2026-12-16T00:00:00-03:00"))).toBe("2026-12-16");
  const base = { day: "2026-12-15", marker: null, reviewed: false };
  expect(reviewDue({ ...base, linked: 1 })).toBe("wake");
  expect(reviewDue({ ...base, marker: "2026-12-15", linked: 1 })).toBe("done");
  expect(reviewDue({ ...base, marker: "2026-12-14", linked: 1 })).toBe("wake");
  expect(reviewDue({ ...base, reviewed: true, linked: 1 })).toBe("done");
  expect(reviewDue({ ...base, linked: 0 })).toBe("no_agent");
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

test("everyone has the Inbox: a person with no agent at all gets no wake (the app's hint), and opening asks the room", async () => {
  const fresh = fixture();
  expect(await fresh.book.smartReview(ROOM, OWNER, false, DAY)).toBe("no_agent");
  expect(fresh.posted()).toEqual([]);
  // chat's summary needs no agent.
  expect(fresh.briefs()).toHaveLength(1);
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

test("chat's summary needs no agent: posted once a day, kept current in place, and a new one the next day", async () => {
  const f = fixture();
  f.waits.push({
    book_id: "abcdef123456",
    room: "Produto",
    ref: "t9",
    thread: "e1",
    topic: "Paridade: sweep",
    author: "bia@example.test",
    author_name: "Bia Lima",
    text: "Revisar o inventário",
    ts: DAY - 6 * 3600e3,
    about: null,
    via: null,
  });
  expect(await f.book.inboxBrief(ROOM, OWNER, false, DAY)).toBe("posted");
  const [first] = f.briefs();
  expect(first?.kind).toBeNull();
  expect(first?.text).toContain("1 precisa de você");
  const brief = briefOf(first?.card);
  expect(brief?.needs).toMatchObject([
    { key: "abcdef123456/e1", verb: "review", title: "Paridade: sweep" },
  ]);
  // The native card around it: a link for the clients that do not draw the brief.
  expect(first?.card).toContain("LinkButton");
  // Nothing changed: no new line, no edit.
  expect(await f.book.inboxBrief(ROOM, OWNER, false, DAY + 60e3)).toBe("same");
  // A new ask the same day: the same message, its card replaced.
  f.waits.push({
    book_id: "abcdef123456",
    room: "Produto",
    ref: "a77",
    thread: "e2",
    topic: "Plano Q1",
    author: OWNER,
    author_name: "Ana",
    text: "❓ Seu Claude pergunta: qual canal?",
    ts: DAY - 3600e3,
    about: null,
    via: null,
  });
  expect(await f.book.inboxBrief(ROOM, OWNER, false, DAY + 120e3)).toBe(
    "updated",
  );
  expect(f.briefs()).toHaveLength(1);
  expect(f.briefs()[0]?.id).toBe(first!.id);
  expect(briefOf(f.briefs()[0]?.card)?.needs.map((n) => n.verb)).toEqual([
    "decide",
    "review",
  ]);
  // "Adiar": hidden from the next reading, until then.
  expect(
    await f.book.briefSnooze(ROOM, OWNER, "abcdef123456/e2", DAY + 864e5, DAY),
  ).toBe(true);
  expect(await f.book.inboxBrief(ROOM, OWNER, false, DAY + 180e3)).toBe(
    "updated",
  );
  expect(briefOf(f.briefs()[0]?.card)?.needs.map((n) => n.key)).toEqual([
    "abcdef123456/e1",
  ]);
  // Another person cannot snooze here.
  expect(
    await f.book.briefSnooze(ROOM, "bia@example.test", "x/y", DAY + 1, DAY),
  ).toBe(false);
  // The next day (São Paulo): a new summary.
  expect(await f.book.inboxBrief(ROOM, OWNER, true, DAY + 864e5)).toBe(
    "posted",
  );
  expect(f.briefs()).toHaveLength(2);
  expect(f.briefs()[1]?.text).toMatch(/^Good (morning|afternoon|evening)/);
});

test("a later open the same day keeps the greeting of the hour it was posted at", async () => {
  // Gui, 2026-12-17: posted at 14:22, its counts replaced on an open at 21:00, and it read "Boa noite" at 14:22.
  const f = fixture();
  const posted = Date.parse("2026-12-17T14:22:00-03:00");
  const wait = (ref: string, thread: string) => ({
    book_id: "abcdef123456",
    room: "Produto",
    ref,
    thread,
    topic: `Tópico ${thread}`,
    author: "bia@example.test",
    author_name: "Bia Lima",
    text: "Revisar",
    ts: posted - 3600e3,
    about: null,
    via: null,
  });
  f.waits.push(wait("t1", "e1"));
  expect(await f.book.inboxBrief(ROOM, OWNER, false, posted)).toBe("posted");
  expect(f.briefs()[0]?.text).toMatch(/^Boa tarde\b/);
  f.waits.push(wait("t2", "e2"));
  const evening = Date.parse("2026-12-17T21:00:00-03:00");
  expect(await f.book.inboxBrief(ROOM, OWNER, false, evening)).toBe("updated");
  expect(f.briefs()).toHaveLength(1);
  expect(f.briefs()[0]?.text).toMatch(/^Boa tarde\b/);
  expect(f.briefs()[0]?.text).toContain("2 precisam de você");
  // A summary posted before its meta kept `at` ({day, id, sig}): the greeting of the message's own ts.
  const book = f.book as unknown as {
    get(k: string): string | null;
    set(k: string, v: string): void;
  };
  const { at: _at, ...old } = JSON.parse(book.get("inbox_brief")!);
  book.set("inbox_brief", JSON.stringify(old));
  const id = f.briefs()[0]!.id;
  const ts = Date.parse("2026-12-17T09:05:00-03:00");
  (f.book as unknown as { sql: { exec(q: string, ...p: number[]): unknown } }).sql.exec(
    `UPDATE messages SET ts = ? WHERE id = ?`,
    ts,
    id,
  );
  f.waits.push(wait("t3", "e3"));
  expect(await f.book.inboxBrief(ROOM, OWNER, false, evening + 60e3)).toBe("updated");
  expect(f.briefs()[0]?.text).toMatch(/^Bom dia\b/);
  expect(f.briefs()[0]?.text).toContain("3 precisam de você");
});

test("two opens at once post one summary, and a room that is not a smart Inbox gets none", async () => {
  const f = fixture();
  const both = await Promise.all([
    f.book.inboxBrief(ROOM, OWNER, false, DAY),
    f.book.inboxBrief(ROOM, OWNER, false, DAY),
  ]);
  expect(both.sort()).toEqual(["posted", "same"]);
  expect(f.briefs()).toHaveLength(1);
  const room = fixture("abcdef123456");
  expect(await room.book.inboxBrief("abcdef123456", OWNER, false, DAY)).toBe(
    "skip",
  );
  expect(room.briefs()).toEqual([]);
});
