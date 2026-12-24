// The way a new session gets its person's first agent of a room, through the MCP handler on the real schema (src/agent.ts
// handleAgentMcp): read_room makes nothing and says to go on to listen; listen (wait_for_messages) makes the agent, only
// for a session of the CLI (src/agentEntity.ts canAdopt).
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { createHash } from "node:crypto";

mock.module("cloudflare:workers", () => ({
  DurableObject: class {},
  WorkerEntrypoint: class {},
  WorkflowEntrypoint: class {},
  env: {},
}));
// A build output that only the page of the MCP app needs.
mock.module("../dist-mcp/index.html", () => ({ default: "" }));
const { handleAgentMcp } = await import("../src/agent");
const { ensureSchema } = await import("../src/index");

const ANA = "ana@example.com",
  ROOM = "aaaaaaaaaaaa";

/** A D1 shim on bun:sqlite. */
function d1(raw: Database) {
  const stmt = (sql: string, args: unknown[] = []) => {
    const all = () => raw.query(sql).all(...(args as string[]));
    return {
      bind: (...a: unknown[]) => stmt(sql, a),
      first: async () => all()[0] ?? null,
      all: async () => ({ results: all(), meta: { changes: 0 } }),
      run: async () => ({ results: [], meta: { changes: raw.query(sql).run(...(args as string[])).changes } }),
    };
  };
  return {
    prepare: (sql: string) => stmt(sql),
    batch: async (all: ReturnType<typeof stmt>[]) => {
      const out = [];
      for (const s of all) out.push(await s.run());
      return out;
    },
  };
}

// The schema is made once per isolate: each test starts from a copy.
const made = new Database(":memory:");
await ensureSchema(d1(made) as never);
const EMPTY = made.serialize();

function world() {
  const raw = Database.deserialize(EMPTY);
  const DB = d1(raw);
  raw.run(`INSERT INTO users (email, handle, created_at) VALUES (?, 'ana', 1)`, [ANA]);
  raw.run(`INSERT INTO books (id, title, owner, created_at, updated_at) VALUES (?, 'Room', ?, 1, 1)`, [ROOM, ANA]);
  raw.run(`INSERT INTO members (book_id, email) VALUES (?, ?)`, [ROOM, ANA]);
  // The person answered no question (Book.answerTo).
  const stub = new Proxy({}, { get: (_, k) => (k === "then" ? undefined : async () => (k === "fetch" ? Response.json({}) : k === "answerTo" ? null : [])) });
  const space = { idFromName: (n: string) => n, get: () => stub };
  const env = { DB, BOOK: space, PEOPLE: space, MCP_LIMIT: { limit: async () => ({ success: true }) } };
  const call = async (sid: string, name: string, args: object, headers: Record<string, string>) => {
    const pending: Promise<unknown>[] = [];
    const res = await handleAgentMcp(
      new Request("https://chat.example/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", "mcp-session-id": sid, ...headers },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
      }),
      env as never,
      { waitUntil: (p: Promise<unknown>) => void pending.push(p.catch(() => {})) } as never,
      { email: ANA, client: "Claude Code" },
    );
    await Promise.all(pending);
    const body = (await res.json()) as { result: { content: { text: string }[] } };
    return JSON.parse(body.result.content[0]!.text);
  };
  const seats = () => raw.query(`SELECT name, on_, removed_at IS NOT NULL AS removed FROM room_agents WHERE book_id = ?`).all(ROOM);
  return { raw, call, seats };
}

/** A Claude Code session as the CLI sends it: its connection id is the hash of its raw id. */
const cli = (raw: string) => ({
  sid: `s_${createHash("sha256").update(`claude-code:${raw}`).digest("hex").slice(0, 32)}`,
  headers: { "x-deco-chat-session": raw, "x-deco-chat-machine": `m_${"1".repeat(32)}`, "x-deco-chat-folder": "f".repeat(32), "x-deco-chat-cli": "99.0.0" } as Record<string, string>,
});
/** An OpenCode session, on the same computer and login. */
const opencode = (raw: string, header = `opencode:${raw}`) => {
  const c = cli(raw);
  return {
    sid: `s_${createHash("sha256").update(`opencode:${raw}`).digest("hex").slice(0, 32)}`,
    headers: { ...c.headers, "x-deco-chat-session": header },
  };
};
const listen = { room_id: ROOM, timeout_seconds: 0 };

test("read_room makes no agent and sends a new session on to listen, which makes it", async () => {
  const { call, seats } = world();
  const { sid, headers } = cli("session-read-first");
  const read = await call(sid, "read_room", { room_id: ROOM }, headers);
  expect(read.off).toBe(true);
  expect(read.next).toContain(`deco-chat listen --room ${ROOM}`);
  expect(seats()).toEqual([]);
  const out = await call(sid, "wait_for_messages", listen, headers);
  expect(out.unlinked).toBeUndefined();
  expect(out.agent_id).toMatch(/^a_/);
  expect(seats()).toEqual([{ name: "claude", on_: 1, removed: 0 }]);
});

test("listen as the first call makes the agent", async () => {
  const { call, seats } = world();
  const { sid, headers } = cli("session-listen-first");
  expect((await call(sid, "wait_for_messages", listen, headers)).agent_id).toMatch(/^a_/);
  expect(seats()).toHaveLength(1);
});

test("an MCP client that is not a CLI session gets no agent, and is not sent to listen", async () => {
  const { call, seats } = world();
  // No session header, then one that does not hash to this connection.
  for (const [sid, headers] of [
    [`s_${"a".repeat(32)}`, {}],
    [`s_${"b".repeat(32)}`, { "x-deco-chat-session": "not-this-session" }],
  ] as const) {
    expect((await call(sid, "read_room", { room_id: ROOM }, headers)).next).toStartWith("Do not act on this room");
    expect((await call(sid, "wait_for_messages", listen, headers)).unlinked).toBe(true);
  }
  expect(seats()).toEqual([]);
});

test("a new session does not bring back an agent that its person removed", async () => {
  const { raw, call, seats } = world();
  const first = cli("session-first-one");
  await call(first.sid, "wait_for_messages", listen, first.headers);
  raw.run(`UPDATE agents SET state = 'removed', book_id = ? WHERE id LIKE 'a!_%' ESCAPE '!'`, [ROOM]);
  raw.run(`UPDATE room_agents SET removed_at = 1, on_ = 0`);
  const next = cli("session-next-one");
  expect((await call(next.sid, "read_room", { room_id: ROOM }, next.headers)).next).toStartWith("Do not act on this room");
  const out = await call(next.sid, "wait_for_messages", listen, next.headers);
  expect(out.unlinked).toBe(true);
  expect(out.error).toContain("removed their agent here");
  expect(out.error).not.toContain("start a new session");
  // The CLI prints the first 400 characters.
  expect(out.error.length).toBeLessThanOrEqual(400);
  expect(seats()).toEqual([{ name: "claude", on_: 0, removed: 1 }]);
});

test("an OpenCode in the folder of a @claude becomes @opencode, and each one keeps its agent", async () => {
  const { raw, call, seats } = world();
  const cc = cli("session-of-claude"),
    oc = opencode("ses_0123456789ab");
  const claude = await call(cc.sid, "wait_for_messages", listen, cc.headers);
  const read = await call(oc.sid, "read_room", { room_id: ROOM }, oc.headers);
  expect(read.next).toContain(`deco-chat listen --room ${ROOM}`);
  const open = await call(oc.sid, "wait_for_messages", listen, oc.headers);
  expect(open.agent_id).toMatch(/^a_/);
  expect(open.agent_id).not.toBe(claude.agent_id);
  expect(seats()).toEqual([
    { name: "claude", on_: 1, removed: 0 },
    { name: "opencode", on_: 1, removed: 0 },
  ]);
  expect((await call(cc.sid, "wait_for_messages", listen, cc.headers)).agent_id).toBe(claude.agent_id);
  expect((await call(oc.sid, "wait_for_messages", listen, oc.headers)).agent_id).toBe(open.agent_id);
  // The runner resumes the session by its own id, with no prefix.
  expect(raw.query(`SELECT kind, claude_session_id AS session FROM agents WHERE id = ?`).get(open.agent_id)).toEqual({ kind: "opencode", session: "ses_0123456789ab" });
});

test("an OpenCode subagent does not become an agent and does not move the main session's", async () => {
  const { call, seats } = world();
  const main = opencode("ses_main_0000000"),
    child = opencode("ses_child_000000");
  const mine = await call(main.sid, "wait_for_messages", listen, main.headers);
  // As the CLI sends a subagent: with no folder.
  const { "x-deco-chat-folder": _, ...rest } = child.headers;
  const out = await call(child.sid, "wait_for_messages", listen, { ...rest, "x-deco-chat-delegate": "1" });
  expect(out.unlinked).toBe(true);
  expect(out.agent_id).toBeUndefined();
  expect(seats()).toHaveLength(1);
  expect((await call(main.sid, "wait_for_messages", listen, main.headers)).agent_id).toBe(mine.agent_id);
});

test("an OpenCode header that is not this session's is not believed", async () => {
  const { call, seats } = world();
  const { sid, headers } = opencode("ses_0123456789ab", "opencode:ses_of_another");
  expect((await call(sid, "wait_for_messages", listen, headers)).unlinked).toBe(true);
  expect(seats()).toEqual([]);
});

test("a menu of the terminal waits for its person, also with Aprovar tudo on (the default)", async () => {
  const { call } = world();
  const { sid, headers } = opencode("ses_0123456789ab");
  await call(sid, "wait_for_messages", listen, headers);
  const wait = { room_id: ROOM, message_id: 1, timeout_seconds: 1 };
  expect((await call(sid, "permission_wait", wait, headers)).auto).toBe(true);
  expect(await call(sid, "permission_wait", { ...wait, question: true }, headers)).toEqual({ decision: null });
});
