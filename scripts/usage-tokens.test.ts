// The continuous token scanner (cli/backfill.ts scanPass) and its rows (src/profile.ts recordBackfill, tokensByDay):
// Claude day totals counted once per model call, from where the live counter stopped; Codex from the growth of
// total_token_usage, a fork without its parent's copied lines; the server keeps each day's largest total, so a resend
// never adds, and the scanner's rows never meet the one-time backfill's.
//   bun test scripts/usage-tokens.test.ts
import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import {
  appendFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scanPass, type ScanState } from "../cli/backfill";
import {
  profileFor,
  recordBackfill,
  tokensByDay,
  USAGE_TOKENS_FILL,
  USAGE_TOKENS_SCHEMA,
} from "../src/profile";

const day = (n: number) =>
  new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const D1 = day(1),
  D0 = day(0);
const at = (d: string, s = 0) =>
  `${d}T10:00:${String(s).padStart(2, "0")}.000Z`;

const claudeLine = (id: string, ts: string, n: number) =>
  `${JSON.stringify({ timestamp: ts, message: { id, usage: { input_tokens: n, output_tokens: 0, cache_read_input_tokens: 0 } } })}\n`;
const tokenCount = (ts: string, total: number, last: number) =>
  `${JSON.stringify({ timestamp: ts, type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { input_tokens: total, output_tokens: 0 }, last_token_usage: { input_tokens: last, output_tokens: 0 } } } })}\n`;
const meta = (ts: string, fork?: string) =>
  `${JSON.stringify({ timestamp: ts, type: "session_meta", payload: { id: "x", forked_from_id: fork } })}\n`;

function dirs() {
  const root = mkdtempSync(join(tmpdir(), "usage-scan-"));
  const claude = join(root, "projects"),
    usage = join(root, "usage"),
    codex = join(root, "sessions");
  mkdirSync(join(claude, "p1", "sess0001", "subagents"), { recursive: true });
  mkdirSync(join(codex, "2026", "12", "22"), { recursive: true });
  const st: ScanState = {
    days: { claude: {}, codex: {} },
    sent: { claude: {}, codex: {} },
    codex: {},
  };
  const pass = (cap?: number) =>
    scanPass(st, claude, usage, codex, () => {}, cap);
  return { claude, usage, codex, st, pass };
}

describe("scanner: Claude", () => {
  test("one count per message id, by the entry's UTC day; later passes add only what the transcript grew", () => {
    const { claude, st, pass } = dirs();
    const f = join(claude, "p1", "sess0001.jsonl");
    writeFileSync(
      f,
      claudeLine("m1", at(D1), 100) +
        claudeLine("m1", at(D1), 100) +
        claudeLine("m2", at(D0), 50),
    );
    writeFileSync(
      join(claude, "p1", "sess0001", "subagents", "agent-sub0001.jsonl"),
      claudeLine("s1", at(D0), 7),
    );
    pass();
    expect(st.days.claude).toEqual({ [D1]: 100, [D0]: 57 });
    pass();
    expect(st.days.claude).toEqual({ [D1]: 100, [D0]: 57 }); // nothing new: nothing added
    appendFileSync(f, claudeLine("m3", at(D0, 5), 10) + '{"half a line');
    pass();
    expect(st.days.claude).toEqual({ [D1]: 100, [D0]: 67 });
  });

  test("starts where the live counter (or the backfill) stopped: no byte counted twice, none dropped", () => {
    const { claude, usage, st, pass } = dirs();
    const f = join(claude, "p1", "sess0001.jsonl");
    const live = claudeLine("m1", at(D0), 100);
    writeFileSync(f, live + claudeLine("m2", at(D0, 1), 30));
    mkdirSync(usage, { recursive: true });
    // sessionUsage (cli/deco-chat.ts) already reported m1: its read point is after it.
    writeFileSync(
      join(usage, "sess0001.json"),
      JSON.stringify({ off: Buffer.byteLength(live), total: 100, last: "m1" }),
    );
    pass();
    expect(st.days.claude).toEqual({ [D0]: 30 });
    const mark = JSON.parse(readFileSync(join(usage, "sess0001.json"), "utf8"));
    expect(mark).toEqual({
      off: readFileSync(f).length,
      total: 100,
      last: "m2",
    }); // the live counter's total untouched
  });

  test("a pass reads at most `cap` bytes; the next passes finish with the same totals", () => {
    const { claude, st, pass } = dirs();
    let text = "";
    for (let i = 0; i < 50; i++) text += claudeLine(`m${i}`, at(D0), 1);
    writeFileSync(join(claude, "p1", "sess0001.jsonl"), text);
    pass(text.length / 5);
    expect(st.days.claude[D0]).toBeLessThan(50);
    for (let i = 0; i < 10; i++) pass(text.length / 5);
    expect(st.days.claude[D0]).toBe(50);
  });

  test("a budget that runs out inside a line keeps that line whole for the next pass", () => {
    const { claude, st, pass } = dirs();
    const line = claudeLine("m1", at(D0), 10);
    writeFileSync(join(claude, "p1", "sess0001.jsonl"), line);
    writeFileSync(join(claude, "p1", "sess0002.jsonl"), line);
    for (let i = 0; i < 3; i++) pass(line.length + 5);
    expect(st.days.claude[D0]).toBe(20);
  });
});

describe("scanner: Codex", () => {
  test("the growth of total_token_usage; a repeated token_count or one without info adds nothing", () => {
    const { codex, st, pass } = dirs();
    const f = join(codex, "2026", "12", "22", "rollout-a.jsonl");
    writeFileSync(
      f,
      meta(at(D1)) +
        tokenCount(at(D1, 5), 100, 100) +
        tokenCount(at(D1, 6), 100, 100) + // the same event again
        `${JSON.stringify({ timestamp: at(D1, 7), type: "event_msg", payload: { type: "token_count", info: null } })}\n` +
        tokenCount(at(D0, 5), 250, 150),
    );
    pass();
    expect(st.days.codex).toEqual({ [D1]: 100, [D0]: 150 });
    appendFileSync(f, tokenCount(at(D0, 9), 300, 50));
    pass();
    expect(st.days.codex).toEqual({ [D1]: 100, [D0]: 200 });
  });

  test("a fork counts only its own calls: not the parent's copied lines, not the parent's total it starts from", () => {
    const { codex, st, pass } = dirs();
    const dir = join(codex, "2026", "12", "22");
    // Copied: the parent's token_count lines are written with the fork's session_meta.
    writeFileSync(
      join(dir, "rollout-copied.jsonl"),
      meta(at(D0, 0), "parent") +
        tokenCount(at(D0, 0), 100, 100) +
        tokenCount(at(D0, 0), 400, 300) +
        tokenCount(at(D0, 9), 420, 20),
    );
    // Referenced: no copied lines, the first own call already carries the parent's total.
    writeFileSync(
      join(dir, "rollout-ref.jsonl"),
      meta(at(D0, 0), "parent") + tokenCount(at(D0, 9), 405, 5),
    );
    pass();
    expect(st.days.codex).toEqual({ [D0]: 25 });
  });

  test("a rollout taken out for a pass and put back is not counted again", () => {
    const { codex, st, pass } = dirs();
    const f = join(codex, "2026", "12", "22", "rollout-a.jsonl");
    const text = meta(at(D0)) + tokenCount(at(D0, 5), 10, 10);
    writeFileSync(f, text);
    pass();
    rmSync(f);
    pass();
    writeFileSync(f, text);
    pass();
    expect(st.days.codex).toEqual({ [D0]: 10 });
  });
});

/** D1's prepare/bind/first/all/run/batch over bun:sqlite. */
function d1(db: Database) {
  const statement = (sql: string, args: unknown[] = []) => ({
    bind: (...values: unknown[]) => statement(sql, values),
    first: async () => db.query(sql).get(...(args as never[])) ?? null,
    all: async () => ({ results: db.query(sql).all(...(args as never[])) }),
    run: async () => db.query(sql).run(...(args as never[])),
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (s: { run: () => Promise<unknown> }[]) => {
      for (const x of s) await x.run();
    },
  } as unknown as D1Database;
}

describe("server rows", () => {
  const M = `m_${"a".repeat(32)}`,
    M2 = `m_${"b".repeat(32)}`,
    ANA = "ana@acme.com";
  /** The tables profileFor reads, and usage_backfill as production has it (rows of old one-time backfills). */
  const seeded = () => {
    const db = new Database(":memory:");
    for (const q of [
      `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, avatar INTEGER, handle TEXT, profile_public INTEGER, created_at INTEGER, uid TEXT)`,
      `CREATE TABLE user_stats (email TEXT, day TEXT, tokens INTEGER DEFAULT 0, messages INTEGER DEFAULT 0, deploys INTEGER DEFAULT 0, limits_hit INTEGER DEFAULT 0, PRIMARY KEY (email, day))`,
      `CREATE TABLE usage_backfill (email TEXT, machine TEXT, day TEXT, tokens INTEGER, PRIMARY KEY (email, machine, day))`,
      `CREATE TABLE agents (email TEXT, ctx_limits TEXT, ctx_at INTEGER)`,
      `CREATE TABLE limit_hits (email TEXT, kind TEXT, reset INTEGER, at INTEGER)`,
    ])
      db.run(q);
    db.run(`INSERT INTO users (email, name, handle) VALUES (?, 'Ana', 'ana')`, [
      ANA,
    ]);
    db.run(`INSERT INTO user_stats (email, day, tokens) VALUES (?, ?, 100)`, [
      ANA,
      D0,
    ]); // live counter
    db.run(
      `INSERT INTO usage_backfill VALUES (?, ?, ?, 1000), (?, ?, ?, 40), (?, ?, ?, 5)`,
      [ANA, M, D0, ANA, M, D1, ANA, M2, D1],
    );
    return { db, d: d1(db) };
  };
  /** The profile's token queries before this change (they read usage_backfill). */
  const before = (db: Database) => ({
    total: (
      db
        .query(
          `SELECT coalesce(sum(tokens), 0) + coalesce((SELECT sum(tokens) FROM usage_backfill WHERE email = ?1), 0) AS t FROM user_stats WHERE email = ?1`,
        )
        .get(ANA) as { t: number }
    ).t,
    days: db
      .query(
        `SELECT day, sum(tokens) AS tokens FROM (SELECT day, tokens FROM user_stats WHERE email = ?1 UNION ALL SELECT day, tokens FROM usage_backfill WHERE email = ?1) GROUP BY day ORDER BY day`,
      )
      .all(ANA) as { day: string; tokens: number }[],
  });
  const migrated = () => {
    const s = seeded();
    s.db.run(USAGE_TOKENS_SCHEMA);
    s.db.run(USAGE_TOKENS_FILL);
    return s;
  };
  const profile = async (d: D1Database) => {
    const p = (await profileFor(d, ANA, ANA))!;
    return {
      total: p.totals.tokens,
      days: p.days
        .filter((x) => x.tokens)
        .map(({ day, tokens }) => ({ day, tokens })),
    };
  };

  test("the migration keeps every profile number; running it again changes nothing", async () => {
    const { db, d } = migrated();
    const old = before(db);
    expect(old.total).toBe(1145);
    expect(await profile(d)).toEqual(old);
    db.run(USAGE_TOKENS_FILL);
    expect(await profile(d)).toEqual(old);
  });

  test("old CLIs (no provider) write claude's base, the scanner its own column: each keeps its largest, they add up", async () => {
    const { db, d } = migrated();
    await recordBackfill(d, ANA, M, [{ day: D0, tokens: 900 }]); // an old CLI again: smaller than the migrated 1000
    await recordBackfill(d, ANA, M, [{ day: D0, tokens: 30 }], "claude");
    await recordBackfill(d, ANA, M, [{ day: D0, tokens: 30 }], "claude"); // a resend
    await recordBackfill(d, ANA, M, [{ day: D0, tokens: 20 }], "claude"); // an older total
    await recordBackfill(d, ANA, M, [{ day: D0, tokens: 7 }], "codex");
    await recordBackfill(d, ANA, M2, [{ day: D0, tokens: 3 }]); // a machine whose backfill had not run
    expect(
      db
        .query(
          `SELECT machine, day, provider, base, scanned FROM usage_tokens WHERE day = ? ORDER BY machine, provider`,
        )
        .all(D0),
    ).toEqual([
      { machine: M, day: D0, provider: "claude", base: 1000, scanned: 30 },
      { machine: M, day: D0, provider: "codex", base: 0, scanned: 7 },
      { machine: M2, day: D0, provider: "claude", base: 3, scanned: 0 },
    ]);
    expect(await tokensByDay(d, [ANA, "bob@acme.com"], D1)).toEqual([
      { email: ANA, day: D1, provider: "claude", tokens: 45 },
      { email: ANA, day: D0, provider: "claude", tokens: 1133 },
      { email: ANA, day: D0, provider: "codex", tokens: 7 },
    ]);
    expect((await profile(d)).total).toBe(1185); // 1145 + 30 + 7 + 3
  });
});
