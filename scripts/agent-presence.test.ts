// Down detection (src/agentPresence.ts, owner decision 4): a machine's agents are down when its hub socket closed, or
// when the socket's last ping auto-response is older than DOWN_AFTER; the hub's list of live sessions ends an agent
// whose Claude exited. D1 is a bun:sqlite stand-in.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { applyLiveSessions, expireRoomListeners, DOWN_AFTER, HUB_PING, machineDown, markMachineDown } from "../src/agentPresence";
import { AGENT_ENTITY_ALTERS, AGENT_LISTEN_SCHEMA } from "../src/agentEntity";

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
      };
      return st;
    },
  };
  const states = () => Object.fromEntries((sqlite.query(`SELECT id, state FROM agents WHERE id LIKE 'a!_%' ESCAPE '!' ORDER BY id`).all() as { id: string; state: string }[]).map((r) => [r.id, r.state]));
  return { db, states, sqlite };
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
