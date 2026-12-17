// The `my_work` agent tool (src/myWork.ts): for everyone's smart Inbox, read-only, and never a room that the
// person is not a member of (a wait or a mention left from a room they left, a room of somebody else). D1 is a
// bun:sqlite stand-in, as in scripts/smart-inbox.test.ts.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import type { Env } from "../src/index";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { myWork } = await import("../src/myWork");
const { FOR_YOU_SCHEMA } = await import("../src/forYou");
const { TOOLS } = await import("../src/agent");

const ANA = "ana@deco.cx",
  BIA = "bia@deco.cx";
const ORIGIN = "https://chat.example";

function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    ...FOR_YOU_SCHEMA,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT, updated_at INTEGER, deleted_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER, opened_at INTEGER, PRIMARY KEY (book_id, email))`,
    `CREATE TABLE waits (book_id TEXT, ref TEXT, email TEXT, thread TEXT, topic TEXT, author TEXT, text TEXT, ts INTEGER,
       about TEXT, via TEXT, PRIMARY KEY (book_id, ref, email))`,
    `CREATE TABLE digest_items (email TEXT, book_id TEXT, msg_id INTEGER, thread TEXT, author TEXT, text TEXT, ts INTEGER,
       PRIMARY KEY (email, book_id, msg_id))`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, usage TEXT)`,
    // The Inbox's threads (src/forYou.ts): Ana's in Produto (one of them done), and one of Bia's in Segredo.
    `CREATE TABLE for_you (book_id TEXT, thread TEXT, email TEXT, why TEXT, topic TEXT, creator TEXT,
       creator_agent INTEGER, creator_via TEXT, last_id INTEGER, last_author TEXT, last_kind TEXT, last_name TEXT,
       last_via TEXT, last_text TEXT, ts INTEGER, done INTEGER, status TEXT, tasks_done INTEGER, tasks_total INTEGER,
       PRIMARY KEY (book_id, thread, email))`,
    `INSERT INTO for_you VALUES
       ('prod', 'e1', '${ANA}', '["need","wrote"]', 'Pagamentos com Pix', '${ANA}', 0, NULL, 10, '${BIA}', NULL, NULL, NULL, 'Pix parcelado entra?', 1000, 0, 'doing', 0, 0),
       ('prod', 'e5', '${ANA}', '["agent"]', 'Review #1308', NULL, 0, NULL, 30, '${ANA}', 'agent', 'claude', NULL, 'Aprovado, pode fechar', 3000, 0, 'review', 0, 0),
       ('prod', 'e6', '${ANA}', '["wrote"]', 'Antigo', '${ANA}', 0, NULL, 31, '${ANA}', NULL, NULL, NULL, 'feito', 500, 1, 'done', 0, 0),
       ('seg', 'e7', '${BIA}', '["wrote"]', 'Segredo da Bia', '${BIA}', 0, NULL, 40, '${BIA}', NULL, NULL, NULL, 'not hers', 4000, 0, 'doing', 0, 0)`,
    // Ana's Mac: Claude Code at 10% with 46% of the week gone (sobra 78%), its account's email never in the answer.
    `INSERT INTO machines VALUES ('m1', '${ANA}', 'MacBook', '${JSON.stringify({
      claude: {
        at: Date.now(),
        seven_day: {
          pct: 10,
          resets_at: Math.round((Date.now() + 0.54 * 7 * 864e5) / 1000),
        },
        five_hour: { pct: 22, resets_at: Math.round(Date.now() / 1000) + 3600 },
        account: { email: "conta@example.test", plan: "Max" },
      },
    })}'), ('m2', '${BIA}', 'Bia Mac', '${JSON.stringify({ codex: { at: 1, seven_day: { pct: 90, resets_at: 0 } } })}')`,
    `INSERT INTO users VALUES ('${BIA}', 'Bia Souza')`,
    // Ana is in "Produto" only. "Segredo" is Bia's room; Ana left "Antiga" (her rows there stayed behind).
    `INSERT INTO books (id, title, owner, updated_at) VALUES ('prod', 'Produto', '${ANA}', 1), ('seg', 'Segredo', '${BIA}', 1), ('old', 'Antiga', '${BIA}', 1)`,
    `INSERT INTO members (book_id, email) VALUES ('prod', '${ANA}'), ('prod', '${BIA}'), ('seg', '${BIA}'), ('old', '${BIA}')`,
    `INSERT INTO waits VALUES
       ('prod', 'm10', '${ANA}', 'e1', 'Pagamentos com Pix', '${BIA}', 'Pix parcelado entra?', 1000, NULL, NULL),
       ('prod', 'u-e1', '${ANA}', 'e1', 'Pagamentos com Pix', '${BIA}', 'news', 900, NULL, NULL),
       ('old', 'm11', '${ANA}', 'main', NULL, '${BIA}', 'left behind', 2000, NULL, NULL),
       ('seg', 'm12', '${BIA}', 'main', NULL, '${ANA}', 'not hers', 3000, NULL, NULL)`,
    `INSERT INTO digest_items VALUES
       ('${ANA}', 'prod', 20, 'main', '${BIA}', '@ana você viu?', 1500),
       ('${ANA}', 'old', 21, 'main', '${BIA}', 'old mention', 2500),
       ('${BIA}', 'seg', 22, 'main', '${ANA}', 'Bia only', 3500)`,
  ])
    sqlite.run(q);
  const prepare = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind: (...v: unknown[]) => ((args = v), st),
      first: async () => sqlite.query(sql).get(...(args as never[])) ?? null,
      all: async () => ({
        results: sqlite.query(sql).all(...(args as never[])),
      }),
      run: async () => ({
        meta: { changes: sqlite.query(sql).run(...(args as never[])).changes },
      }),
    };
    return st;
  };
  const asked: string[] = [];
  const env = {
    DB: { prepare } as unknown as D1Database,
    BOOK: {
      idFromName: (id: string) => id,
      get: (id: string) => ({
        inboxTasks: async (room: string, email: string) => {
          asked.push(`${room} ${email}`);
          return [
            {
              epic_id: "e2",
              epic: "Página de preços",
              task_id: "t1",
              title: `Revisar tabela (${room})`,
              status: "review",
              due: null,
            },
          ];
        },
      }),
    },
  } as unknown as Env;
  const before = JSON.stringify(
    ["waits", "digest_items", "members", "books"].map((t) =>
      sqlite.query(`SELECT * FROM ${t}`).all(),
    ),
  );
  const unchanged = () =>
    JSON.stringify(
      ["waits", "digest_items", "members", "books"].map((t) =>
        sqlite.query(`SELECT * FROM ${t}`).all(),
      ),
    ) === before;
  return { env, asked, unchanged };
}

test("my_work: waits, mentions and tasks of the agent's human, each with room, thread, who, since and link", async () => {
  const w = world();
  const out = await myWork(w.env, ANA, ORIGIN);
  expect(out?.you_act_for).toBe(ANA);
  expect(out?.waits).toEqual([
    {
      kind: "asked",
      ref: "m10",
      room_id: "prod",
      room: "Produto",
      thread_id: "e1",
      thread: "Pagamentos com Pix",
      from: `Bia Souza <${BIA}>`,
      text: "Pix parcelado entra?",
      since: new Date(1000).toISOString(),
      url: `${ORIGIN}/b/prod?t=e1`,
    },
  ]);
  expect(out?.mentions).toEqual([
    {
      room_id: "prod",
      room: "Produto",
      thread_id: "main",
      message_id: 20,
      from: `Bia Souza <${BIA}>`,
      text: "@ana você viu?",
      since: new Date(1500).toISOString(),
      url: `${ORIGIN}/b/prod#m20`,
    },
  ]);
  // The Inbox's "Pra você", as the human sees it, with the summary's state: open ones only, newest first.
  expect(out?.threads).toMatchObject([
    {
      state: "looks_done:delivered",
      room: "Produto",
      thread: "Review #1308",
      last: "you (agent): Aprovado, pode fechar",
      url: `${ORIGIN}/b/prod?t=e5`,
    },
    {
      state: "needs_you:reply",
      thread: "Pagamentos com Pix",
      why: "need,wrote",
      last: "Bia Souza: Pix parcelado entra?",
    },
  ]);
  expect(out?.tasks).toMatchObject([
    {
      status: "review",
      room_id: "prod",
      thread_id: "e2",
      owner: ANA,
      url: `${ORIGIN}/b/prod?t=e2`,
    },
  ]);
});

test("my_work never returns a room that the human is not a member of, and writes nothing", async () => {
  const w = world();
  const out = JSON.stringify(await myWork(w.env, ANA, ORIGIN));
  for (const room of ["seg", "old", "Segredo", "Antiga", "Segredo da Bia"])
    expect(out).not.toContain(room);
  expect(out).not.toContain("not hers");
  expect(out).not.toContain("Bia only");
  // The task fan-out asks only Ana's rooms, and only for Ana.
  expect(w.asked).toEqual([`prod ${ANA}`]);
  expect(w.unchanged()).toBe(true);
});

test("my_work: everyone has it (Inbox for everyone, 2026-12-15); no argument names another person", async () => {
  const w = world();
  expect(await myWork(w.env, BIA, ORIGIN)).not.toBeNull();
  const tool = TOOLS.find((t) => t.name === "my_work");
  // Off in a room means "do not act there", not "cannot see it" (the agent that said "I only see 1 of 32 rooms").
  expect(tool?.description).toContain("not that you cannot see it");
  expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["model"]);
});

test("my_work: the pace of the human's plans this week, only theirs, with no account", async () => {
  const w = world();
  const out = await myWork(w.env, ANA, ORIGIN);
  expect(out?.pace).toMatchObject([
    {
      computer: "MacBook",
      client: "claude",
      week_used_pct: 10,
      expected_by_now_pct: 46,
      left_at_week_end_pct: 78,
      five_hour_used_pct: 22,
    },
  ]);
  const text = JSON.stringify(out);
  expect(text).not.toContain("conta@example.test");
  expect(text).not.toContain("Bia Mac");
});
