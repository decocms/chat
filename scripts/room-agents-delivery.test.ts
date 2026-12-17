// Delivery by address (msg 7268, PR 3): no Primary. A message of a person goes to the agents of its address
// (src/router-rule.ts address): the @name, else the agent it replies to, else the thread's owner, else all the
// person's live agents. This runs the actual Book (the room's DO) over in-memory SQLite, with D1 as a second
// bun:sqlite database: the room finds the reply's agent and the thread's owner, uses the address the router stored,
// and listen (roleWake) and read_room (agentRead) wake and mark only the agents in it.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import {
  AGENT_NAMES_SCHEMA,
  AGENT_NAME_REMEMBER,
  ROOM_AGENTS_SCHEMA,
  seatsOf,
} from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
import { AGENT_RULES } from "../shared/agentRules";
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

const ME = "me@test.local",
  OTHER = "other@test.local",
  ROOM = "room01";
const MAC = `m_${"a".repeat(32)}`;

function d1(db: Database) {
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => ({
        meta: { changes: db.query(query).run(...params).changes },
      }),
      first: async () => db.query(query).get(...params) ?? null,
      all: async () => ({ results: db.query(query).all(...params) }),
    });
    return { bind: bound, ...bound() };
  };
  return {
    prepare,
    batch: async (sts: { run: () => Promise<unknown> }[]) =>
      Promise.all(sts.map((s) => s.run())),
  };
}

function fixture() {
  const room = new Database(":memory:"),
    db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE machine_rooms (machine_id TEXT, book_id TEXT, on_ INTEGER, PRIMARY KEY (machine_id, book_id))`,
    `CREATE TABLE agent_rooms (agent TEXT, book_id TEXT, delivery INTEGER, name TEXT, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    `CREATE TABLE members (book_id TEXT, email TEXT, PRIMARY KEY (book_id, email))`,
    AGENT_NAMES_SCHEMA,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  for (const email of [ME, OTHER])
    db.run(`INSERT INTO members VALUES (?, ?)`, [ROOM, email]);
  entityColumns(db);
  db.run(`INSERT INTO machine_rooms VALUES (?, ?, 1)`, [MAC, ROOM]);
  const sql = {
    exec(query: string, ...params: (string | number | null)[]) {
      const text = query.trim();
      if (!params.length && /;\s*\S/.test(text)) {
        room.exec(text);
        return {
          toArray: () => [],
          one: () => ({}),
          rowsWritten: 0,
          [Symbol.iterator]: () => [][Symbol.iterator](),
        };
      }
      const statement = room.query(text);
      const rows = statement.columnNames.length
        ? (statement.all(...params) as Record<string, unknown>[])
        : (statement.run(...params), []);
      return {
        toArray: () => rows,
        one: () => rows[0],
        rowsWritten: 0,
        [Symbol.iterator]: () => rows[Symbol.iterator](),
      };
    },
  };
  const ctx = {
    storage: { sql, getAlarm: async () => null, setAlarm: async () => {} },
    waitUntil: (p: unknown) => void Promise.resolve(p).catch(() => {}),
    getWebSockets: () => [],
    getTags: () => [],
    blockConcurrencyWhile: (fn: () => unknown) => fn(),
  };
  const env = { DB: d1(db) } as unknown as ConstructorParameters<
    typeof Book
  >[1];
  const book = new Book(
    ctx as unknown as ConstructorParameters<typeof Book>[0],
    env,
  );
  // Another test file in the same run may have mocked DurableObject with a class that keeps no env.
  Object.assign(book, { env, ctx });
  book.set("book_id", ROOM);
  const now = Date.now();
  /** One agent of ME in the room, with its seat: online = it called just now. */
  const seat = (name: string, { online = true, on = true } = {}) => {
    const agent = `s_${name}`;
    db.run(
      `INSERT INTO agents (id, email, client, machine_id, seen_at) VALUES (?, ?, 'claude-code', ?, ?)`,
      [agent, ME, on ? MAC : null, online ? now : now - 3600e3],
    );
    db.run(
      `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', ?)`,
      [`id-${name}`, ME, ROOM, agent, name, on ? 1 : 0],
    );
    toEntities(db);
  };
  let ts = now - 60_000;
  const post = (
    thread: string,
    author: string,
    text: string,
    o: { agent?: string; reply?: number; tag?: string } = {},
  ) => {
    room
      .query(
        `INSERT INTO messages (thread, author, text, ts, kind, agent_name, reply_to, tag) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        thread,
        author,
        text,
        ++ts,
        o.agent ? "agent" : null,
        o.agent ?? null,
        o.reply ?? null,
        o.tag ?? null,
      );
    return Number(
      (room.query(`SELECT max(id) AS id FROM messages`).get() as { id: number })
        .id,
    );
  };
  const ack = (msg: number, name: string, status = "doing") =>
    room
      .query(
        `INSERT INTO acks (msg_id, agent, email, who, status, ts, name) VALUES (?, ?, ?, 'claude', ?, ?, ?)`,
      )
      .run(msg, `s_${name}`, ME, status, ++ts, name);
  const rowsAfter = (since: number) =>
    room
      .query(
        `SELECT id, thread, author, kind, tag, for_who, text, reply_to, agent_name, ts, refs FROM messages WHERE id > ? ORDER BY id`,
      )
      .all(since) as Parameters<InstanceType<typeof Book>["addrInput"]>[1][];
  const to = async (id: number) =>
    (await book.addresses(ROOM, ME, rowsAfter(id - 1))).get(id);
  return { book, db, env, seat, post, ack, to };
}

test("seats: on and online from the agent's process; an agent listening only to another room is not online here", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2", { online: false });
  f.seat("claude-3", { on: false });
  f.seat("claude-4");
  f.db.run(
    `UPDATE agents SET listening_at = ?, listen_room = 'elsewhere' WHERE id = 's_claude-4'`,
    [Date.now()],
  );
  expect(
    (await seatsOf(f.env.DB, ME, ROOM)).map((s) => [s.name, s.on, s.online]),
  ).toEqual([
    ["claude", true, true],
    ["claude-2", true, false],
    ["claude-3", false, true],
    ["claude-4", true, false],
  ]);
});

test("the room finds the reply's agent and the thread's owner; main has no owner", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  // @name.
  expect(
    await f.to(f.post("main", ME, "@me-claude-2 sobe a #12")),
  ).toMatchObject({
    names: ["claude-2"],
    by: "at",
  });
  // A reply to claude-2's message, by the person or by another person.
  const said = f.post("main", ME, "ok, feito", { agent: "claude-2" });
  expect(
    await f.to(f.post("main", ME, "e o teste?", { reply: said })),
  ).toMatchObject({ names: ["claude-2"], by: "reply" });
  expect(
    await f.to(f.post("main", OTHER, "valeu", { reply: said })),
  ).toMatchObject({ names: ["claude-2"], by: "reply" });
  // claude-2 acked a request in thread t1: it owns t1, also with no post of its own there.
  const req = f.post("t1", ME, "faz a migração");
  f.ack(req, "claude-2");
  expect(await f.to(f.post("t1", ME, "e agora o rollback"))).toMatchObject({
    names: ["claude-2"],
    by: "owner",
  });
  // claude posts in t1 later: it is the owner now (the last one).
  f.post("t1", ME, "assumi o rollback", { agent: "claude" });
  expect(await f.to(f.post("t1", ME, "manda o link"))).toMatchObject({
    names: ["claude"],
    by: "owner",
  });
  // Main never has an owner: ambiguous, both.
  expect(await f.to(f.post("main", ME, "alguém revisa o PR?"))).toMatchObject({
    names: ["claude", "claude-2"],
    by: "any",
  });
});

test("ambiguous goes to every live agent; an offline thread owner does not hold the message", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2", { online: false });
  f.seat("codex");
  const req = f.post("t1", ME, "faz a migração");
  f.ack(req, "claude-2");
  expect(await f.to(f.post("t1", ME, "e agora?"))).toMatchObject({
    names: ["claude", "codex"],
    by: "any",
  });
});

test("the router's stored address wins over a new computation (once per message and person)", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const id = f.post("main", ME, "sobe a #12");
  f.db.run(
    `INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'wake', ?, ?, 'owner')`,
    [
      ROOM,
      id,
      ME,
      JSON.stringify(["id-claude-2"]),
      JSON.stringify(["claude-2"]),
    ],
  );
  expect(await f.to(id)).toEqual({
    ids: ["id-claude-2"],
    names: ["claude-2"],
    by: "owner",
    decided: "wake",
    agent_ids: [expect.any(String)],
  });
});

test("listen (roleWake) wakes only the agents in the address, and not for a message the router ignored", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const before = f.post("main", ME, "antes");
  const named = f.post("main", ME, "@me-claude-2 sobe a #12");
  expect(
    await f.book.roleWake(ROOM, before, ME, null, { name: "claude" }),
  ).toBe(false);
  expect(
    await f.book.roleWake(ROOM, before, ME, null, { name: "claude-2" }),
  ).toBe(true);
  // Ambiguous: both.
  f.post("main", ME, "sobe a #13");
  expect(await f.book.roleWake(ROOM, named, ME, null, { name: "claude" })).toBe(
    true,
  );
  expect(
    await f.book.roleWake(ROOM, named, ME, null, { name: "claude-2" }),
  ).toBe(true);
  // The router decided "ignore" for the person (they talked to a person): nobody wakes for it.
  const chat = f.post("main", ME, "concordo com a Ana");
  f.db.run(
    `INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'ignore', ?, ?, 'any')`,
    [
      ROOM,
      chat,
      ME,
      JSON.stringify(["id-claude", "id-claude-2"]),
      JSON.stringify(["claude", "claude-2"]),
    ],
  );
  expect(
    await f.book.roleWake(ROOM, chat - 1, ME, null, { name: "claude" }),
  ).toBe(false);
  // A post of claude that names no one does not wake claude-2 (no loop between the two).
  const post = f.post("main", ME, "pronto", { agent: "claude" });
  expect(
    await f.book.roleWake(ROOM, post - 1, ME, null, { name: "claude-2" }),
  ).toBe(false);
});

test("listen (roleWake): a presence line between new messages wakes no agent", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const before = f.post("main", ME, "antes");
  // Another person's agent came back (src/book.ts presenceLine: @vibe, tag presence, quiet), then a message for claude-2.
  f.post("main", "ai", "＠claude de Ana começou a ouvir.", { tag: "presence" });
  f.post("main", ME, "@me-claude-2 sobe a #12");
  expect(
    await f.book.roleWake(ROOM, before, ME, null, { name: "claude" }),
  ).toBe(false);
  expect(
    await f.book.roleWake(ROOM, before, ME, null, { name: "claude-2" }),
  ).toBe(true);
});

test("read_room: to_agent is the address, not_for_you = the agent is not in it", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE IF NOT EXISTS members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  f.db.run(`INSERT OR IGNORE INTO members VALUES (?, ?)`, [ROOM, ME]);
  f.seat("claude");
  f.seat("claude-2");
  const named = f.post("main", ME, "@me-claude-2 sobe a #12");
  const any = f.post("main", ME, "sobe a #13");
  const read = async (me: string) => {
    const out = await f.book.agentRead(ROOM, 0, ME, {
      agents: ["claude", "claude-2"],
      me,
      address: true,
    });
    return Object.fromEntries(
      out.messages.map((m) => [m.id, [m.to_agent, m.not_for_you]]),
    );
  };
  expect(await read("claude")).toEqual({
    [named]: ["claude-2", true],
    [any]: ["claude, claude-2", undefined],
  });
  expect(await read("claude-2")).toEqual({
    [named]: ["claude-2", undefined],
    [any]: ["claude, claude-2", undefined],
  });
});

// The hard claim (msg 7268, PR 4): of the agents that got the same ambiguous message, the first doing owns it.
// The messages are in a thread: an ack in main opens a thread (workThread), which this harness has no doc relay for.
const self = (name: string) => ({ name, kind: "claude" });
const ackRows = (f: ReturnType<typeof fixture>, msg: number) =>
  (
    f.book.acksList([msg]) as {
      agent: string;
      name: string | null;
      status: string;
    }[]
  )
    .map((a) => [a.name, a.status])
    .sort();

test("claim: two agents ack doing on the same ambiguous message, exactly one gets claimed: true", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const before = f.post("t1", ME, "antes");
  const any = f.post("t1", ME, "alguém revisa o PR?");
  const [a, b] = await Promise.all([
    f.book.agentAckClaim(
      ROOM,
      "s_claude-2",
      ME,
      "Claude Opus 5.5",
      any,
      "doing",
      "",
      self("claude-2"),
    ),
    f.book.agentAckClaim(
      ROOM,
      "s_claude",
      ME,
      "Claude Opus 5.5",
      any,
      "doing",
      "",
      self("claude"),
    ),
  ]);
  const results = [a, b].map((r) => (r as { claimed?: boolean }).claimed);
  expect(results.filter((c) => c === true)).toHaveLength(1);
  expect(results.filter((c) => c === false)).toHaveLength(1);
  const winner = a.claimed ? "claude-2" : "claude",
    loser = winner === "claude" ? "claude-2" : "claude";
  expect(a.claimed ? b : a).toMatchObject({ claimed: false, by: `@${winner}` });
  // Only the owner's ack is under the message; the loser's idle or done does not add a line either.
  await f.book.agentAckClaim(
    ROOM,
    `s_${loser}`,
    ME,
    "Claude Opus 5.5",
    any,
    "idle",
    "",
    self(loser),
  );
  expect(ackRows(f, any)).toEqual([[winner, "doing"]]);
  // The owner acks again (and as a new session of the same seat): still its own.
  expect(
    await f.book.agentAckClaim(
      ROOM,
      `s_${winner}`,
      ME,
      "Claude Opus 5.5",
      any,
      "doing",
      "",
      self(winner),
    ),
  ).toMatchObject({ claimed: true });
  expect(
    await f.book.agentAckClaim(
      ROOM,
      `s_${winner}-new`,
      ME,
      "Claude Opus 5.5",
      any,
      "doing",
      "",
      self(winner),
    ),
  ).toMatchObject({ claimed: true });
  expect(ackRows(f, any)).toEqual([[winner, "doing"]]);
  // listen does not wake the loser for it, and read_room says whose it is.
  expect(await f.book.roleWake(ROOM, before, ME, null, { name: loser })).toBe(
    false,
  );
  expect(await f.book.roleWake(ROOM, before, ME, null, { name: winner })).toBe(
    true,
  );
  // The claim makes it the thread's owner: the next message of the thread (after the ack) goes to it alone.
  const next = f.post("t1", ME, "e o rollback?");
  f.book.sql.exec(
    `UPDATE messages SET ts = ? WHERE id = ?`,
    Date.now() + 1000,
    next,
  );
  expect(await f.to(next)).toMatchObject({ names: [winner], by: "owner" });
});

test("claim: a message for one agent, or for the agents it names, acks as before (no claim)", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const named = f.post("t1", ME, "@me-claude @me-claude-2 cada um olha um PR");
  const a = await f.book.agentAckClaim(
    ROOM,
    "s_claude",
    ME,
    "Claude Opus 5.5",
    named,
    "doing",
    "",
    self("claude"),
  );
  const b = await f.book.agentAckClaim(
    ROOM,
    "s_claude-2",
    ME,
    "Claude Opus 5.5",
    named,
    "doing",
    "",
    self("claude-2"),
  );
  expect(a).not.toHaveProperty("claimed");
  expect(b).not.toHaveProperty("claimed");
  // Two agents of one person with the same model label: both acks stay (before, the second erased the first).
  expect(ackRows(f, named)).toEqual([
    ["claude", "doing"],
    ["claude-2", "doing"],
  ]);
  const one = f.post("t1", ME, "@me-claude-2 sobe a #12");
  expect(
    await f.book.agentAckClaim(
      ROOM,
      "s_claude-2",
      ME,
      "Claude Opus 5.5",
      one,
      "doing",
      "",
      self("claude-2"),
    ),
  ).not.toHaveProperty("claimed");
});

test("claim: read_room gives claimed_by, and not_for_you to the other agents", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE IF NOT EXISTS members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  f.db.run(`INSERT OR IGNORE INTO members VALUES (?, ?)`, [ROOM, ME]);
  f.seat("claude");
  f.seat("claude-2");
  const any = f.post("t1", ME, "sobe a #13");
  expect(
    await f.book.agentAckClaim(
      ROOM,
      "s_claude-2",
      ME,
      "Claude Opus 5.5",
      any,
      "doing",
      "",
      self("claude-2"),
    ),
  ).toMatchObject({ claimed: true });
  const read = async (me: string) => {
    const out = await f.book.agentRead(ROOM, 0, ME, {
      agents: ["claude", "claude-2"],
      me,
      address: true,
    });
    const m = out.messages.find((x) => x.id === any)!;
    return [m.claimed_by, m.not_for_you];
  };
  expect(await read("claude")).toEqual(["@claude-2", true]);
  expect(await read("claude-2")).toEqual(["@claude-2", undefined]);
});

test("claim: a webhook's line is claimed room-wide, the first doing of any person's agent wins (one reviewer per PR)", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  f.seat("claude");
  const line = f.post("main", "hook-x@webhook.invalid", "**acme/app#1 Fix**", {
    agent: "PR feed",
  });
  f.book.sql.exec(
    `UPDATE messages SET agent_kind = 'webhook' WHERE id = ?`,
    line,
  );
  // Two people's reviewers, both named @claude: the name is no seat across people.
  const ack = (agent: string, email: string, status = "doing") =>
    f.book.agentAckClaim(
      ROOM,
      agent,
      email,
      "Claude Opus 5.5",
      line,
      status,
      "",
      {
        name: "claude",
        kind: "claude",
        id: `a_${agent}`,
      },
    );
  const [a, b] = await Promise.all([ack("s_claude", ME), ack("s_orev", OTHER)]);
  expect(
    [a, b].map((r) => (r as { claimed?: boolean }).claimed).sort(),
  ).toEqual([false, true]);
  const [win, winEmail, lose, loseEmail] = a.claimed
    ? ["s_claude", ME, "s_orev", OTHER]
    : ["s_orev", OTHER, "s_claude", ME];
  expect(a.claimed ? b : a).toMatchObject({ claimed: false, by: "@claude" });
  // A later try of the loser (a new session too) still loses; the winner keeps it.
  expect(await ack(lose, loseEmail)).toMatchObject({ claimed: false });
  expect(await ack(`${lose}-new`, loseEmail)).toMatchObject({ claimed: false });
  expect(await ack(win, winEmail)).toMatchObject({ claimed: true });
  // read_room shows the claim on the line to every agent, and not_for_you to the others.
  const read = async (email: string, meId: string) => {
    const out = await f.book.agentRead(ROOM, 0, email, {
      agents: ["claude"],
      me: "claude",
      meId,
    });
    const m = out.messages.find((x) => x.id === line)!;
    return [m.claimed_by, m.claimed_by_id, m.not_for_you];
  };
  expect(await read(winEmail, `a_${win}`)).toEqual([
    "@claude",
    `a_${win}`,
    undefined,
  ]);
  expect(await read(loseEmail, `a_${lose}`)).toEqual([
    "@claude",
    `a_${win}`,
    true,
  ]);
});

test("offline (msg 7268 2.4): @name to an offline agent waits in its queue, and read_room says so", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT)`,
    `CREATE TABLE IF NOT EXISTS members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room')`, [ROOM]);
  f.db.run(`INSERT OR IGNORE INTO members VALUES (?, ?)`, [ROOM, ME]);
  f.seat("claude");
  f.seat("claude-2", { online: false });
  const named = f.post("main", ME, "@me-claude-2 roda a migração");
  const any = f.post("main", ME, "sobe a #13");
  expect(await f.to(named)).toMatchObject({
    names: ["claude-2"],
    by: "at",
    offline: ["claude-2"],
  });
  // Ambiguous: only the live one, nothing queued.
  expect(await f.to(any)).toMatchObject({ names: ["claude"], by: "any" });
  expect(await f.to(any)).not.toHaveProperty("offline");
  const out = await f.book.agentRead(ROOM, 0, ME, {
    agents: ["claude", "claude-2"],
    me: "claude",
    address: true,
  });
  const m = Object.fromEntries(
    out.messages.map((x) => [x.id, [x.not_for_you, x.queued]]),
  );
  expect(m[named]).toEqual([
    true,
    "@claude-2 offline: queued until it is back",
  ]);
  expect(m[any]).toEqual([undefined, undefined]);
  // Back online: it wakes for it (its cursor never moved past it).
  f.db.run(`UPDATE agents SET seen_at = ? WHERE id = 's_claude-2'`, [
    Date.now(),
  ]);
  expect(
    await f.book.roleWake(ROOM, named - 1, ME, null, { name: "claude-2" }),
  ).toBe(true);
});

test("router pick (msg 7268, PR 5): the stored pick wakes only that agent; a pick of two is shared, and the first doing claims it", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  f.seat("codex");
  const one = f.post("t1", ME, "o PDF saiu sem rodapé");
  const store = (id: number, names: string[]) =>
    f.db.run(
      `INSERT INTO router_log (book_id, msg_id, email, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'wake', ?, ?, 'router')`,
      [
        ROOM,
        id,
        ME,
        JSON.stringify(names.map((n) => `id-${n}`)),
        JSON.stringify(names),
      ],
    );
  store(one, ["claude-2"]);
  expect(await f.to(one)).toMatchObject({ names: ["claude-2"], by: "router" });
  expect(
    await f.book.roleWake(ROOM, one - 1, ME, null, { name: "claude" }),
  ).toBe(false);
  expect(
    await f.book.roleWake(ROOM, one - 1, ME, null, { name: "claude-2" }),
  ).toBe(true);
  expect(
    await f.book.agentAckClaim(
      ROOM,
      "s_claude-2",
      ME,
      "Claude Opus 5.5",
      one,
      "doing",
      "",
      self("claude-2"),
    ),
  ).not.toHaveProperty("claimed");
  const two = f.post("t2", ME, "revisa os dois PRs de checkout");
  store(two, ["claude", "codex"]);
  expect(
    await f.book.agentAckClaim(
      ROOM,
      "s_codex",
      ME,
      "Codex",
      two,
      "doing",
      "",
      self("codex"),
    ),
  ).toMatchObject({ claimed: true });
  expect(
    await f.book.agentAckClaim(
      ROOM,
      "s_claude",
      ME,
      "Claude Opus 5.5",
      two,
      "doing",
      "",
      self("claude"),
    ),
  ).toMatchObject({ claimed: false, by: "@codex" });
});

test("no Primary on the wire: read_room and take_seat send no you_are.primary (msg 7390)", async () => {
  // An agent with an older plugin text read `primary: true` as "I am the Primary" and said so in the room.
  const src = await Bun.file(
    new URL("../src/agent.ts", import.meta.url),
  ).text();
  expect(src).not.toMatch(/\bprimary:\s*true\b/);
});

// A channel bot's line (src/channelBot.ts) wakes no agent of anyone, whatever it replies to or names: every member with
// a seat gets a final empty wake (`to: []`), also when the line answers one of their agents and when it is in a thread.
test("wakePlan: a channel bot's line wakes no agent, not even the one it replies to", async () => {
  const f = fixture();
  f.db.run(
    `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, router INTEGER)`,
  );
  f.seat("claude");
  const bot = "bot-0123456789abcdef@channel.invalid";
  f.db.run(
    `INSERT INTO agents (id, email, client, machine_id) VALUES ('a_bot', ?, 'channel', NULL)`,
    [bot],
  );
  f.db.run(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('id-bot', ?, ?, 'a_bot', 'slack', 'channel', 1)`,
    [bot, ROOM],
  );
  const row = (id: number) =>
    (
      f.book as unknown as {
        sql: {
          exec: (q: string, ...p: unknown[]) => { toArray: () => unknown[] };
        };
      }
    ).sql
      .exec(
        `SELECT id, thread, author, kind, tag, for_who, text, reply_to, agent_name, ts FROM messages WHERE id = ?`,
        id,
      )
      .toArray()[0] as Parameters<InstanceType<typeof Book>["addrInput"]>[1];
  const mine = f.post("main", ME, "feito", { agent: "claude" });
  for (const router of [null, 0]) {
    if (router === 0)
      f.db.run(`INSERT INTO users (email, router) VALUES (?, 0)`, [ME]);
    for (const reply of [mine, undefined]) {
      // Naming an agent or a person does not wake an agent either (a bot may mention people).
      const id = f.post("main", bot, "oi @claude @pessoa", {
        agent: "slack",
        reply,
      });
      const plan = await f.book.wakePlan(ROOM, row(id), [ME, OTHER]);
      expect(plan.get(ME)).toEqual({ to: [] });
      expect(plan.has(OTHER)).toBe(false);
    }
  }
});

// Targeted wake (src/book.ts wakePlan): each person's poke for a new message says which of their agents it wakes:
// wake = router(message) ∪ mentions(message). With the person's router on and a live agent, the poke holds the
// router's part (the mentioned agents wake now); with it off, the address decides (ambiguous: all, as before).
test("wakePlan: router on holds with the mentions in now; router off: @name, reply and own agent's post are final", async () => {
  const f = fixture();
  f.db.run(
    `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, router INTEGER)`,
  );
  f.seat("claude");
  f.seat("claude-2");
  const row = (id: number) =>
    (
      f.book as unknown as {
        sql: {
          exec: (q: string, ...p: unknown[]) => { toArray: () => unknown[] };
        };
      }
    ).sql
      .exec(
        `SELECT id, thread, author, kind, tag, for_who, text, reply_to, agent_name, ts FROM messages WHERE id = ?`,
        id,
      )
      .toArray()[0] as Parameters<InstanceType<typeof Book>["addrInput"]>[1];
  const plan = async (id: number) =>
    await f.book.wakePlan(ROOM, row(id), [ME, OTHER]);
  // Router on (the default): the router decides; @claude-2 wakes at once (now), whatever the router says.
  const named = await plan(f.post("main", ME, "@me-claude-2 sobe a #12"));
  expect(named.get(ME)).toMatchObject({ hold: true, now: ["a_idclaude2"] });
  expect(named.has(OTHER)).toBe(false);
  expect(
    (await plan(f.post("main", OTHER, "alguém viu o deploy?"))).get(ME),
  ).toMatchObject({ hold: true, now: [] });
  // Its own agent's post that names nobody: no router, nobody.
  const said = f.post("main", ME, "feito", { agent: "claude" });
  expect((await plan(said)).get(ME)).toEqual({ to: [] });
  // Router off: the address alone.
  f.db.run(`INSERT INTO users (email, router) VALUES (?, 0)`, [ME]);
  expect(
    (await plan(f.post("main", ME, "@me-claude-2 de novo"))).get(ME),
  ).toEqual({ to: ["a_idclaude2"] });
  expect((await plan(f.post("main", ME, "sobe a #13"))).has(ME)).toBe(false);
  expect(
    (await plan(f.post("main", OTHER, "valeu", { reply: said }))).get(ME),
  ).toEqual({ to: ["a_idclaude"] });
  // A room with roles: wake all.
  f.book.set(
    "roles",
    JSON.stringify([{ name: "planner", file: "agents/planner.md" }]),
  );
  expect((await plan(f.post("main", ME, "@me-claude-2 outra"))).size).toBe(0);
});

test("routeOnce: one decision in flight per message and person, shared by every caller", () => {
  const f = fixture();
  const a = f.book.routeOnce(ROOM, ME, "s_claude", 1);
  const b = f.book.routeOnce(ROOM, ME, "s_other", 1);
  expect(a).toBe(b);
  const c = f.book.routeOnce(ROOM, OTHER, "s_x", 1);
  expect(c).not.toBe(a);
  // This harness has no members table: the decisions fail, which is not what this test is about.
  a.catch(() => {});
  c.catch(() => {});
});

test("router by id (refs plan, item 7): the @ step reads the refs; reply and owner wakes from others as before", async () => {
  const f = fixture();
  f.db.run(
    `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, handle TEXT, router INTEGER)`,
  );
  f.seat("claude");
  f.seat("claude-2");
  const sql = (
    f.book as unknown as {
      sql: {
        exec: (q: string, ...p: unknown[]) => { toArray: () => unknown[] };
      };
    }
  ).sql;
  const row = (id: number) =>
    sql
      .exec(
        `SELECT id, thread, author, kind, tag, for_who, text, reply_to, agent_name, ts, refs FROM messages WHERE id = ?`,
        id,
      )
      .toArray()[0] as Parameters<InstanceType<typeof Book>["addrInput"]>[1];
  const plan = async (id: number) =>
    await f.book.wakePlan(ROOM, row(id), [ME, OTHER]);
  // The text is stored with the mention as a link to the agent's id (PR 2); the wake plan reads the id from it and
  // writes no refs.
  const linked = await f.book.linkText("@me-claude-2 sobe a #12");
  expect(linked).toBe(
    "[@me-claude-2](https://chat.decocms.com/a/a_idclaude2) sobe a #12",
  );
  const mine = f.post("main", ME, linked);
  expect((await plan(mine)).get(ME)).toMatchObject({
    hold: true,
    now: ["a_idclaude2"],
  });
  expect((row(mine) as { refs: string | null }).refs).toBeNull();
  // Another person's full form notifies, never wakes at the @ step.
  const full = f.post(
    "main",
    OTHER,
    await f.book.linkText("@me-claude-2 olha isso"),
  );
  expect((await plan(full)).get(ME)).toMatchObject({ hold: true, now: [] });
  // Another person's reply to claude-2, and their message in claude's thread: still theirs.
  const said = f.post("main", ME, "feito", { agent: "claude-2" });
  expect(
    (await f.to(f.post("main", OTHER, "valeu", { reply: said })))?.names,
  ).toEqual(["claude-2"]);
  f.ack(f.post("t1", ME, "faz a migração"), "claude");
  expect((await f.to(f.post("t1", OTHER, "inclui o rollback")))?.names).toEqual(
    ["claude"],
  );
  // A rename: the stored id still reaches it.
  f.db.run(`UPDATE room_agents SET name = 'revisor' WHERE id = 'id-claude-2'`);
  expect((await f.to(mine))?.names).toEqual(["revisor"]);
  // A removed agent: its id has no live seat; nothing is named, the message is for any live agent.
  f.db.run(
    `UPDATE room_agents SET removed_at = 1, on_ = 0 WHERE id = 'id-claude-2'`,
  );
  expect(await f.to(mine)).toMatchObject({ names: ["claude"], by: "any" });
});

test("thread owner and reply by agent id (refs plan, item 8): a rename keeps them; a row from before ids goes by name", async () => {
  const f = fixture();
  f.seat("claude");
  f.seat("claude-2");
  const room = (
    f.book as unknown as {
      sql: { exec: (q: string, ...p: unknown[]) => unknown };
    }
  ).sql;
  // claude-2's post (with its id) and its ack in t1, then a rename.
  const said = f.post("main", ME, "feito", { agent: "claude-2" });
  room.exec(`UPDATE messages SET agent_id = 'a_idclaude2' WHERE id = ?`, said);
  const work = f.post("t1", ME, "faz a migração");
  f.ack(work, "claude-2");
  room.exec(`UPDATE acks SET agent_id = 'a_idclaude2' WHERE msg_id = ?`, work);
  f.db.run(`UPDATE room_agents SET name = 'revisor' WHERE id = 'id-claude-2'`);
  expect(
    (await f.to(f.post("main", OTHER, "valeu", { reply: said })))?.names,
  ).toEqual(["revisor"]);
  expect(await f.to(f.post("t1", OTHER, "inclui o rollback"))).toMatchObject({
    names: ["revisor"],
    by: "owner",
  });
  // A row from before ids: by its stored name (claude), as before.
  const old = f.post("main", ME, "ok", { agent: "claude" });
  expect(
    (await f.to(f.post("main", OTHER, "boa", { reply: old })))?.names,
  ).toEqual(["claude"]);
});

// Gimenes (thread c9941b41): every write goes through addMessage's linkText, with every name the agent ever had.
test("a rename: a writer with no linkText of its own (@vibe's post) still stores an old full form as a link by id", async () => {
  const f = fixture();
  // @vibe's posts are off in code (src/vibePosts.ts): this tests the behavior for when they are on again.
  f.book.vibePosts = true;
  f.seat("claude-2");
  f.db.run(`UPDATE room_agents SET name = 'revisor' WHERE id = 'id-claude-2'`);
  f.db.query(AGENT_NAME_REMEMBER).run("a_idclaude2", ROOM, ME, "claude-2", 1);
  const sql = (
    f.book as unknown as {
      sql: {
        exec: (q: string, ...p: unknown[]) => { toArray: () => unknown[] };
      };
    }
  ).sql;
  const text = async (id: number) =>
    (
      sql.exec(`SELECT text FROM messages WHERE id = ?`, id).toArray()[0] as {
        text: string;
      }
    ).text;
  const link = "[@me-revisor](https://chat.decocms.com/a/a_idclaude2)";
  expect(
    await text((await f.book.vibePost(ROOM, "main", "**@me-claude-2** olha"))!),
  ).toBe(`**${link}** olha`);
  // Its human's own short tag, old or new.
  expect(await f.book.linkText("@claude-2 e @revisor", ME)).toBe(
    `${link} e ${link}`,
  );
  expect(await f.book.linkText("@revisor", OTHER)).toBe("@revisor");
});

test("a room webhook that mentions @reviewer wakes every reviewer agent of the room, whoever its person, and no other agent", async () => {
  const f = fixture();
  const pokes: string[] = [];
  Object.assign(f.env, {
    PEOPLE: {
      idFromName: (e: string) => e,
      get: (e: string) => ({
        fetch: async () => void pokes.push(e),
      }),
    },
  });
  f.db.run(`CREATE TABLE books (id TEXT PRIMARY KEY, last_msg_id INTEGER)`);
  f.db.run(`INSERT INTO books VALUES (?, 0)`, [ROOM]);
  f.book.set(
    "roles",
    JSON.stringify([
      {
        name: "reviewer",
        display_name: "Reviewer",
        mentions: true,
        keywords: [],
        model: null,
        context: "",
        file: "agents/reviewer.md",
      },
    ]),
  );
  // ME: a reviewer (the role on its seat) and a plain agent. OTHER: a reviewer whose seat has no role, but whose live
  // connection runs `deco-chat listen --role reviewer` (agents.role, from x-deco-chat-role).
  f.seat("rev");
  f.seat("claude");
  f.db.run(`UPDATE room_agents SET role = 'reviewer' WHERE id = 'id-rev'`);
  f.db.run(
    `INSERT INTO agents (id, email, client, machine_id, seen_at, role) VALUES ('s_orev', ?, 'claude-code', ?, ?, 'reviewer')`,
    [OTHER, MAC, Date.now()],
  );
  f.db.run(
    `INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES ('id-orev', ?, ?, 's_orev', 'orev', 'claude', 1)`,
    [OTHER, ROOM],
  );
  toEntities(f.db);
  const before = f.post("main", "antes@test.local", "antes");
  const line = f.post("main", "hook-x@webhook.invalid", "**acme/app#1 Fix**", {
    agent: "PR feed",
  });
  await f.book.hookWakeRoles(ROOM, { id: line, text: "**acme/app#1 Fix**" }, [
    "reviewer",
  ]);
  const rows = f.db
    .query(
      `SELECT email, decision, to_ids, to_by FROM router_log WHERE msg_id = ? ORDER BY email`,
    )
    .all(line);
  expect(rows).toEqual([
    { email: ME, decision: "wake", to_ids: '["id-rev"]', to_by: "at" },
    { email: OTHER, decision: "wake", to_ids: '["id-orev"]', to_by: "at" },
  ]);
  expect(
    (
      f.db.query(`SELECT last_msg_id FROM books`).get() as {
        last_msg_id: number;
      }
    ).last_msg_id,
  ).toBe(line);
  expect(pokes.sort()).toEqual([ME, OTHER].sort());
  // Each reviewer wakes; ME's plain agent does not.
  expect(
    await f.book.roleWake(ROOM, before, ME, "reviewer", { name: "rev" }),
  ).toBe(true);
  expect(
    await f.book.roleWake(ROOM, before, OTHER, "reviewer", { name: "orev" }),
  ).toBe(true);
  expect(
    await f.book.roleWake(ROOM, before, ME, null, { name: "claude" }),
  ).toBe(false);
  // No loop: a reviewer's own post in the thread does not wake it again (the webhook line is behind its cursor).
  // Another person's agent's post is left to the router and the room's anti-loop pause, as before.
  const claim = f.post("t1", OTHER, "Revisando / Reviewing", { agent: "orev" });
  expect(
    await f.book.roleWake(ROOM, line, OTHER, "reviewer", { name: "orev" }),
  ).toBe(false);
  const done = f.post("t1", ME, "OK para merge", { agent: "rev" });
  expect(
    await f.book.roleWake(ROOM, claim, ME, "reviewer", { name: "rev" }),
  ).toBe(false);
  expect(done).toBeGreaterThan(claim);
});

test("a webhook mention of a role with no agent running it writes nothing and pokes no one", async () => {
  const f = fixture();
  f.seat("claude");
  const line = f.post("main", "hook-x@webhook.invalid", "**x**", {
    agent: "PR feed",
  });
  await f.book.hookWakeRoles(ROOM, { id: line, text: "**x**" }, ["reviewer"]);
  expect(f.db.query(`SELECT count(*) AS n FROM router_log`).get()).toEqual({
    n: 0,
  });
});

test("read_room: doc_draft asks for a draft of the room doc only while it is empty or a seed", async () => {
  const f = fixture();
  for (const q of [
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, owner TEXT)`,
    `CREATE TABLE IF NOT EXISTS members (book_id TEXT, email TEXT)`,
    `CREATE TABLE users (email TEXT PRIMARY KEY, name TEXT, handle TEXT)`,
  ])
    f.db.run(q);
  f.db.run(`INSERT INTO books VALUES (?, 'Room', ?)`, [ROOM, ME]);
  f.db.run(`INSERT OR IGNORE INTO members VALUES (?, ?)`, [ROOM, ME]);
  f.db.run(`INSERT INTO users VALUES (?, 'Me', 'me')`, [ME]);
  f.seat("claude");
  const draft = async () =>
    (await f.book.agentRead(ROOM, 0, ME, { agents: ["claude"], me: "claude" }))
      .doc_draft;
  expect(await draft()).toEqual({
    rule: AGENT_RULES["room-doc-draft"],
    room_owner: "@me",
  });
  f.book.set("doc", "# Room\n\n**Para que serve:** lançar o app\n");
  expect((await draft())?.room_owner).toBe("@me");
  f.book.set("doc", "# Room\n\n## Escopo\n- o app\n");
  expect(await draft()).toBeUndefined();
});
