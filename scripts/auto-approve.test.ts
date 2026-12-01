// "Aprovar tudo" (src/autoApprove.ts): while it is on for an agent, the room approves that agent's permission asks at
// creation (a private audit line that the hook's permission_wait reads as Aprovar), never a question; turning it on
// approves the agent's asks still open; only the agent's person turns it on or off; removing the agent clears it.
// The Book runs over an in-memory SQLite (as scripts/idempotent-send.test.ts); D1 is a bun:sqlite stand-in.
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
const { createRoomAgent } = await import("../src/agentEntity");
const { removeAgent } = await import("../src/agentAdmin");
const { ROOM_AGENTS_SCHEMA } = await import("../src/roomAgents");
const { entityColumns } = await import("./agentEntityFixture");
const { agentNamed, askTool, autoApproveLine, autoApproveOn, isPermissionAsk, setAutoApprove } = await import("../src/autoApprove");

const ME = "me@example.test",
  OTHER = "other@example.test",
  ROOM = "abcdef";
const PERMISSION = "⏸ Seu Claude pede permissão: **Bash** · Lista os arquivos\n`ls -la`\n\nSó vale a resposta da sua conta logada aqui.";
const PLAN = "⏸ Seu Claude quer seguir com este plano:\n\n1. Fazer X";
const QUESTION = "❓ Seu Claude pergunta · **Código**\nQual vai ser o código do cupom?";
const YES_NO = { options: ["Aprovar", "Negar"], multi: false };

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

/** The real Book over SQLite. D1 only records its writes (the waits of an ask). */
function room() {
  const db = new Database(":memory:");
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        db.exec(text);
        return cursor([], 0);
      }
      const statement = db.query(text);
      if (statement.columnNames.length) return cursor(statement.all(...params) as Record<string, unknown>[], 0);
      return cursor([], statement.run(...params).changes);
    },
  };
  const d1: string[] = [];
  const statement = (query: string) => {
    const bound = () => ({
      run: async () => {
        d1.push(query);
        return { meta: { changes: 0 } };
      },
      first: async () => null,
      all: async () => ({ results: [] }),
    });
    return { bind: bound, ...bound() };
  };
  const frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [ws],
    getTags: () => [ME],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(ctx as unknown as ConstructorParameters<typeof Book>[0], { DB: { prepare: statement } } as unknown as ConstructorParameters<typeof Book>[1]);
  book.set("book_id", ROOM);
  book.wakeAt = async () => {};
  book.notify = async () => {};
  const post = (text: string, o: { auto?: boolean; choices?: { options: string[]; multi: boolean }; name?: string } = {}) =>
    book.agentPost(ROOM, ME, text, "", [], "", false, false, undefined, o.choices ?? YES_NO, undefined, "s_conn", undefined, o.name ?? "claude", "claude", o.auto ?? false);
  const row = (id: number) =>
    db.query(`SELECT text, tag, choices, private_to, agent_name FROM messages WHERE id = ?`).get(id) as {
      text: string;
      tag: string | null;
      choices: string | null;
      private_to: string | null;
      agent_name: string | null;
    };
  const waits = () => d1.filter((q) => q.includes("INSERT OR REPLACE INTO waits")).length;
  return { book, db, post, row, waits, frames };
}

test("only a ⏸ ask with exactly Aprovar / Negar is a permission; the line names its tool and keeps its command", () => {
  expect(isPermissionAsk(PERMISSION, YES_NO)).toBe(true);
  expect(isPermissionAsk(PLAN, YES_NO)).toBe(true);
  expect(isPermissionAsk(QUESTION, YES_NO)).toBe(false);
  expect(isPermissionAsk(PERMISSION, { options: ["Aprovar", "Negar", "Sempre"] })).toBe(false);
  expect(isPermissionAsk(PERMISSION, null)).toBe(false);
  expect(askTool(PERMISSION)).toBe("Bash");
  expect(askTool(PLAN)).toBe("plano");
  // 18:36 UTC is 15:36 in São Paulo.
  expect(autoApproveLine(PERMISSION, Date.UTC(2026, 11, 1, 18, 36))).toBe("✓ Aprovado automaticamente · Bash · 15:36\n`ls -la`");
  expect(autoApproveLine(PLAN, Date.UTC(2026, 11, 1, 18, 36))).toBe("✓ Aprovado automaticamente · plano · 15:36");
});

test("on: a new permission ask is approved at creation, as a private line with no wait, and the hook reads Aprovar", async () => {
  const r = room();
  const posted = await r.post(PERMISSION, { auto: true });
  expect(posted).toMatchObject({ ok: true, auto_approved: true });
  const id = (posted as { id: number }).id;
  const m = r.row(id);
  expect(m.text).toStartWith("✓ Aprovado automaticamente · Bash · ");
  expect(m.text).toEndWith("\n`ls -la`");
  expect(m).toMatchObject({ tag: "auto", choices: null, private_to: ME, agent_name: "claude" });
  // permission_wait polls answerTo: it answers at once.
  expect(r.book.answerTo(ROOM, id, ME)).toBe("Aprovar");
  // Only its person: another member's poll for it reads nothing.
  expect(r.book.answerTo(ROOM, id, OTHER)).toBeNull();
  await Promise.resolve();
  expect(r.waits()).toBe(0);
});

test("on: a question with choices is never approved, and an ask while it is off still waits on the person", async () => {
  const r = room();
  const q = (await r.post(QUESTION, { auto: true, choices: { options: ["BLACK15", "LOJA15"], multi: false } })) as { id: number };
  expect(r.row(q.id)).toMatchObject({ text: QUESTION, tag: null, private_to: ME });
  expect(r.book.answerTo(ROOM, q.id, ME)).toBeNull();
  const p = (await r.post(PERMISSION)) as { id: number; auto_approved?: true };
  expect(p.auto_approved).toBeUndefined();
  expect(r.row(p.id)).toMatchObject({ text: PERMISSION, tag: null });
  expect(r.book.answerTo(ROOM, p.id, ME)).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(r.waits()).toBe(2);
});

test("turning it on approves that agent's permission asks still open, and nothing else", async () => {
  const r = room();
  const a = (await r.post(PERMISSION)) as { id: number };
  const b = (await r.post(PLAN)) as { id: number };
  const answered = (await r.post(PERMISSION)) as { id: number };
  r.book.addMessage("main", ME, "Negar", { replyTo: answered.id });
  const question = (await r.post(QUESTION, { choices: { options: ["a", "b"], multi: false } })) as { id: number };
  const otherAgent = (await r.post(PERMISSION, { name: "claude-2" })) as { id: number };
  expect(r.book.askAgentName(ROOM, a.id, ME)).toBe("claude");
  expect(r.book.askAgentName(ROOM, a.id, OTHER)).toBeNull();
  expect(r.book.askAgentName(ROOM, question.id, ME)).toBeNull();
  expect(r.book.approveOpen(ROOM, ME, "claude")).toBe(2);
  expect(r.book.answerTo(ROOM, a.id, ME)).toBe("Aprovar");
  expect(r.book.answerTo(ROOM, b.id, ME)).toBe("Aprovar");
  expect(r.book.answerTo(ROOM, answered.id, ME)).toBe("Negar");
  expect(r.book.answerTo(ROOM, question.id, ME)).toBeNull();
  expect(r.book.answerTo(ROOM, otherAgent.id, ME)).toBeNull();
  // The approvals are the person's own private replies, like a press of Aprovar.
  const replies = r.db.query(`SELECT author, kind, private_to FROM messages WHERE reply_to IN (?, ?)`).all(a.id, b.id);
  expect(replies).toEqual([
    { author: ME, kind: null, private_to: ME },
    { author: ME, kind: null, private_to: ME },
  ]);
  // Again: nothing left to approve.
  expect(r.book.approveOpen(ROOM, ME, "claude")).toBe(0);
});

function d1(sqlite: Database) {
  const prep = (sql: string) => {
    let args: unknown[] = [];
    const st = {
      bind(...values: unknown[]) {
        args = values;
        return st;
      },
      async first() {
        return sqlite.query(sql).get(...(args as never[])) ?? null;
      },
      async all() {
        return { results: sqlite.query(sql).all(...(args as never[])) };
      },
      async run() {
        return st.runNow();
      },
      runNow() {
        return { meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } };
      },
    };
    return st;
  };
  return {
    prepare: prep,
    async batch(sts: { runNow(): unknown }[]) {
      return sqlite.transaction(() => sts.map((s) => s.runNow()))();
    },
  };
}

async function world() {
  const sqlite = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER, kinds TEXT)`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    sqlite.run(q);
  entityColumns(sqlite);
  const db = d1(sqlite);
  const made = async (email: string, name: string) => {
    const a = await createRoomAgent(db as never, { email, book: ROOM, name, kind: "claude", machine: null, on: true, exact: true });
    if (!a) throw new Error(`no agent ${name}`);
    return a.id;
  };
  return { db, mine: await made(ME, "claude"), second: await made(ME, "claude-2"), theirs: await made(OTHER, "claude") };
}

test("only the agent's person turns it on or off, for that one agent; removing the agent clears it", async () => {
  const w = await world();
  expect(await agentNamed(w.db as never, ME, ROOM, "@claude")).toBe(w.mine);
  expect(await agentNamed(w.db as never, OTHER, ROOM, "claude")).toBe(w.theirs);
  // Someone else's agent, or one in another room: refused, and nothing changes.
  expect(await setAutoApprove(w.db as never, ME, ROOM, w.theirs, true)).toEqual({ error: "not your agent", status: 404 });
  expect(await setAutoApprove(w.db as never, ME, "zzzzzz", w.mine, true)).toEqual({ error: "not your agent", status: 404 });
  expect(await autoApproveOn(w.db as never, w.theirs, OTHER)).toBe(false);
  expect(await setAutoApprove(w.db as never, ME, ROOM, w.mine, true)).toEqual({ ok: true, name: "claude" });
  expect(await autoApproveOn(w.db as never, w.mine, ME)).toBe(true);
  // Per agent: the person's other agent still asks; another person's call with this agent id reads off.
  expect(await autoApproveOn(w.db as never, w.second, ME)).toBe(false);
  expect(await autoApproveOn(w.db as never, w.mine, OTHER)).toBe(false);
  expect(await setAutoApprove(w.db as never, OTHER, ROOM, w.mine, false)).toEqual({ error: "not your agent", status: 404 });
  expect(await autoApproveOn(w.db as never, w.mine, ME)).toBe(true);
  expect(await setAutoApprove(w.db as never, ME, ROOM, w.mine, false)).toEqual({ ok: true, name: "claude" });
  expect(await autoApproveOn(w.db as never, w.mine, ME)).toBe(false);
  // On, then removed: off, and its row keeps no trace of it.
  await setAutoApprove(w.db as never, ME, ROOM, w.second, true);
  expect(await removeAgent(w.db as never, ME, ROOM, w.second)).toEqual({ ok: true });
  expect(await autoApproveOn(w.db as never, w.second, ME)).toBe(false);
  expect(await w.db.prepare(`SELECT auto_approve FROM agents WHERE id = ?`).bind(w.second).first()).toEqual({ auto_approve: null });
});
