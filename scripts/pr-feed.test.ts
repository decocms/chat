// The PR feed (src/prFeed.ts): the poller's dedupe, caps, bot filter and failure path with a fake GitHub, the
// reviewers' election delay (agents/reviewer.md in the review room), and the room-wide claim on a feed line in the
// actual Book over an in-memory SQLite.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { encodeCall } from "../shared/jsonRpc";
import type { RoomCommand } from "../shared/commands";
import { electionDelaySec, PR_FEED_TAG } from "../shared/prFeed";
import {
  emptyState,
  isBotPr,
  pollPrs,
  prFeedConfig,
  prLine,
  type Pr,
} from "../src/prFeed";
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
const email = "a@example.test";

function cursor(rows: Record<string, unknown>[], written: number) {
  return {
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  };
}
function fixture() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length)
        return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
  const statement = () => {
    const bound = () => ({
      run: async () => ({ meta: { changes: 0 } }),
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [ws],
    getTags: () => [email],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: { prepare: statement, batch: async () => [] },
      DOC_ROOMS: {
        idFromName: () => "doc",
        get: () => ({ setText: async () => {} }),
      },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", "abcdef");
  book.wakeAt = async () => {};
  book.members = async () => [email];
  let rpc = 0;
  const run = async (command: RoomCommand) => {
    const id = `r-${++rpc}`;
    await book.webSocketMessage(
      ws as unknown as WebSocket,
      encodeCall(command, id),
    );
    const reply = frames
      .map(
        (frame) =>
          JSON.parse(frame) as { id?: string; error?: { message: string } },
      )
      .find((frame) => frame.id === id);
    if (!reply) throw Error("no reply");
    return reply.error
      ? { ok: false as const, error: reply.error.message }
      : { ok: true as const };
  };
  const messages = () =>
    db
      .query(
        `SELECT id, thread, author, kind, via, text, reply_to FROM messages ORDER BY id`,
      )
      .all() as {
      id: number;
      thread: string;
      author: string;
      kind: string | null;
      via: string | null;
      text: string;
      reply_to: number | null;
    }[];
  const epic = (id: string) =>
    db
      .query(`SELECT id, title, owner, from_msg FROM epics WHERE id = ?`)
      .get(id) as {
      id: string;
      title: string;
      owner: string | null;
      from_msg: number | null;
    } | null;
  const acks = () =>
    db.query(`SELECT msg_id, agent, status FROM acks`).all() as {
      msg_id: number;
      agent: string;
      status: string;
    }[];
  const ageAcks = (ms: number) =>
    db.query(`UPDATE acks SET ts = ts - ?`).run(ms);
  return { book, run, messages, epic, acks, ageAcks };
}

const pr = (n: number, extra: Partial<Pr> = {}): Pr => ({
  url: `https://github.com/decocms/chat/pull/${n}`,
  title: `PR ${n}`,
  repo: "decocms/chat",
  author: "someone",
  bot: false,
  draft: false,
  additions: 10,
  deletions: 2,
  createdAt: `2026-12-15T10:${String(n % 60).padStart(2, "0")}:00Z`,
  ...extra,
});
const config = {
  ...prFeedConfig({ PR_FEED_ORGS: "decocms,deco-cx" }),
  maxPerTick: 3,
};
function fake(results: Record<string, Pr[] | Error>) {
  const posts: { text: string; title?: string }[] = [];
  const calls: string[] = [];
  return {
    posts,
    calls,
    deps: (now: number) => ({
      now,
      search: async (org: string, since: string) => {
        calls.push(`${org}>=${since}`);
        const r = results[org];
        if (r instanceof Error) throw r;
        return (r ?? []).filter((p) => p.createdAt >= since);
      },
      post: async (text: string, title?: string) =>
        void posts.push({ text, title }),
    }),
  };
}
const since = "2026-12-15T10:00:00Z";
const started = () => ({
  ...emptyState(),
  since: { decocms: since, "deco-cx": since },
});

test("the first tick only sets since: no backfill, no read", async () => {
  const f = fake({ decocms: [pr(1)] });
  const state = emptyState();
  const out = await pollPrs(
    config,
    state,
    f.deps(Date.parse("2026-12-15T12:00:00Z")),
  );
  expect(out.posted).toBe(0);
  expect(f.calls).toEqual([]);
  expect(state.since.decocms).toBe("2026-12-15T12:00:00.000Z");
});

test("bots and drafts are skipped; a PR is posted once across ticks", async () => {
  const f = fake({
    decocms: [
      pr(1),
      pr(2, { author: "dependabot[bot]" }),
      pr(3, { author: "deco-cms[bot]", bot: true }),
      pr(4, { draft: true }),
      pr(5, { author: "Renovate" }),
    ],
  });
  const state = started();
  await pollPrs(config, state, f.deps(0));
  await pollPrs(config, state, f.deps(1));
  expect(f.posts.map((p) => p.title)).toEqual(["decocms/chat#1 PR 1"]);
  expect(state.since.decocms).toBe(pr(5).createdAt);
  expect(state.seen).toEqual([pr(1).url]);
});

test("at most maxPerTick threads a tick, across orgs; the rest comes next tick, in order", async () => {
  const f = fake({
    decocms: [1, 2, 3, 4].map((n) => pr(n)),
    "deco-cx": [
      pr(9, {
        repo: "deco-cx/apps",
        url: "https://github.com/deco-cx/apps/pull/9",
      }),
    ],
  });
  const state = started();
  const one = await pollPrs(config, state, f.deps(0));
  expect(one.posted).toBe(3);
  expect(state.since.decocms).toBe(pr(3).createdAt);
  const two = await pollPrs(config, state, f.deps(1));
  expect(two.posted).toBe(2);
  expect(f.posts.map((p) => p.title?.split(" ")[0])).toEqual([
    "decocms/chat#1",
    "decocms/chat#2",
    "decocms/chat#3",
    "decocms/chat#4",
    "deco-cx/apps#9",
  ]);
  // One search per org per tick, never more.
  expect(f.calls.length).toBe(4);
});

test("a failing org backs off, alerts once at the 3rd failure, and the other org still works", async () => {
  const f = fake({ decocms: new Error("github 502"), "deco-cx": [pr(1)] });
  const state = started();
  const min = 60_000;
  let t = 0;
  const out = [];
  for (let i = 0; i < 8; i++) {
    out.push(await pollPrs(config, state, f.deps(t)));
    t += 10 * min;
  }
  // Reads of decocms: t=0, then after 10, 20, 40 min backoffs (at 10, 30, 70 min): 4 failures in 8 ticks.
  expect(f.calls.filter((c) => c.startsWith("decocms")).length).toBe(4);
  expect(state.fails.decocms.n).toBe(4);
  expect(f.posts.filter((p) => !p.title).length).toBe(1);
  expect(f.posts.filter((p) => p.title).length).toBe(1);
  expect(out[0]).toMatchObject({ ok: 1, failed: 1 });
  // Recovery clears the failure.
  const g = fake({ decocms: [], "deco-cx": [] });
  await pollPrs(config, state, g.deps(t + 24 * 3600_000));
  expect(state.fails.decocms).toBeUndefined();
});

test("the line: GitHub text cannot @mention anyone, a secret-looking title is hidden", () => {
  const line = prLine(pr(7, { title: "fix @gui login", author: "@x" }));
  expect(line.text.startsWith("@reviewer ")).toBe(true);
  expect(line.text).not.toContain("@gui");
  expect(line.text).toContain("+10 −2");
  expect(prLine(pr(8, { title: "add ghp_" + "a".repeat(36) })).text).toContain(
    "(título oculto)",
  );
  expect(isBotPr(pr(1, { author: "github-actions[bot]" }), config.skip)).toBe(
    true,
  );
  expect(isBotPr(pr(1, { author: "JonasJesus42" }), config.skip)).toBe(false);
});

test("election delay: min(claimed - room min, 10) x 30 s", () => {
  expect(electionDelaySec(0, 0)).toBe(0);
  expect(electionDelaySec(3, 1)).toBe(60);
  expect(electionDelaySec(25, 0)).toBe(300);
  expect(electionDelaySec(1, 5)).toBe(0);
});

test("a feed line: one thread from it, and the first doing of any person claims it room-wide", async () => {
  const f = fixture();
  const { id, thread } = f.book.prFeedPost(
    "abcdef",
    "@reviewer PR novo",
    "decocms/chat#1 x",
  );
  expect(f.epic(thread!)).toMatchObject({ from_msg: id, owner: null });
  const a = await f.book.agentAckClaim(
    "abcdef",
    "conn-a",
    "a@example.test",
    "Claude",
    id,
    "doing",
    "",
    { name: "claude", kind: "claude", id: "a_1" },
  );
  const b = await f.book.agentAckClaim(
    "abcdef",
    "conn-b",
    "b@example.test",
    "Codex",
    id,
    "doing",
    "",
    { name: "codex", kind: "codex", id: "a_2" },
  );
  expect(a).toMatchObject({ ok: true, claimed: true });
  expect(b).toMatchObject({ ok: true, claimed: false });
  expect(f.acks().map((x) => x.agent)).toEqual(["conn-a"]);
  expect(PR_FEED_TAG).toBe("pr");
});

test("a feed line wakes the reviewer role of any person, and no other agent", async () => {
  const f = fixture();
  f.book.set(
    "roles",
    JSON.stringify([
      {
        name: "reviewer",
        display_name: "reviewer",
        mentions: true,
        keywords: [],
        model: null,
        context: "",
        file: "agents/reviewer.md",
      },
    ]),
  );
  f.book.prFeedPost("abcdef", "@reviewer PR novo", "decocms/chat#1 x");
  expect(await f.book.roleWake("abcdef", 0, "b@example.test", "reviewer")).toBe(
    true,
  );
  expect(await f.book.roleWake("abcdef", 0, "b@example.test", null)).toBe(
    false,
  );
});
