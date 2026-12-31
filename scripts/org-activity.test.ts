// The company activity map (src/orgActivity.ts): built from fixture data, and who sees what. A free-provider email is
// refused, a Sala privada never counts, and a room the caller is not in (and that is not open to the company) is only
// in the totals, without its name or id.
//   bun test scripts/org-activity.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { buildOrgSnapshot, orgActivity, OrgRefused, refreshOrgSnapshots, type Snapshot, type StateReader, TOP_WRITERS, viewOf } from "../src/orgActivity";
import { ORG_ACTIVITY_SCHEMA } from "../src/orgActivity";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 28, 15);

/** D1's prepare/bind/first/all/run over bun:sqlite. */
function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => {
      const r = db.query(sql).run(...(args as never[]));
      return { meta: { changes: r.changes } };
    },
  });
  return { prepare: (sql: string) => statement(sql) } as unknown as D1Database;
}

function seeded() {
  const db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, org TEXT, dm TEXT, deleted_at INTEGER, archived_at INTEGER, guide TEXT, private INTEGER, updated_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE room_agents (id TEXT PRIMARY KEY, book_id TEXT, removed_at INTEGER)`,
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
    `CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT, added_at INTEGER, verified_at INTEGER)`,
    ORG_ACTIVITY_SCHEMA,
  ])
    db.run(q);
  db.run(`INSERT INTO org_domains VALUES ('acme.io', 'acme.com', 't', 'ana@acme.com', 1, 1)`);
  for (const [email, name] of [
    ["ana@acme.com", "Ana"],
    ["bob@acme.io", "Bob"],
    ["eve@gmail.com", "Eve"],
    ["zed@other.com", "Zed"],
  ])
    db.run(`INSERT INTO users VALUES (?, ?)`, [email, name]);
  const room = (id: string, title: string, owner: string, members: string[], cols: Record<string, unknown> = {}) => {
    const all = { id, title, owner, updated_at: NOW, ...cols };
    const keys = Object.keys(all);
    db.run(`INSERT INTO books (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`, Object.values(all) as never[]);
    for (const m of members) db.run(`INSERT INTO members VALUES (?, ?)`, [id, m]);
  };
  room("rmine", "Ana's room", "ana@acme.com", ["ana@acme.com", "bob@acme.io", "eve@gmail.com"]);
  room("ropen", "Open to Acme", "bob@acme.io", ["bob@acme.io"], { org: "acme.com" });
  room("rclosed", "Secret launch", "bob@acme.io", ["bob@acme.io"]);
  room("rpriv", "HR private", "ana@acme.com", ["ana@acme.com"], { private: 1 });
  room("rother", "Other company", "zed@other.com", ["zed@other.com", "bob@acme.io"]);
  room("dm0123456789abcdef0123", "dm", "ana@acme.com", ["ana@acme.com", "bob@acme.io"], { dm: "x" });
  room("si0123456789abcdef0123", "Inbox", "ana@acme.com", ["ana@acme.com"]);
  room("rguide", "Guide", "ana@acme.com", ["ana@acme.com"], { guide: "ana@acme.com" });
  room("rquiet", "Quiet", "ana@acme.com", ["ana@acme.com"], { updated_at: NOW - 90 * DAY });
  db.run(`INSERT INTO room_agents VALUES ('a1', 'rmine', NULL), ('a2', 'rmine', NULL), ('a3', 'rmine', 5)`);
  let id = 0;
  const event = (name: string, book: string, user: string, daysAgo: number, n = 1, dims: Record<string, unknown> = {}) => {
    for (let i = 0; i < n; i++)
      db.run(`INSERT INTO events VALUES (?, ?, ?, ?, ?)`, [++id, name, user, JSON.stringify({ book, ...dims }), NOW - daysAgo * DAY]);
  };
  // Message events exist (the old build read them): the new one must not.
  event("message", "rmine", "ana@acme.com", 1, 99);
  event("epic_status", "rmine", "ana@acme.com", 1, 2, { status: "done" });
  event("epic_status", "rmine", "ana@acme.com", 1, 1, { status: "doing" });
  event("epic_status", "rclosed", "bob@acme.io", 2, 1, { status: "done" });
  event("epic_status", "rmine", "ana@acme.com", 20, 1, { status: "done" }); // only in the 30-day view
  return d1(db);
}

// Each room's Book: its messages as [days ago, author, agent, count].
const BOOKS: Record<string, [number, string, boolean, number][]> = {
  rmine: [[1, "ana@acme.com", false, 5], [2, "ana@acme.com", true, 2], [3, "eve@gmail.com", false, 1], [9, "ana@acme.com", false, 4], [20, "bob@acme.io", false, 6]],
  ropen: [[0, "bob@acme.io", false, 3]],
  rclosed: [[1, "bob@acme.io", false, 10]],
  rpriv: [[1, "ana@acme.com", false, 50]],
  rother: [[1, "zed@other.com", false, 7]],
};
const asked: string[] = [];
const state: StateReader = async (id, _since, from) => {
  asked.push(id);
  if (id === "ropen") return undefined; // its Book failed
  const msgs = (BOOKS[id] ?? [])
    .map(([ago, author, agent, n]) => ({ ts: NOW - ago * DAY, author, agent: agent ? 1 : 0, n }))
    .filter((m) => m.ts >= from)
    .map((m) => ({ day: Math.floor(m.ts / DAY), author: m.author, agent: m.agent, n: m.n, last: m.ts }));
  return { open: 3, done: 4, tasksPending: id === "rclosed" ? 6 : 2, tasksDone: 5, opened: [1, 2, 3, 3], openedDays: [{ day: Math.floor(NOW / DAY) - 1, n: 1 }], msgs };
};
const opts = (waits: Promise<unknown>[] = []) => ({ state, origin: "https://chat.example", now: NOW, waitUntil: (p: Promise<unknown>) => void waits.push(p) });

/** Records every SQL statement a build sends to D1. */
function spied(db: D1Database) {
  const sql: string[] = [];
  return { sql, db: { prepare: (q: string) => (sql.push(q), db.prepare(q)) } as unknown as D1Database };
}

describe("buildOrgSnapshot", () => {
  test("7-day build: 14 days of the company's rooms from their Books, no message event read", async () => {
    asked.length = 0;
    const { sql, db } = spied(seeded());
    const s = await buildOrgSnapshot(db, "acme.com", state, NOW);
    expect(s.periods).toEqual([7]);
    expect(s.rooms.map((r) => r.id).sort()).toEqual(["rclosed", "rmine", "ropen", "rquiet"]);
    // only rooms written in the window are asked; never the private room
    expect(asked.sort()).toEqual(["rclosed", "rmine", "ropen"]);
    expect(s.coverage.quiet).toBe(1);
    // D1: no query over message events; the one events query is the epic_status pass
    const events = sql.filter((q) => /FROM events/.test(q));
    expect(events).toHaveLength(1);
    expect(events[0]).toContain("name = 'epic_status'");
    const mine = s.rooms.find((r) => r.id === "rmine")!;
    expect(mine.p[7]).toEqual({ messages: 8, prev: 4, agentMessages: 2, writers: 2, opened: 1, prevOpened: 1, done: 2, prevDone: 0 });
    expect(mine.p[30]).toBeUndefined();
    expect(mine.members).toBe(3);
    expect(mine.agents).toBe(2);
    expect(mine.state).toEqual({ open: 3, done: 4, tasksPending: 2, tasksDone: 5 });
    expect(s.rooms.find((r) => r.id === "ropen")!.state).toBeNull();
    expect(s.rooms.find((r) => r.id === "rquiet")!.state).toBeNull();
    expect(s.coverage.stateFailed).toBe(1);
    // people: the company's only (eve@gmail.com wrote, but is not listed)
    expect(s.people.map((p) => p.email)).toEqual(["bob@acme.io", "ana@acme.com"]);
    expect(s.daily).toHaveLength(14);
    expect(s.daily.at(-2)!.messages).toBe(5 + 10); // yesterday: rmine + rclosed, not rpriv
  });

  test("30-day build: 60 days", async () => {
    const s = await buildOrgSnapshot(seeded(), "acme.com", state, NOW, { periods: [7, 30] });
    expect(s.periods).toEqual([7, 30]);
    expect(s.daily).toHaveLength(60);
    const mine = s.rooms.find((r) => r.id === "rmine")!;
    expect(mine.p[30]!.messages).toBe(18);
    expect(mine.p[30]!.done).toBe(3);
  });
});

describe("analyses", () => {
  test("sparklines, deltas, backlog walked back, concentration, pending history", async () => {
    const db = seeded();
    const first = await buildOrgSnapshot(db, "acme.com", state, NOW - DAY);
    const s = await buildOrgSnapshot(db, "acme.com", state, NOW, { prev: first });
    const v = viewOf(s, new Set(["rmine", "rquiet"]), 7, "movement", "https://x");
    const mine = v.rooms.find((r) => r.id === "rmine")!;
    expect(mine.spark).toHaveLength(7);
    expect(mine.spark!.reduce((a, n) => a + n, 0)).toBe(8);
    expect(mine.delta).toBe(8 - 4);
    expect(mine.pendingDelta).toBe(0); // 2 pending yesterday, 2 now
    expect(v.rooms.find((r) => r.id === "rquiet")!.idleDays).toBe(90);
    // backlog: 3 open threads in each room that answered (rmine, rclosed; ropen failed) = 6 at the end of today
    expect(v.daily.at(-1)!.backlog).toBe(6);
    expect(v.daily.at(-2)!.backlog).toBe(6);
    expect(v.daily.at(-3)!.backlog).toBe(6 + 2 - 2); // before yesterday: its 2 done were open, its 2 opened were not
    expect(v.daily.at(-4)!.backlog).toBe(6 + 1); // rclosed's done, two days ago
    expect(v.daily.at(-1)!.pending).toBe(2 + 6);
    expect(s.hist.map((h) => h.day)).toEqual([Math.floor(NOW / DAY) - 1, Math.floor(NOW / DAY)]);
    expect(v.top5Share).toBe(100);
  });
});

describe("people ranking", () => {
  test("a closed room's messages never reach a person in the ranking; the totals still count them", async () => {
    const db = seeded();
    // bob writes 10 in rclosed (Ana is not in it, not open) this week, and 6 in rmine 20 days ago
    const week = await orgActivity(db, "ana@acme.com", { days: 7 }, opts());
    expect(week.people.map((p) => p.email)).toEqual(["ana@acme.com"]);
    expect(JSON.stringify(week.people)).not.toContain("bob@acme.io");
    expect(week.closed.messages).toBe(10);
    expect(week.totals.messages).toBe(8 + 10);
    const month = await orgActivity(db, "ana@acme.com", { days: 30 }, { ...opts(), now: NOW + 60_000 });
    expect(month.people.find((p) => p.email === "bob@acme.io")!.messages).toBe(6); // rmine only, not 6 + 10
    // bob is in rclosed: his own view counts it
    const bob = await orgActivity(db, "bob@acme.io", { days: 7 }, opts());
    expect(bob.people.find((p) => p.email === "bob@acme.io")!.messages).toBe(10);
  });
  test("the ranking is the top 10 writers of the rooms the viewer sees, most first", async () => {
    const s = await buildOrgSnapshot(seeded(), "acme.com", state, NOW);
    const many: Snapshot = {
      ...s,
      people: Array.from({ length: 12 }, (_, i) => ({ email: `p${i}@acme.com`, name: null })),
      rooms: s.rooms.map((r) => ({ ...r, w: r.id === "rmine" ? Array.from({ length: 12 }, (_, i) => [i, i + 1, i + 1] as [number, number, number]) : [] })),
    };
    const v = viewOf(many, new Set(["rmine"]), 7, "movement", "https://x");
    expect(TOP_WRITERS).toBe(10);
    expect(v.people).toHaveLength(10);
    expect(v.people.map((p) => p.messages)).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3]);
  });
});

describe("orgActivity access", () => {
  test("a free-provider email is refused", async () => {
    await expect(orgActivity(seeded(), "eve@gmail.com", {}, opts())).rejects.toBeInstanceOf(OrgRefused);
  });

  test("private rooms are absent; closed rooms only in totals, without name or id", async () => {
    const out = await orgActivity(seeded(), "ana@acme.com", { days: 7 }, opts());
    const text = JSON.stringify(out);
    expect(out.org).toBe("acme.com");
    expect(out.rooms.map((r) => r.id).sort()).toEqual(["rmine", "ropen", "rquiet"]);
    for (const hidden of ["rpriv", "HR private", "rclosed", "Secret launch", "rother", "dm0123456789abcdef0123"]) expect(text).not.toContain(hidden);
    expect(out.closed).toEqual({ rooms: 1, messages: 10, threadsOpened: 1, threadsDone: 1, tasksPending: 6, tasksDone: 5 });
    expect(out.totals.rooms).toBe(4);
    expect(out.totals.messages).toBe(8 + 10); // ropen's Book failed: no count, not a zero (state null)
    expect(out.rooms[0]).toMatchObject({ id: "rmine", url: "https://chat.example/b/rmine", member: true, trend: 100 });
    expect(out.rooms[1]).toMatchObject({ id: "ropen", member: false, open: true, tasksPending: null });
  });

  test("an alias email is the same company; bob sees the room he is in; the 30-day view builds on its first ask", async () => {
    const out = await orgActivity(seeded(), "bob@acme.io", { days: 30, sort: "pending" }, opts());
    expect(out.org).toBe("acme.com");
    expect(out.rooms.map((r) => r.id)).toEqual(["rclosed", "rmine", "ropen"]);
    expect(out.closed.rooms).toBe(1); // rquiet: Ana's, not open
    expect(out.days).toBe(30);
  });

  test("another company's caller gets their own company, never acme's rooms", async () => {
    const out = await orgActivity(seeded(), "zed@other.com", {}, opts());
    expect(out.org).toBe("other.com");
    expect(out.rooms.map((r) => r.id)).toEqual(["rother"]);
    expect(JSON.stringify(out)).not.toContain("rmine");
  });
});

describe("snapshot cadence", () => {
  test("first request builds once; then the snapshot is read; stale rebuilds in the background; the cron refreshes", async () => {
    const db = seeded();
    asked.length = 0;
    await orgActivity(db, "ana@acme.com", {}, opts());
    const firstBuild = asked.length;
    expect(firstBuild).toBeGreaterThan(0);
    await orgActivity(db, "bob@acme.io", {}, opts());
    expect(asked.length).toBe(firstBuild); // read, not built

    const waits: Promise<unknown>[] = [];
    await orgActivity(db, "ana@acme.com", {}, { ...opts(waits), now: NOW + 30 * 60_000 });
    expect(waits).toHaveLength(1);
    await Promise.all(waits);
    expect(asked.length).toBe(2 * firstBuild);

    // the cron: due after 9 minutes, only for companies someone looked at
    expect(await refreshOrgSnapshots(db, state, NOW + 31 * 60_000)).toEqual({ due: 0, built: 0 });
    expect(await refreshOrgSnapshots(db, state, NOW + 45 * 60_000)).toEqual({ due: 1, built: 1 });
    expect(await refreshOrgSnapshots(db, state, NOW + 8 * DAY)).toEqual({ due: 0, built: 0 });
  });

  test("the 30-day view is built lazily: on its first ask, then by the cron while it is asked for", async () => {
    const db = seeded();
    await orgActivity(db, "ana@acme.com", {}, opts());
    const read = async () => JSON.parse((await db.prepare(`SELECT data FROM org_activity WHERE org = 'acme.com'`).first<{ data: string }>())!.data);
    expect((await read()).periods).toEqual([7]);
    const out = await orgActivity(db, "ana@acme.com", { days: 30 }, { ...opts(), now: NOW + 60_000 });
    expect(out.days).toBe(30);
    expect((await read()).periods).toEqual([7, 30]);
    await refreshOrgSnapshots(db, state, NOW + 20 * 60_000);
    expect((await read()).periods).toEqual([7, 30]);
    // nobody asked for 30 days in a week: the cron goes back to 14 days
    await db.prepare(`UPDATE org_activity SET wanted_at = ?`).bind(NOW + 8 * DAY).run();
    await refreshOrgSnapshots(db, state, NOW + 8 * DAY);
    expect((await read()).periods).toEqual([7]);
  });

  test("a failed build is not retried for 5 minutes and keeps the old snapshot", async () => {
    const db = seeded();
    await orgActivity(db, "ana@acme.com", {}, opts());
    const broken = { ...db, prepare: (sql: string) => (sql.includes("FROM users") ? { bind: () => ({ all: async () => { throw new Error("D1 down"); } }) } : db.prepare(sql)) } as unknown as D1Database;
    const later = NOW + 45 * 60_000;
    expect(await refreshOrgSnapshots(broken, state, later)).toEqual({ due: 1, built: 0 });
    expect(await refreshOrgSnapshots(db, state, later + 60_000)).toEqual({ due: 1, built: 0 }); // negative cache
    const out = await orgActivity(db, "ana@acme.com", {}, opts());
    expect(out.builtAt).toBe(NOW);
    expect(await refreshOrgSnapshots(db, state, later + 6 * 60_000)).toEqual({ due: 1, built: 1 });
  });
});

