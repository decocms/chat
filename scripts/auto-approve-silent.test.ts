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

// On by default (Gimenes, Dec 2026): users.auto_approve is NULL until the person touches the switch, and turning it
// off stores 0 (src/services.ts setAutoApprove). The `post` tool, permission_wait and /api/me all read it with
// autoApproveOn, over the same SELECT as src/agent.ts.
const { autoApproveOn } = await import("../src/privateAsk");
test("Aprovar tudo by default: NULL (never touched) and no row are on, 1 is on, an explicit 0 is off", async () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE users (email TEXT PRIMARY KEY, auto_approve INTEGER)`);
  db.query(`INSERT INTO users (email, auto_approve) VALUES (?, ?), (?, ?), (?, ?)`).run("new@x.test", null, "on@x.test", 1, "off@x.test", 0);
  const read = (e: string) => autoApproveOn((db.query(`SELECT auto_approve FROM users WHERE email = ?`).get(e) as { auto_approve: number | null } | null)?.auto_approve);
  expect(read("new@x.test")).toBe(true);
  expect(read("on@x.test")).toBe(true);
  expect(read("off@x.test")).toBe(false);
  expect(read("missing@x.test")).toBe(true);
  for (const [e, silent] of [["new@x.test", true], ["off@x.test", false]] as const) {
    const s = sender(async () => ({ ok: true, auto_approved: true }));
    await sendAsk(true, async () => read(e), s.send);
    expect(s.calls).toEqual([silent]);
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

// "Aprovar sempre" (shared/approveRules.ts): a rule of this person in this room approves the asks of their own agents
// that the hook posts with a matching `permission`, the same silent way as "Aprovar tudo".
const NAVIGATE = "mcp__claude-in-chrome__navigate";
const askWith = (f: ReturnType<typeof fixture>, permission: { tool: string; hosts: string[] }, by = email) =>
  f.book.agentPost(room, by, `⏸ Seu Claude pede permissão: **${permission.tool}**\n\`url: x\``, "main", [], "Claude", false, false, undefined, { options: ["Aprovar", "Negar"], multi: false }, undefined, "agent-1", undefined, undefined, undefined, false, false, undefined, undefined, undefined, permission);
const rulesOf = (f: ReturnType<typeof fixture>, who = email) => f.book.approveRulesFor(who);

test("a matching rule approves the ask silently, and counts it", async () => {
  const f = fixture();
  expect(f.book.approveRuleSet(email, { tool: NAVIGATE, host: "Studio.Example.com" }, true)).toBeUndefined();
  const posted = await askWith(f, { tool: NAVIGATE, hosts: ["studio.example.com"] });
  await f.settle();
  expect(posted).toEqual({ ok: true, id: AUTO_APPROVED_ID, auto_approved: true, by_rule: true });
  expect(f.stored()).toEqual([]);
  expect(f.notified).toEqual([]);
  expect(f.waits()).toEqual([]);
  expect(rulesOf(f)).toEqual([{ tool: NAVIGATE, host: "studio.example.com", hits: 1, last_at: expect.any(Number) }]);
});

test("an ask the rules do not match goes out as usual, with its target for Aprovar sempre", async () => {
  const f = fixture();
  f.book.approveRuleSet(email, { tool: NAVIGATE, host: "studio.example.com" }, true);
  for (const permission of [
    { tool: NAVIGATE, hosts: ["other.example.com"] },
    { tool: NAVIGATE, hosts: [] },
    { tool: "mcp__claude-in-chrome__computer", hosts: ["studio.example.com"] },
  ]) {
    const posted = await askWith(f, permission);
    expect(posted).not.toHaveProperty("auto_approved");
  }
  await f.settle();
  expect(f.notified.length).toBeGreaterThan(0);
  const [first] = f.pushes();
  expect(JSON.parse(first.choices!)).toEqual({
    options: ["Aprovar", "Negar"],
    multi: false,
    target: { tool: NAVIGATE, hosts: ["other.example.com"] },
  });
  expect(rulesOf(f)[0]!.hits).toBe(0);
});

test("a rule of another member never approves someone else's agent", async () => {
  const f = fixture();
  f.book.approveRuleSet("other@example.test", { tool: NAVIGATE }, true);
  const posted = await askWith(f, { tool: NAVIGATE, hosts: [] });
  expect(posted).not.toHaveProperty("auto_approved");
  // And each person sees only their own rules.
  expect(rulesOf(f)).toEqual([]);
  expect(rulesOf(f, "other@example.test")).toEqual([{ tool: NAVIGATE, hits: 0, last_at: null }]);
});

test("an ask from an older hook (no permission) is never approved by a rule", async () => {
  const f = fixture();
  f.book.approveRuleSet(email, { tool: "Read" }, true);
  const posted = await ask(f, "⏸ Seu Claude pede permissão: **Read**\n`a.txt`", false);
  expect(posted).not.toHaveProperty("auto_approved");
});

test("invalid rules are refused; a rule is removed; the list is capped", async () => {
  const f = fixture();
  for (const tool of ["*", "Bash", "mcp__*", "Web*"])
    expect(f.book.approveRuleSet(email, { tool }, true)).toBeDefined();
  expect(f.book.approveRuleSet(email, { tool: "WebFetch", host: "*.com" }, true)).toBeDefined();
  expect(rulesOf(f)).toEqual([]);
  // Bash with a rule of every shape stays asked.
  expect(await askWith(f, { tool: "Bash", hosts: [] })).not.toHaveProperty("auto_approved");
  f.book.approveRuleSet(email, { tool: "WebFetch" }, true);
  f.book.approveRuleSet(email, { tool: "WebFetch" }, true);
  expect(rulesOf(f)).toHaveLength(1);
  f.book.approveRuleSet(email, { tool: "WebFetch" }, false);
  expect(rulesOf(f)).toEqual([]);
  for (let i = 0; i < 50; i++) f.book.approveRuleSet(email, { tool: `mcp__s${i}__*` }, true);
  expect(f.book.approveRuleSet(email, { tool: "WebFetch" }, true)).toBeDefined();
  expect(rulesOf(f)).toHaveLength(50);
});

// tools/call refuses an argument that the tool's schema does not name (src/agent.ts unknownArguments, the check that
// tools/call runs before the tool). The hook posts through `deco-chat call post` (the same path) with `permission`:
// refused, the ask fell back to its tool-name-only form and no rule ever matched (Studio screens run, PR 1130).
test("tools/call takes the hook's post with permission, and still refuses a misnamed argument", async () => {
  const { unknownArguments, TOOLS } = await import("../src/agent");
  const hookPost = {
    room_id: room,
    text: PERMISSION,
    choices: ["Aprovar", "Negar"],
    permission: { tool: NAVIGATE, hosts: ["studio.example.com"] },
  };
  expect(unknownArguments("post", hookPost)).toBeNull();
  expect(unknownArguments("post", { ...hookPost, permision: {} })).toStartWith("unknown argument permision for post");
  const schema = TOOLS.find((t) => t.name === "post")!.inputSchema.properties as Record<string, { description?: string }>;
  expect(schema.permission?.description).toContain("Only the plugin's permission hook");
});

test("ask.dismiss (the x or Esc on the request): only its person closes it, as dismissed, and it stays closed", async () => {
  const f = fixture();
  const posted = await ask(f, PERMISSION, false);
  await f.settle();
  const id = (posted as { id: number }).id;
  expect(f.book.closeAsk(room, id, "other@example.test", "dismissed")).toEqual({ ok: false });
  expect(f.book.closeAsk(room, id, email, "dismissed")).toEqual({ ok: true });
  const row = f.book.sql.exec(`SELECT choices FROM messages WHERE id = ?`, id).toArray()[0] as { choices: string };
  expect(JSON.parse(row.choices).closed).toBe("dismissed");
  // A later close from the hook (it timed out) keeps the person's dismiss.
  expect(f.book.closeAsk(room, id, email)).toEqual({ ok: true });
  const again = f.book.sql.exec(`SELECT choices FROM messages WHERE id = ?`, id).toArray()[0] as { choices: string };
  expect(JSON.parse(again.choices).closed).toBe("dismissed");
});
