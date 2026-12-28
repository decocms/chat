// The company activity map (src/orgActivity.ts): built from fixture data, and who sees what. A free-provider email is
// refused, a Sala privada never counts, and a room the caller is not in (and that is not open to the company) is only
// in the totals, without its name or id.
//   bun test scripts/org-activity.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { buildOrgSnapshot, orgActivity, OrgRefused, refreshOrgSnapshots, type StateReader } from "../src/orgActivity";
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
  db.run(`INSERT INTO room_agents VALUES ('a1', 'rmine', NULL), ('a2', 'rmine', NULL), ('a3', 'rmine', 5)`);
  let id = 0;
  const event = (name: string, book: string, user: string, daysAgo: number, n = 1, dims: Record<string, unknown> = {}) => {
    for (let i = 0; i < n; i++)
      db.run(`INSERT INTO events VALUES (?, ?, ?, ?, ?)`, [++id, name, user, JSON.stringify({ book, ...dims }), NOW - daysAgo * DAY]);
  };
  event("message", "rmine", "ana@acme.com", 1, 5);
  event("message", "rmine", "ana@acme.com", 2, 2, { agent: true });
  event("message", "rmine", "eve@gmail.com", 3, 1);
  event("message", "rmine", "ana@acme.com", 9, 4); // previous 7 days
  event("message", "ropen", "bob@acme.io", 0, 3);
  event("message", "rclosed", "bob@acme.io", 1, 10);
  event("message", "rpriv", "ana@acme.com", 1, 50);
  event("message", "rother", "zed@other.com", 1, 7);
  event("message", "dm0123456789abcdef0123", "ana@acme.com", 1, 9);
  event("epic_status", "rmine", "ana@acme.com", 1, 2, { status: "done" });
  event("epic_status", "rmine", "ana@acme.com", 1, 1, { status: "doing" });
  event("epic_status", "rclosed", "bob@acme.io", 2, 1, { status: "done" });
  return d1(db);
}

const asked: string[] = [];
const state: StateReader = async (id) => {
  asked.push(id);
  if (id === "ropen") return undefined; // its Book failed
  return { open: 3, done: 4, tasksPending: id === "rclosed" ? 6 : 2, tasksDone: 5, opened: [1, 2, 3, 3] };
};
const opts = (waits: Promise<unknown>[] = []) => ({ state, origin: "https://chat.example", now: NOW, waitUntil: (p: Promise<unknown>) => void waits.push(p) });

describe("buildOrgSnapshot", () => {
  test("counts the company's rooms only, from events and the rooms' Books", async () => {
    asked.length = 0;
    const s = await buildOrgSnapshot(seeded(), "acme.com", state, NOW);
    expect(s.rooms.map((r) => r.id).sort()).toEqual(["rclosed", "rmine", "ropen"]);
    expect(asked).not.toContain("rpriv");
    const mine = s.rooms.find((r) => r.id === "rmine")!;
    expect(mine.p[7]).toEqual({ messages: 8, prev: 4, agentMessages: 2, writers: 2, opened: 1, prevOpened: 1, done: 2, prevDone: 0 });
    expect(mine.p[30].messages).toBe(12);
    expect(mine.members).toBe(3);
    expect(mine.agents).toBe(2);
    expect(mine.state).toEqual({ open: 3, done: 4, tasksPending: 2, tasksDone: 5 });
    expect(s.rooms.find((r) => r.id === "ropen")!.state).toBeNull();
    expect(s.coverage.stateFailed).toBe(1);
    // people: the company's only (eve@gmail.com wrote, but is not listed)
    expect(s.people.map((p) => p.email)).toEqual(["bob@acme.io", "ana@acme.com"]);
    expect(s.daily).toHaveLength(60);
    expect(s.daily.at(-2)!.messages).toBe(5 + 10); // yesterday: rmine + rclosed, not rpriv nor the DM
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
    expect(out.rooms.map((r) => r.id).sort()).toEqual(["rmine", "ropen"]);
    for (const hidden of ["rpriv", "HR private", "rclosed", "Secret launch", "rother", "dm0123456789abcdef0123"]) expect(text).not.toContain(hidden);
    expect(out.closed).toEqual({ rooms: 1, messages: 10, threadsOpened: 1, threadsDone: 1, tasksPending: 6, tasksDone: 5 });
    expect(out.totals.rooms).toBe(3);
    expect(out.totals.messages).toBe(8 + 3 + 10);
    expect(out.rooms[0]).toMatchObject({ id: "rmine", url: "https://chat.example/b/rmine", member: true, trend: 100 });
    expect(out.rooms[1]).toMatchObject({ id: "ropen", member: false, open: true, tasksPending: null });
  });

  test("an alias email is the same company; bob is in the closed room, so he sees it", async () => {
    const out = await orgActivity(seeded(), "bob@acme.io", { days: 30, sort: "pending" }, opts());
    expect(out.org).toBe("acme.com");
    expect(out.rooms.map((r) => r.id)).toEqual(["rclosed", "rmine", "ropen"]);
    expect(out.closed.rooms).toBe(0);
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

