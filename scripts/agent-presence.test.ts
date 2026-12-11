// Down detection (src/agentPresence.ts, owner decision 4): a machine's agents are down when its hub socket closed, or
// when the socket's last ping auto-response is older than DOWN_AFTER; the hub's list of live sessions ends an agent
// that it leaves out and that did not call within REPORT_GRACE, and the hub's exit report ends an agent whose Claude it
// saw exit. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, mock, test } from "bun:test";
import { applyExitedSessions, applyLiveSessions, expireRoomListeners, DOWN_AFTER, HUB_PING, machineDown, markMachineDown, REPORT_GRACE } from "../src/agentPresence";
import { SESSION_FRESH } from "../src/agentEntity";
import { AGENT_ENTITY_ALTERS, AGENT_LISTEN_SCHEMA } from "../src/agentEntity";
import { GONE_AFTER } from "../shared/presenceLine";

// src/person.ts (markListening) imports the Workers runtime.
mock.module("cloudflare:workers", () => ({ DurableObject: class {}, WorkerEntrypoint: class {}, env: {} }));
const { LISTEN_FRESH, markListening } = await import("../src/person");

const ME = "me@test.local",
  MAC = `m_${"a".repeat(32)}`,
  PC = `m_${"b".repeat(32)}`;
const S1 = `s_${"1".repeat(32)}`,
  S2 = `s_${"2".repeat(32)}`;

function world() {
  const sqlite = new Database(":memory:");
  sqlite.run(`CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, machine_id TEXT, created_at INTEGER)`);
  for (const q of AGENT_ENTITY_ALTERS) sqlite.run(q);
  sqlite.run(AGENT_LISTEN_SCHEMA);
  sqlite.run("ALTER TABLE agents ADD COLUMN listen_room TEXT");
  sqlite.run("ALTER TABLE agents ADD COLUMN listening_at INTEGER");
  sqlite.run("ALTER TABLE agents ADD COLUMN seen_at INTEGER");
  sqlite.run(`CREATE TABLE events (id INTEGER PRIMARY KEY, name TEXT NOT NULL, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER NOT NULL)`);
  const ins = `INSERT INTO agents (id, email, machine_id, conn_id, state) VALUES (?, ?, ?, ?, ?)`;
  sqlite.run(ins, ["a_1", ME, MAC, S1, "live"]);
  sqlite.run(ins, ["a_2", ME, MAC, S2, "live"]);
  sqlite.run(ins, ["a_3", ME, PC, `s_${"3".repeat(32)}`, "live"]);
  // A connection row is never an agent: untouched.
  sqlite.run(`INSERT INTO agents (id, email, machine_id) VALUES (?, ?, ?)`, [S1, ME, MAC]);
  const db = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const st = {
        bind(...v: unknown[]) {
          args = v;
          return st;
        },
        async run() {
          return { meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } };
        },
        async all<T = unknown>() {
          return { results: sqlite.query(sql).all(...(args as never[])) as T[] };
        },
      };
      return st;
    },
  };
  const states = () => Object.fromEntries((sqlite.query(`SELECT id, state FROM agents WHERE id LIKE 'a!_%' ESCAPE '!' ORDER BY id`).all() as { id: string; state: string }[]).map((r) => [r.id, r.state]));
  /** The agent_session_end events (src/track.ts), oldest first. */
  const ends = () =>
    (sqlite.query(`SELECT user, dims FROM events WHERE name = 'agent_session_end' ORDER BY id`).all() as { user: string; dims: string }[]).map((e) => ({ user: e.user, ...JSON.parse(e.dims) }));
  return { db, states, sqlite, ends };
}

test("a socket that stopped answering pings for DOWN_AFTER is down; one that answers, or just opened, is not", () => {
  const now = 1_000_000_000;
  expect(DOWN_AFTER).toBe(3 * HUB_PING);
  expect(machineDown([{ machine: MAC, pongAt: now - HUB_PING, openedAt: now - 3600e3 }], MAC, now)).toBe(false);
  expect(machineDown([{ machine: MAC, pongAt: now - DOWN_AFTER - 1, openedAt: now - 3600e3 }], MAC, now)).toBe(true);
  // Never answered yet, but opened a moment ago: not down.
  expect(machineDown([{ machine: MAC, pongAt: null, openedAt: now - 10_000 }], MAC, now)).toBe(false);
  // Two sockets of the machine (a new hub): one that answers is enough.
  expect(
    machineDown(
      [
        { machine: MAC, pongAt: now - DOWN_AFTER - 1, openedAt: 0 },
        { machine: MAC, pongAt: now - 1000, openedAt: 0 },
      ],
      MAC,
      now,
    ),
  ).toBe(false);
  // No socket known for that machine (an older hub, or it closed and D1 already says down): not decided here.
  expect(machineDown([{ machine: PC, pongAt: 0, openedAt: 0 }], MAC, now)).toBe(false);
});

test("the socket closed: the machine's live agents are down, the other machine's stay live", async () => {
  const w = world();
  expect(await markMachineDown(w.db, ME, MAC, 5)).toBe(2);
  expect(w.states()).toEqual({ a_1: "down", a_2: "down", a_3: "live" });
});

test("the hub's live sessions: an agent whose Claude exited ends; a down agent whose session is back is live", async () => {
  const w = world();
  await applyLiveSessions(w.db, ME, MAC, [S1, S2]);
  expect(w.states()).toEqual({ a_1: "live", a_2: "live", a_3: "live" });
  await applyLiveSessions(w.db, ME, MAC, [S1, "not-an-id"]);
  expect(w.states()).toEqual({ a_1: "live", a_2: "ended", a_3: "live" });
  await markMachineDown(w.db, ME, MAC);
  await applyLiveSessions(w.db, ME, MAC, [S1]);
  expect(w.states()).toEqual({ a_1: "live", a_2: "ended", a_3: "live" });
  // Every Claude of the machine exited.
  await applyLiveSessions(w.db, ME, MAC, []);
  expect(w.states()).toEqual({ a_1: "ended", a_2: "ended", a_3: "live" });
});

test("each report that ends or downs agents is one agent_session_end event: which agents, the cause, the sessions it had", async () => {
  const w = world();
  // Every session is in the list: nothing ends, no event.
  await applyLiveSessions(w.db, ME, MAC, [S1, S2]);
  expect(w.ends()).toEqual([]);
  // The list leaves both out (one machine-wide event, not two Claudes that exited).
  await applyLiveSessions(w.db, ME, MAC, [`s_${"9".repeat(32)}`]);
  expect(w.ends()).toEqual([{ user: ME, machine: MAC, cause: "sessions", reported: 1, kept: 0, n: 2, agents: "a_1,a_2" }]);
  // The other machine's socket closes: its live agent is down.
  expect(await markMachineDown(w.db, ME, PC)).toBe(1);
  expect(w.ends()[1]).toEqual({ user: ME, machine: PC, cause: "socket", n: 1, agents: "a_3" });
  // Nothing live is left there: no event.
  expect(await markMachineDown(w.db, ME, PC)).toBe(0);
  expect(w.ends()).toHaveLength(2);
});

test("REPORT_GRACE covers a listener's check-in through the hub (about every 10 min)", () => {
  expect(REPORT_GRACE).toBe(SESSION_FRESH);
  expect(REPORT_GRACE).toBeGreaterThan(10 * 60_000);
});

// Dec 2026: right after a deploy, the hub's list (sent when its socket opens again) left out sessions that lived, and
// one person's agents of one machine all ended in the same second.
test("a list that leaves out agents that called within REPORT_GRACE keeps them live; it still ends the quiet ones", async () => {
  const w = world();
  const now = 10 * 3600e3;
  const S4 = `s_${"4".repeat(32)}`,
    S5 = `s_${"5".repeat(32)}`,
    S6 = `s_${"6".repeat(32)}`;
  const ins = `INSERT INTO agents (id, email, machine_id, conn_id, state, started_at) VALUES (?, ?, ?, ?, 'live', ?)`;
  for (const [id, conn] of [["a_4", S4], ["a_5", S5], ["a_6", S6]]) w.sqlite.run(ins, [id, ME, MAC, conn, now - 3600e3]);
  const conn = `INSERT INTO agents (id, email, machine_id, seen_at, listening_at) VALUES (?, ?, ?, ?, ?)`;
  // a_1's session made a tool call a minute ago; a_4's waits in listen and checked in through the hub 9 min ago
  // (agent_listeners); a_5 was bound (its session started) 2 min ago; a_2's and a_6's last call is older than the grace.
  w.sqlite.run(`UPDATE agents SET seen_at = ? WHERE id = ?`, [now - 60_000, S1]);
  w.sqlite.run(conn, [S2, ME, MAC, now - REPORT_GRACE - 60_000, now - REPORT_GRACE - 60_000]);
  w.sqlite.run(`INSERT INTO agent_listeners VALUES (?, 'roomaa', ?)`, [S4, now - 9 * 60_000]);
  w.sqlite.run(`UPDATE agents SET started_at = ? WHERE id = 'a_5'`, [now - 2 * 60_000]);
  w.sqlite.run(conn, [S6, ME, MAC, null, now - REPORT_GRACE - 1]);
  // The hub (re)connects and its list has none of them.
  await applyLiveSessions(w.db, ME, MAC, [], now);
  expect(w.states()).toEqual({ a_1: "live", a_2: "ended", a_3: "live", a_4: "live", a_5: "live", a_6: "ended" });
  expect(w.ends()).toEqual([{ user: ME, machine: MAC, cause: "sessions", reported: 0, kept: 3, n: 2, agents: "a_2,a_6" }]);
  // Later the kept ones go quiet too, and the next list still leaves them out: they end.
  await applyLiveSessions(w.db, ME, MAC, [], now + REPORT_GRACE + 60_000);
  expect(w.states()).toEqual({ a_1: "ended", a_2: "ended", a_3: "live", a_4: "ended", a_5: "ended", a_6: "ended" });
});

test("the hub's exit report ends the agents of the sessions it saw exit at once, even ones that just called", async () => {
  const w = world();
  const now = 10 * 3600e3;
  w.sqlite.run(`UPDATE agents SET seen_at = ? WHERE id = ?`, [now - 1000, S1]);
  await markMachineDown(w.db, ME, PC, now);
  // a_1 called a second ago, a_3's machine is down: both end. A session of another machine or a bad id: nothing.
  expect(await applyExitedSessions(w.db, ME, MAC, [S1, "not-an-id"], now)).toBe(1);
  expect(await applyExitedSessions(w.db, ME, MAC, [`s_${"3".repeat(32)}`], now)).toBe(0);
  expect(await applyExitedSessions(w.db, ME, PC, [`s_${"3".repeat(32)}`], now)).toBe(1);
  expect(await applyExitedSessions(w.db, ME, MAC, [], now)).toBe(0);
  expect(w.states()).toEqual({ a_1: "ended", a_2: "live", a_3: "ended" });
  expect(w.sqlite.query(`SELECT end_reason FROM agents WHERE id = 'a_1'`).get()).toEqual({ end_reason: "process_exit" });
  expect(w.ends().filter((e) => e.cause === "exit")).toEqual([
    { user: ME, machine: MAC, cause: "exit", n: 1, agents: "a_1" },
    { user: ME, machine: PC, cause: "exit", n: 1, agents: "a_3" },
  ]);
});

test("stopping one room keeps the session's other room and any newer heartbeat", async () => {
  const { db, sqlite } = world();
  sqlite.run("INSERT INTO agent_listeners VALUES (?, 'roomaa', 10), (?, 'roombb', 20)", [S1, S1]);
  sqlite.run("UPDATE agents SET listen_room = 'roomaa', listening_at = 10 WHERE id = ?", [S1]);
  const stop = { agent: S1, book: "roomaa", at: 15 };
  expect(await expireRoomListeners(db, ME, PC, [stop], 25)).toEqual([]);
  expect(await expireRoomListeners(db, ME, MAC, [stop, { agent: S1, book: "roombb", at: 15 }], 25)).toEqual([{ book: "roomaa", agent: S1 }]);
  expect(sqlite.query("SELECT book_id FROM agent_listeners ORDER BY book_id").all()).toEqual([{ book_id: "roombb" }]);
  expect(sqlite.query("SELECT listen_room FROM agents WHERE id = ?").get(S1)).toEqual({ listen_room: null });
});

// The room's "começou a ouvir" line (src/person.ts markListening): a Claude that left listen to work for 15-30 min has
// no stop (its Claude lives), so its next listen is a start for the room's Pessoas, but not a line in the chat.
test("a listen after a work cycle pokes the room's Pessoas but posts no start line; a first listen or a long absence does", async () => {
  const { sqlite } = world();
  sqlite.run(`CREATE TABLE members (book_id TEXT, email TEXT)`);
  sqlite.run(`CREATE TABLE room_agents (book_id TEXT, email TEXT, agent_id TEXT, name TEXT, removed_at INTEGER)`);
  sqlite.run(`INSERT INTO members VALUES ('roomaa', ?)`, [ME]);
  sqlite.run(`INSERT INTO room_agents VALUES ('roomaa', ?, 'a_1', 'claude', NULL)`, [ME]);
  const DB = {
    prepare(sql: string) {
      let args: unknown[] = [];
      const st = {
        bind(...v: unknown[]) {
          args = v;
          return st;
        },
        async first() {
          return sqlite.query(sql).get(...(args as never[])) ?? null;
        },
        async all() {
          return { results: sqlite.query(sql).all(...(args as never[])) };
        },
        async run() {
          return { meta: { changes: sqlite.query(sql).run(...(args as never[])).changes } };
        },
      };
      return st;
    },
  };
  const lines: unknown[] = [];
  let pokes = 0;
  const env = {
    DB,
    PEOPLE: { idFromName: (x: string) => x, get: () => ({ fetch: async () => (pokes++, new Response()) }) },
    BOOK: { idFromName: (x: string) => x, get: () => ({ presenceLine: async (_room: string, e: unknown) => void lines.push(e) }) },
  } as unknown as Parameters<typeof markListening>[0];
  const heartbeat = (ago: number) =>
    sqlite.run(`INSERT OR REPLACE INTO agent_listeners VALUES (?, 'roomaa', ?)`, [S1, Date.now() - ago]);
  const started = { t: "listen", email: ME, agent: "claude", on: true };

  // First listen in the room (or after its stop deleted the row): the line.
  await markListening(env, S1, ME, "roomaa");
  expect(lines).toEqual([started]);
  expect(pokes).toBe(1);
  // Back from 20 min of work: Pessoas updates, the chat gets nothing.
  heartbeat(LISTEN_FRESH + 8 * 60_000);
  await markListening(env, S1, ME, "roomaa");
  expect(lines).toEqual([started]);
  expect(pokes).toBe(2);
  // Its 10-min check while it waits: neither.
  heartbeat(10 * 60_000);
  await markListening(env, S1, ME, "roomaa");
  expect([lines.length, pokes]).toEqual([1, 2]);
  // No listen for GONE_AFTER (a machine that died without a stop): it was gone, the line again.
  heartbeat(GONE_AFTER + 60_000);
  await markListening(env, S1, ME, "roomaa");
  expect(lines).toEqual([started, started]);
  expect(pokes).toBe(3);
});
