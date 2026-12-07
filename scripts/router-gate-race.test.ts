// The router's gate (src/router.ts gate) with several listeners of the same person deciding one message at once: only one
// writes the router_log row, and every listener applies that row. Room c99655054626, msg 470: "@bugmachine ..." was
// decided "wake" for bugmachine by another listener of the person, and bugmachine's listener, which lost the insert,
// moved its cursor past the message without waking. D1 here is bun:sqlite; the room's DO is a stub.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { entityColumns, toEntities } from "./agentEntityFixture";
mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  env: {},
}));
const { gate, decideMessage } = await import("../src/router");

const ME = "me@test.local",
  ROOM = "c99655054626",
  MAC = `m_${"a".repeat(32)}`,
  MSG = 470;
const AGENTS = ["bugmachine", "claude", "codex"];

type Hooks = { beforeCheck?: () => Promise<void>; beforeInsert?: () => Promise<void> };

/** D1 over bun:sqlite, with hooks on the router_log check (the first read of a message's row) and on its insert. */
function d1(db: Database, hooks: Hooks) {
  let checked = false;
  const prepare = (query: string) => {
    const bound = (...params: (string | number | null)[]) => ({
      run: async () => {
        if (query.includes("INSERT INTO router_log")) await hooks.beforeInsert?.();
        return { meta: { changes: db.query(query).run(...params).changes } };
      },
      first: async () => {
        if (query.includes("FROM router_log") && !checked) {
          checked = true;
          await hooks.beforeCheck?.();
        }
        return db.query(query).get(...params) ?? null;
      },
      all: async () => ({ results: db.query(query).all(...params) }),
    });
    return { bind: bound, ...bound() };
  };
  return { prepare, batch: async (sts: { run: () => Promise<unknown> }[]) => Promise.all(sts.map((s) => s.run())) };
}

function fixture(over: Record<string, unknown> = {}) {
  const db = new Database(":memory:");
  for (const q of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, role TEXT, machine_id TEXT, persona_id TEXT, listening_at INTEGER, listen_room TEXT, seen_at INTEGER)`,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER)`,
    `CREATE TABLE sandboxes (email TEXT, book_id TEXT, name TEXT)`,
    `CREATE TABLE agent_reads (agent TEXT, book_id TEXT, last_id INTEGER, PRIMARY KEY (agent, book_id))`,
    `CREATE TABLE router_log (book_id TEXT, msg_id INTEGER, email TEXT, arm TEXT, decision TEXT, why TEXT, source TEXT, reply_id INTEGER, ms INTEGER, cost REAL, text TEXT, ts INTEGER, to_ids TEXT, to_names TEXT, to_by TEXT, PRIMARY KEY (book_id, msg_id, email))`,
    ...ROOM_AGENTS_SCHEMA,
  ])
    db.run(q);
  entityColumns(db);
  for (const name of AGENTS) {
    db.run(`INSERT INTO agents (id, email, client, machine_id, seen_at) VALUES (?, ?, 'claude-code', ?, ?)`, [`s_${name}`, ME, MAC, Date.now()]);
    db.run(`INSERT INTO room_agents (id, email, book_id, agent_id, name, kind, on_) VALUES (?, ?, ?, ?, ?, 'claude', 1)`, [`id-${name}`, ME, ROOM, `s_${name}`, name]);
    db.run(`INSERT INTO agent_reads VALUES (?, ?, ?)`, [`s_${name}`, ROOM, MSG - 1]);
  }
  toEntities(db);
  const acks: string[] = [];
  const posts: string[] = [];
  // The person's own message calling one of their agents by name: a fixed rule ("wake"), no model.
  const message = {
    id: MSG,
    thread: "main",
    author: ME,
    from: "me",
    agent: null,
    // Its full form (the only way to @-name an agent; no users.handle = the email's local part, "me").
    text: "@me-bugmachine olha o teste que quebrou",
    mentions_you: false,
    addr: { from: "human", at: ["me-bugmachine"], reply_agent: null, thread_owner: null, owner: "me" },
    ...over,
  };
  const stub = {
    routerInput: async () => ({ name: "room", memory: "", messages: [message] }),
    agentAck: async (_b: string, agent: string) => void acks.push(agent),
    agentPost: async (_b: string, _e: string, text: string) => (posts.push(text), { ok: true, id: 1 }),
  };
  // routeOnce: the room's DO runs the decision (src/book.ts). Here each listener's stub decides on its own, as two Book
  // instances would (an eviction mid-decision): router_log's insert still keeps one decision.
  const env = (hooks: Hooks) => {
    const e = { DB: d1(db, hooks), BOOK: { idFromName: (id: string) => id, get: () => room } } as unknown as Parameters<typeof gate>[0];
    const room = { ...stub, agentWork: async () => ({}), routeOnce: (b: string, email: string, agent: string, id: number, rulesOnly?: boolean) => decideMessage(e, room as never, { email, agent }, b, id, rulesOnly) };
    return e;
  };
  const listen = async (name: string, hooks: Hooks = {}) => (await gate(env(hooks), { email: ME, agent: `s_${name}` }, ROOM)).wake;
  return { db, acks, posts, listen };
}

/** Every listener reads "no row" first, then they insert in `order`: the first one wins. */
async function race(order: string[]) {
  const f = fixture();
  let arrived = 0,
    allChecked!: () => void;
  const checked = new Promise<void>((r) => (allChecked = r));
  const turns = new Map(order.map((name) => [name, Promise.withResolvers<void>()]));
  const hooks = (name: string): Hooks => ({
    beforeCheck: async () => {
      if (++arrived === order.length) allChecked();
      await checked;
    },
    beforeInsert: async () => {
      await turns.get(name)!.promise;
      // The next listener inserts only after this one's insert ran.
      queueMicrotask(() => turns.get(order[order.indexOf(name) + 1] ?? "")?.resolve());
    },
  });
  const pending = AGENTS.map((name) => f.listen(name, hooks(name)));
  turns.get(order[0])!.resolve();
  const woke = await Promise.all(pending);
  return { f, woke: Object.fromEntries(AGENTS.map((name, i) => [name, woke[i]])) };
}

for (const winner of AGENTS)
  test(`the addressed agent wakes whichever listener writes the decision (${winner} wins)`, async () => {
    const { f, woke } = await race([winner, ...AGENTS.filter((a) => a !== winner)]);
    expect(woke).toEqual({ bugmachine: true, claude: false, codex: false });
    const rows = f.db.query(`SELECT decision, to_names FROM router_log`).all();
    expect(rows).toEqual([{ decision: "wake", to_names: JSON.stringify(["bugmachine"]) }]);
  });

test("a listener that loses to an answer from memory or an ignore does not wake, post or ack", async () => {
  for (const decision of ["answer", "ignore"]) {
    const f = fixture();
    // Another listener of the person decided between this one's check and its insert.
    const woke = await f.listen("bugmachine", {
      beforeInsert: async () =>
        void f.db.run(`INSERT INTO router_log (book_id, msg_id, email, arm, decision, to_ids, to_names, to_by) VALUES (?, ?, ?, 'jev', ?, ?, ?, 'at')`, [
          ROOM,
          MSG,
          ME,
          decision,
          JSON.stringify(["id-bugmachine"]),
          JSON.stringify(["bugmachine"]),
        ]),
    });
    expect(woke).toBe(false);
    expect(f.acks).toEqual([]);
    expect(f.posts).toEqual([]);
  }
});

test("one agent's post that @names another agent of the same person wakes that agent only, never its author", async () => {
  const f = fixture({
    agent: true,
    text: "@me-bugmachine roda o teste",
    addr: { from: "own_agent", at: ["me-bugmachine"], reply_agent: null, thread_owner: null, agent_name: "claude", owner: "me" },
  });
  expect(await f.listen("bugmachine")).toBe(true);
  expect(await f.listen("claude")).toBe(false);
  expect(await f.listen("codex")).toBe(false);
  // The rule decides it, as for the person's own message (Gimenes #9195): no model.
  expect(f.db.query(`SELECT arm, decision, to_names FROM router_log`).all()).toEqual([
    { arm: "rule", decision: "wake", to_names: JSON.stringify(["bugmachine"]) },
  ]);
  // Its own post naming itself does not wake it either.
  const self = fixture({ agent: true, text: "@me-claude done", addr: { from: "own_agent", at: ["me-claude"], reply_agent: null, thread_owner: null, agent_name: "claude", owner: "me" } });
  expect(await self.listen("claude")).toBe(false);
});

const ownAgent = (o: Record<string, unknown> = {}) => ({
  agent: true,
  text: "pronto, subi o PR",
  addr: { from: "own_agent", at: [], reply_agent: null, thread_owner: null, agent_name: "claude", owner: "me", ...o },
});

test("one agent's reply to another agent of the same person wakes that agent; a reply to itself wakes none", async () => {
  const f = fixture(ownAgent({ reply_agent: "bugmachine" }));
  expect(await f.listen("bugmachine")).toBe(true);
  expect(await f.listen("claude")).toBe(false);
  expect(await f.listen("codex")).toBe(false);
  const self = fixture(ownAgent({ reply_agent: "claude" }));
  for (const name of AGENTS) expect(await self.listen(name)).toBe(false);
});

test("one agent's post that names and answers no agent wakes none, with no model and no row", async () => {
  const f = fixture(ownAgent({ thread_owner: "bugmachine" }));
  for (const name of AGENTS) expect(await f.listen(name)).toBe(false);
  expect(f.db.query(`SELECT 1 FROM router_log`).all()).toEqual([]);
});

test("the 5th agent post in a row wakes no agent, and the router says why", async () => {
  const f = fixture({ ...ownAgent({ at: ["me-bugmachine"] }), text: "@me-bugmachine roda o teste", agents_before: 4 });
  for (const name of AGENTS) expect(await f.listen(name)).toBe(false);
  expect(f.db.query(`SELECT arm, decision, why FROM router_log`).all()).toEqual([
    { arm: "rule", decision: "ignore", why: "5 mensagens seguidas de agents; espera uma pessoa" },
  ]);
  // The 4th still wakes the agent it names.
  const fourth = fixture({ ...ownAgent({ at: ["me-bugmachine"] }), text: "@me-bugmachine roda o teste", agents_before: 3 });
  expect(await fourth.listen("bugmachine")).toBe(true);
});
