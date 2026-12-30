// Product data beside the metrics (src/productData.ts): track() writes it with the event, in one transaction; the
// readers take it when it agrees with the old rows, and the old rows when it does not.
import { Database } from "bun:sqlite";
import { beforeEach, expect, spyOn, test } from "bun:test";
import { externalPeople } from "../src/externalPeople";
import { DIGEST_LAST_SQL, EVENT_TOTALS_SCHEMA, LOGINS_SQL } from "../src/eventTotals";
import {
  LAST_SQL,
  MENTION_MAILS_SQL,
  PRODUCT_SCHEMA,
  SIGN_INS_SQL,
  checked,
  productWrites,
  pruneProductData,
  sameLast,
} from "../src/productData";
import { issuesLine } from "../src/reports";
import { track } from "../src/track";

const EVENTS = `CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`;
const A = "a@example.com";
const HOUR = 3600_000;

type Args = (string | number | null)[];
/** D1 over bun:sqlite; a batch is one transaction. */
function d1(db: Database) {
  const bound = (sql: string, args: Args) => ({
    sql,
    args,
    bind: (...values: unknown[]) => bound(sql, values as Args),
    all: async () => ({ results: db.query(sql).all(...args) }),
    first: async () => db.query(sql).get(...args),
    run: async () => ({ meta: { changes: db.query(sql).run(...args).changes } }),
  });
  return {
    prepare: (sql: string) => bound(sql, []),
    batch: async (all: { sql: string; args: Args }[]) => {
      db.transaction(() => {
        for (const s of all) db.query(s.sql).run(...s.args);
      })();
      return [];
    },
  } as unknown as D1Database;
}

let db: Database;
let env: { DB: D1Database };
beforeEach(() => {
  db = new Database(":memory:");
  for (const q of [EVENTS, EVENT_TOTALS_SCHEMA, ...PRODUCT_SCHEMA]) db.run(q);
  env = { DB: d1(db) };
});
const rows = (sql: string, ...args: Args) => db.query(sql).all(...args) as Record<string, unknown>[];
const last = (what: string) => (db.query(LAST_SQL).get(A, what) as { ts: number } | null)?.ts;

test("the new rows say the same as the old ones", async () => {
  for (const method of ["studio", "invite", "studio"]) await track(env, "login", { user: A, dims: { method } });
  await track(env, "digest_mail", { user: A, dims: { waits: 1 } });
  await track(env, "mention_mail", { user: A });
  await track(env, "mention_mail_preview", { user: A });
  await track(env, "pageview", { visitor: "v" });
  expect(rows(SIGN_INS_SQL, A)).toEqual(rows(LOGINS_SQL, A));
  expect(rows(SIGN_INS_SQL, A).map((r) => [r.method, r.n])).toEqual([["invite", 1], ["studio", 2]]);
  expect(last("digest_mail")).toBe((db.query(DIGEST_LAST_SQL).get(A) as { ts: number }).ts);
  expect(rows(MENTION_MAILS_SQL, A, Date.now() - 24 * HOUR)).toEqual([{ n: 1 }]);
  expect(rows(`SELECT DISTINCT email FROM person_last`)).toEqual([{ email: A }]);
});

test("a time that may be behind is written at most once per step, and never goes back", () => {
  const write = (name: string, ts: number) => {
    for (const w of productWrites(name, A, {}, ts)) db.query(w.sql).run(...w.binds);
  };
  const t = 1e12;
  write("agent_call", t);
  write("agent_call", t + 59_999);
  expect([last("agent_call"), last("seen")]).toEqual([t, t]);
  write("agent_call", t + 60_000);
  expect([last("agent_call"), last("seen")]).toEqual([t + 60_000, t]);
  write("message", t + HOUR);
  write("message", t);
  expect(last("seen")).toBe(t + HOUR);
  write("digest_mail", t);
  write("digest_mail", t + 1);
  expect(last("digest_mail")).toBe(t + 1);
});

test("sameLast: behind by less than the step is the same, anything else is not", () => {
  expect(sameLast("agent_call", 1e12, 1e12 + 59_999)).toBe(true);
  expect(sameLast("agent_call", 1e12, 1e12 + 60_000)).toBe(false);
  expect(sameLast("agent_call", 1e12 + 1, 1e12)).toBe(false);
  expect(sameLast("seen", 0, 1)).toBe(false);
  expect(sameLast("digest_mail", 0, 0)).toBe(true);
});

test("a difference gives the old value, and the log does not say who", () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    expect(checked("login", 1, 2, false)).toBe(2);
    expect(checked("login", 1, 2, true)).toBe(1);
    expect(warn.mock.calls).toEqual([["product data differs", { what: "login" }]]);
  } finally {
    warn.mockRestore();
  }
});

test("without the new tables the event is still written, once; another failure writes nothing", async () => {
  const error = spyOn(console, "error").mockImplementation(() => {});
  try {
    db.run(`DROP TABLE sign_ins`);
    await track(env, "login", { user: A });
    expect(rows(`SELECT name FROM events`)).toEqual([{ name: "login" }]);
    expect(error).not.toHaveBeenCalled();
    db.run(`DROP TABLE person_last`);
    db.run(`CREATE TABLE person_last (other TEXT)`);
    await track(env, "message", { user: A });
    expect(rows(`SELECT name FROM events`)).toEqual([{ name: "login" }]);
    expect(error).toHaveBeenCalledTimes(1);
  } finally {
    error.mockRestore();
  }
});

test("the cron keeps what the readers count", async () => {
  const now = Date.now();
  for (const h of [1, 23, 49]) db.run(`INSERT INTO mention_mails VALUES (?, ?)`, [A, now - h * HOUR]);
  for (const d of [90, 92]) db.run(`INSERT INTO agent_issues (kind, what, ts) VALUES ('other', 'x', ?)`, [now - d * 24 * HOUR]);
  await pruneProductData(env.DB, now);
  expect(rows(`SELECT count(*) AS n FROM agent_issues`)).toEqual([{ n: 1 }]);
  expect(rows(`SELECT count(*) AS n FROM mention_mails`)).toEqual([{ n: 2 }]);
});

test("external people: the last times come from the new rows, and from the old ones when they differ", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  try {
    db.run(`CREATE TABLE users (email TEXT, name TEXT, created_at INTEGER)`);
    db.run(`CREATE TABLE org_domains (alias TEXT PRIMARY KEY, canonical TEXT NOT NULL, token TEXT NOT NULL, added_by TEXT, added_at INTEGER, verified_at INTEGER)`);
    db.run(`CREATE TABLE members (book_id TEXT, email TEXT)`);
    db.run(`CREATE TABLE books (id TEXT, dm TEXT)`);
    db.run(`CREATE TABLE agents (email TEXT, client TEXT, seen_at INTEGER, created_at INTEGER)`);
    const who = "ana@customer.com.br";
    db.run(`INSERT INTO users VALUES (?, 'Ana', 1)`, [who]);
    await track(env, "agent_connected", { user: who });
    const same = await externalPeople(env);
    expect(same.people.map((p) => p.step)).toEqual(["agent"]);
    expect(warn).not.toHaveBeenCalled();
    db.run(`DELETE FROM person_last`);
    expect((await externalPeople(env)).people).toEqual(same.people);
    expect(warn).toHaveBeenCalledTimes(2);
  } finally {
    warn.mockRestore();
  }
});

test("the agents' reports: the same line from the new table, the whole text kept, the old rows when they differ", async () => {
  const warn = spyOn(console, "warn").mockImplementation(() => {});
  const line = () => issuesLine(env as never, Date.now() - 24 * HOUR, Date.now() + HOUR);
  try {
    const long = "the tool \"failed\" ".repeat(27);
    await track(env, "agent_issue", { user: A, dims: { kind: "tool_failed", book: "b", message_id: 7, model: "m", client: "c", what: long } });
    await track(env, "agent_issue", { user: A, dims: { kind: "other", book: "", what: "short" } });
    expect(rows(`SELECT kind, book_id, message_id, model, client, what FROM agent_issues`)).toEqual([
      { kind: "tool_failed", book_id: "b", message_id: 7, model: "m", client: "c", what: long },
      { kind: "other", book_id: "", message_id: null, model: "", client: "", what: "short" },
    ]);
    await Bun.sleep(2); // the report reads up to now, not the same millisecond
    const now = await line();
    expect(now).toContain("tool_failed");
    expect(now).toContain("short");
    // A Sala privada keeps no text here: still no difference.
    db.run(`UPDATE agent_issues SET what = '' WHERE id = 2`);
    expect(await line()).not.toContain("short");
    expect(warn).not.toHaveBeenCalled();
    db.run(`DELETE FROM agent_issues`);
    expect(await line()).toBe(now);
    expect(warn).toHaveBeenCalledTimes(1);
  } finally {
    warn.mockRestore();
  }
});
