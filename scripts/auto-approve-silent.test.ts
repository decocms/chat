// "Aprovar tudo" (Gimenes, thread 5295eb60): a permission ask that the server approves as it is posted makes no push,
// no chime, no user center row (waits), no unread and no message in the chat (Dex: a closed record per tool call still
// filled the chat); with it off, or for a ❓ question, the usual ask goes out.
// The actual Book over an in-memory SQLite (bun:sqlite), as in idempotent-send.test.ts; D1 records its writes.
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
const { AUTO_APPROVED_ID } = await import("../src/privateAsk");
const email = "member@example.test",
  room = "abcdef";

function fixture() {
  const db = new Database(":memory:");
  const cursor = (rows: Record<string, unknown>[], written: number) => ({
    toArray: () => rows,
    one: () => {
      if (!rows[0]) throw Error("no row");
      return rows[0];
    },
    rowsWritten: written,
    [Symbol.iterator]: () => rows[Symbol.iterator](),
  });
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
  const d1: string[] = [],
    frames: string[] = [];
  const ws = { readyState: 1, send: (frame: string) => frames.push(frame) };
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
  const pending: Promise<unknown>[] = [];
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void pending.push(Promise.resolve(p).catch(() => {})),
    getWebSockets: () => [ws],
    getTags: () => [email],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    {
      DB: { prepare: statement },
      // The person's poke after the wait (a no-op here).
      PEOPLE: { idFromName: (e: string) => e, get: () => ({ fetch: async () => new Response("ok") }) },
    } as unknown as ConstructorParameters<typeof Book>[1],
  );
  book.set("book_id", room);
  book.wakeAt = async () => {};
  const notified: string[] = [];
  book.notify = async (emails: string[]) => void notified.push(...emails);
  const settle = async () => {
    while (pending.length) await Promise.all(pending.splice(0));
  };
  const pushes = () =>
    frames
      .map((f) => JSON.parse(f) as { method?: string; params?: { m: { id: number; quiet?: boolean; choices: string | null } } })
      .filter((f) => f.method === "msg")
      .map((f) => f.params!.m);
  const waits = () => d1.filter((q) => q.includes("INTO waits"));
  const stored = () => db.query(`SELECT id FROM messages`).all();
  return { book, notified, settle, pushes, waits, stored };
}

const ask = (f: ReturnType<typeof fixture>, text: string, auto: boolean) =>
  f.book.agentPost(room, email, text, "main", [], "Claude", false, false, undefined, { options: ["Aprovar", "Negar"], multi: false }, undefined, "agent-1", undefined, undefined, undefined, auto);
const PERMISSION = "⏸ Seu Claude pede permissão: **Bash**\n`ls`";

test("auto-approved permission ask: no message, no notification, no chime, no user center row, no unread", async () => {
  const f = fixture();
  const posted = await ask(f, PERMISSION, true);
  await f.settle();
  expect(posted).toEqual({ ok: true, id: AUTO_APPROVED_ID, auto_approved: true });
  expect(f.stored()).toEqual([]); // nothing in the chat, in any client, now or after a reload
  expect(f.pushes()).toEqual([]); // no live line either
  expect(f.notified).toEqual([]);
  expect(f.waits()).toEqual([]); // no user center row (a) and no unread (u)
  // What a hook before 1.10.14 does next (permission_wait, then permission_close): no message to close.
  expect(AUTO_APPROVED_ID).toBeLessThan(1);
  expect(f.book.closeAsk(room, AUTO_APPROVED_ID, email, "auto")).toEqual({ ok: false });
  expect(f.book.closeAsk(room, AUTO_APPROVED_ID, email)).toEqual({ ok: false });
});

test("many auto-approved asks in a row: the chat stays empty and the room never pauses", async () => {
  const f = fixture();
  for (let i = 0; i < 40; i++)
    expect(await ask(f, `${PERMISSION} ${i}`, true)).toMatchObject({ ok: true, auto_approved: true });
  await f.settle();
  expect(f.stored()).toEqual([]);
  expect(f.notified).toEqual([]);
  // The next real line of the agent still goes out as usual.
  expect(await f.book.agentPost(room, email, "pronto", "main", [], "Claude")).toMatchObject({ ok: true, id: 1 });
});

test("auto-approve off (or it failed): the usual ask, with notification and user center row", async () => {
  const f = fixture();
  const posted = await ask(f, PERMISSION, false);
  await f.settle();
  expect(posted).not.toHaveProperty("auto_approved");
  expect(f.notified).toEqual([email]);
  // The a row (the user center) and the conversation's u (it became unread for you: that change pushed).
  expect(f.waits()).toHaveLength(2);
  const [m] = f.pushes();
  expect(m.quiet).toBeUndefined();
  expect(JSON.parse(m.choices!).closed).toBeUndefined();
});

test("a ❓ question is never auto-approved", async () => {
  const f = fixture();
  const posted = await ask(f, "❓ Seu Claude pergunta: qual?", true);
  await f.settle();
  expect(posted).not.toHaveProperty("auto_approved");
  expect(f.notified).toEqual([email]);
  // The a row (the user center) and the conversation's u (it became unread for you: that change pushed).
  expect(f.waits()).toHaveLength(2);
});

// The `post` tool's decision (src/agent.ts → sendAsk): which agentPost it makes for the setting and failures.
const { sendAsk } = await import("../src/privateAsk");
const sender = (silentResult: () => Promise<{ ok: boolean; auto_approved?: true }>) => {
  const calls: boolean[] = [];
  const send = (auto: boolean) => {
    calls.push(auto);
    return auto ? silentResult() : Promise.resolve({ ok: true });
  };
  return { calls, send };
};

test("post tool: setting on sends the permission ask silent", async () => {
  const s = sender(async () => ({ ok: true, auto_approved: true }));
  expect(await sendAsk(true, async () => true, s.send)).toEqual({ ok: true, auto_approved: true });
  expect(s.calls).toEqual([true]);
});

test("post tool: setting off, a ❓ question, or the setting unreadable: the usual ask", async () => {
  for (const [eligible, autoOn] of [
    [true, async () => false],
    [false, async () => true],
    [true, async () => Promise.reject(Error("D1 down"))],
  ] as const) {
    const s = sender(async () => ({ ok: true, auto_approved: true }));
    expect(await sendAsk(eligible, autoOn, s.send)).toEqual({ ok: true });
    expect(s.calls).toEqual([false]);
  }
});

test("post tool: the silent post failing falls back to the usual ask, which notifies", async () => {
  for (const fail of [async () => Promise.reject(Error("rpc")), async () => ({ ok: false })]) {
    const s = sender(fail);
    expect(await sendAsk(true, async () => true, s.send)).toEqual({ ok: true });
    expect(s.calls).toEqual([true, false]);
  }
});

test("auto-approved ask still keeps the doing ack alive", async () => {
  const f = fixture();
  await f.book.agentPost(room, email, "trabalhando", "main", [], "Claude");
  const before = Date.now() - 60_000;
  f.book.sql.exec(`INSERT INTO acks (msg_id, email, agent, status, ts) VALUES (?, ?, ?, 'doing', ?)`, 1, email, "agent-1", before);
  await ask(f, PERMISSION, true);
  const row = f.book.sql.exec(`SELECT ts FROM acks WHERE msg_id = 1`).toArray()[0] as { ts: number };
  expect(row.ts).toBeGreaterThan(before);
});
