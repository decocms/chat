// The growth metrics' external segment (shared/internalPeople.ts, src/reports.ts growthMetrics) and the external people
// one by one (src/externalPeople.ts), over an in-memory SQLite with the D1 tables they read.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { growthMetrics } = await import("../src/reports");
const { externalPeople } = await import("../src/externalPeople");
const { EVENT_TOTALS_SCHEMA } = await import("../src/eventTotals");
const { ORG_DOMAINS_SCHEMA } = await import("../src/orgDomains");
const { INTERNAL_DOMAINS, parseSince } = await import("../shared/internalPeople");
const { TEST_EMAIL_DOMAIN } = await import("../shared/testPeople");

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 16, 15);

function d1() {
  const db = new Database(":memory:");
  for (const sql of [
    `CREATE TABLE users (email TEXT PRIMARY KEY, created_at INTEGER, name TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, created_at INTEGER, updated_at INTEGER, dm TEXT)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`,
    EVENT_TOTALS_SCHEMA,
    ORG_DOMAINS_SCHEMA,
  ])
    db.exec(sql);
  const stmt = (query: string, args: unknown[]) => ({
    bind: (...values: unknown[]) => stmt(query, values),
    first: async () => db.query(query).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(query).all(...(args as never[])) }),
    run: async () => ({ meta: { changes: db.query(query).run(...(args as never[])).changes } }),
  });
  const DB = { prepare: (query: string) => stmt(query, []) } as unknown as D1Database;
  const user = (email: string, createdAt: number, name: string | null = null) =>
    db.query(`INSERT INTO users (email, created_at, name) VALUES (?, ?, ?)`).run(email, createdAt, name);
  const event = (name: string, who: string | null, ts: number, dims?: unknown, visitor?: string) =>
    db
      .query(`INSERT INTO events (name, user, visitor, dims, ts) VALUES (?, ?, ?, ?, ?)`)
      .run(name, who, visitor ?? null, dims === undefined ? null : typeof dims === "string" ? dims : JSON.stringify(dims), ts);
  return { db, env: { DB }, user, event };
}

/** Ana and Bia are external, Gui (deco.cx), Leo (decocms.com), Rui (a verified alias of deco.cx) and the test person are
 *  not; Zé's alias is not verified, so Zé is external. */
function people() {
  const t = d1();
  t.db.query(`INSERT INTO org_domains (alias, canonical, token, verified_at) VALUES ('deco.com.br', 'deco.cx', 't', 1)`).run();
  t.db.query(`INSERT INTO org_domains (alias, canonical, token, verified_at) VALUES ('ze.dev', 'deco.cx', 't', NULL)`).run();
  t.user("ana@acme.com", NOW - 20 * DAY, "Ana");
  t.user("bia@gmail.com", NOW - 2 * DAY);
  t.user("ze@ze.dev", NOW - 1 * DAY);
  t.user("gui@deco.cx", NOW - 30 * DAY);
  t.user("leo@DecoCMS.com", NOW - 30 * DAY);
  t.user("rui@deco.com.br", NOW - 3 * DAY);
  t.user("dev@eng.deco.cx", NOW - 3 * DAY);
  t.user(`bot@${TEST_EMAIL_DOMAIN}`, NOW - 1 * DAY);
  return t;
}

test("the internal domains are one list: deco.cx and decocms.com", () => {
  expect([...INTERNAL_DOMAINS]).toEqual(["deco.cx", "decocms.com"]);
});

test("since: a São Paulo day or an ISO time; anything else is invalid", () => {
  expect(parseSince(undefined)).toBeNull();
  expect(parseSince("")).toBeNull();
  expect(parseSince("2026-12-14")).toBe(Date.parse("2026-12-14T03:00:00Z"));
  expect(parseSince("2026-12-14T10:00:00Z")).toBe(Date.parse("2026-12-14T10:00:00Z"));
  expect(parseSince("ontem")).toBeUndefined();
  expect(parseSince("2026-13-45")).toBeUndefined();
});

test("growth segment=external counts only people outside deco; since keeps a signup cohort", async () => {
  const { env, event } = people();
  for (const who of ["ana@acme.com", "bia@gmail.com", "gui@deco.cx", "leo@DecoCMS.com", "rui@deco.com.br", "dev@eng.deco.cx", `bot@${TEST_EMAIL_DOMAIN}`, "ze@ze.dev"]) {
    event("login", who, NOW - DAY);
    event("message", who, NOW - DAY, { book: "r1" });
  }
  event("message", "ana@acme.com", NOW - DAY, { book: "r1", agent: true });
  event("pageview", null, NOW - DAY, { ref: "https://news.ycombinator.com/" }, "v-anon");
  event("pageview", "bia@gmail.com", NOW - DAY, { ref: "https://google.com/" }, "v-bia");

  const all = await growthMetrics(env as never, 7, NOW);
  expect(all.segment).toBe("all");
  expect(all.totals.people).toBe(7); // the test person is always out
  expect(all.funnel.find((f) => f.step === "login")?.n).toBe(7);

  const ext = await growthMetrics(env as never, 7, NOW, { segment: "external" });
  expect(ext.segment).toBe("external");
  expect(ext.since).toBeNull();
  expect(ext.totals.people).toBe(3); // ana, bia, zé
  expect(ext.funnel.find((f) => f.step === "login")?.n).toBe(3);
  const day = ext.days.find((d) => d.messages > 0)!;
  expect(day.messages).toBe(4);
  expect(day.agent_messages).toBe(1);
  // Anonymous visitors have no person: only bia's signed-in pageview counts.
  expect(ext.days.reduce((n, d) => n + d.visitors, 0)).toBe(1);
  expect(ext.sources).toEqual([{ host: "google.com", visitors: 1 }]);

  const cohort = await growthMetrics(env as never, 7, NOW, { segment: "external", since: NOW - 5 * DAY });
  expect(cohort.since).toBe(new Date(NOW - 5 * DAY).toISOString().slice(0, 10));
  expect(cohort.totals.people).toBe(2); // bia, zé: ana's account is older
  expect(cohort.funnel.find((f) => f.step === "login")?.n).toBe(2);
});

test("external people: one row each, the furthest step, activity in the retention window", async () => {
  const { db, env, event } = people();
  // Ana: a room (and her smart Inbox, which does not count), messages, an agent that acted.
  db.query(`INSERT INTO books (id, title, owner, dm) VALUES ('r1', 'Acme', 'ana@acme.com', NULL), ('dmaaaa', '', 'ana@acme.com', 'x'), ('si0123', '', 'bia@gmail.com', NULL)`).run();
  db.query(`INSERT INTO members (book_id, email) VALUES ('r1', 'ana@acme.com'), ('r1', 'gui@deco.cx'), ('dmaaaa', 'ana@acme.com'), ('si0123', 'bia@gmail.com')`).run();
  db.query(`INSERT INTO agents (id, email, client, created_at, seen_at) VALUES ('a1', 'ana@acme.com', 'claude-code', 1, ?), ('a2', 'ana@acme.com', 'codex', 1, ?)`).run(NOW - 9 * DAY, NOW - DAY);
  event("message", "ana@acme.com", NOW - 1 * DAY, { book: "r1" });
  event("message", "ana@acme.com", NOW - 1 * DAY - 3600_000, { book: "r1" });
  event("message", "ana@acme.com", NOW - 10 * DAY, { book: "r1", agent: true });
  event("agent_call", "ana@acme.com", NOW - 10 * DAY, { tool: "inbox" });
  event("login_code_sent", "ana@acme.com", NOW - 1000);
  // A row SQLite's JSON cannot read does not fail the read: a message with no agent mark is a person's.
  event("message", "ana@acme.com", NOW - 2 * DAY, '{"book": "r');
  // Older than the retention: it does not count.
  event("message", "ana@acme.com", NOW - 120 * DAY, { book: "r1" });
  // Bia: only the inbox call of an agent (no action), and her last seen folded by the retention.
  event("agent_connected", "bia@gmail.com", NOW - 2 * DAY, { client: "claude-code" });
  db.query(`INSERT INTO event_totals (name, user, k, n, last) VALUES ('*', 'zé@nowhere', '', 1, 5), ('*', 'ze@ze.dev', '', 3, ?)`).run(NOW - 100 * DAY);
  // Internal people never show.
  event("message", "gui@deco.cx", NOW - DAY, { book: "r1" });

  const r = await externalPeople(env, null, NOW);
  expect(r.window_days).toBe(91);
  expect(r.people.map((p) => p.email)).toEqual(["ze@ze.dev", "bia@gmail.com", "ana@acme.com"]);
  const ana = r.people.find((p) => p.email === "ana@acme.com")!;
  expect(ana).toEqual({
    email: "ana@acme.com",
    name: "Ana",
    signup_at: new Date(NOW - 20 * DAY).toISOString(),
    step: "agent_acted",
    last_seen: new Date(NOW - DAY).toISOString(),
    active_days_7d: 2,
    active_days_14d: 3,
    human_messages: 3,
    agent_messages: 1,
    rooms: 1,
    agent_client: "codex",
  });
  const bia = r.people.find((p) => p.email === "bia@gmail.com")!;
  expect(bia.step).toBe("agent");
  expect(bia.rooms).toBe(0);
  expect(bia.agent_client).toBeNull();
  const ze = r.people.find((p) => p.email === "ze@ze.dev")!;
  expect(ze.step).toBe("joined");
  expect(ze.last_seen).toBe(new Date(NOW - 100 * DAY).toISOString());
  expect(ze.active_days_14d).toBe(0);

  const cohort = await externalPeople(env, NOW - 5 * DAY, NOW);
  expect(cohort.since).toBe(new Date(NOW - 5 * DAY).toISOString().slice(0, 10));
  expect(cohort.people.map((p) => p.email)).toEqual(["ze@ze.dev", "bia@gmail.com"]);
});
