// A switch goes off only when its person turns it off (Gui, deco.chat thread 377b385d). On 21/12 at 02:10 a Mac woke,
// its hub reported that the Claudes of before the sleep were gone, and settleSwitches turned off 26 of 27 switches
// ("ended"). Now the switch stays on, the agent stays in its machine's desired list, and a Claude that keeps crashing
// is opened again with a growing wait, then parked (still on) until its person or a wake.
import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { RELAUNCH_MAX, relaunchDelay } from "../shared/agentStage";
import { AGENT_ENTITY_ALTERS } from "../src/agentEntity";
import { applyLiveSessions } from "../src/agentPresence";
import { applyRunnerReport, desiredFor, type DesiredDb } from "../src/desiredState";
import { ROOM_AGENTS_ALTERS, ROOM_AGENTS_SCHEMA } from "../src/roomAgents";
import { seatSwitch, type SeatDb } from "../src/seatSwitch";
import { settleSwitches, type SettleDb } from "../src/switchSettle";

const H = 3600_000;
const EMAIL = "gui@x.com";

function setup(now: number) {
  const sql = new Database(":memory:");
  for (const s of [
    `CREATE TABLE agents (id TEXT PRIMARY KEY, email TEXT, client TEXT, model TEXT, created_at INTEGER, seen_at INTEGER, machine_id TEXT, listening_at INTEGER, listen_room TEXT)`,
    ...AGENT_ENTITY_ALTERS,
    ...ROOM_AGENTS_SCHEMA,
    `CREATE TABLE machines (id TEXT PRIMARY KEY, email TEXT, name TEXT, kind TEXT, seen_at INTEGER, created_at INTEGER, runner_v TEXT)`,
    `CREATE TABLE books (id TEXT PRIMARY KEY, title TEXT, archived_at INTEGER)`,
    `CREATE TABLE members (book_id TEXT, email TEXT, archived_at INTEGER)`,
    `CREATE TABLE events (name TEXT, path TEXT, visitor TEXT, country TEXT, user TEXT, dims TEXT, ts INTEGER)`,
  ])
    sql.run(s);
  // The ALTERs that ROOM_AGENTS_TABLE already has fail as on a rebuilt table in production; the rest apply.
  for (const s of ROOM_AGENTS_ALTERS)
    try {
      sql.run(s);
    } catch {}
  // The Mac is back: its runner checked in just now. A runner's Claude, switched on yesterday, bound and listening
  // until the Mac slept 3 hours ago.
  const was = now - 3 * H;
  sql.run(`INSERT INTO machines VALUES ('m1', ?, 'mac', 'herdr', ?, 0, '1.10.186')`, [EMAIL, now]);
  sql.run(`INSERT INTO books VALUES ('b1', 'deco', NULL)`);
  sql.run(`INSERT INTO members VALUES ('b1', ?, NULL)`, [EMAIL]);
  sql.run(
    `INSERT INTO agents (id, email, machine_id, kind, managed, state, conn_id, started_at, launch_epoch, nonce) VALUES ('a_1', ?, 'm1', 'claude', 1, 'live', 's_old', ?, 6, 'n1')`,
    [EMAIL, was - 20 * H],
  );
  sql.run(`INSERT INTO agents (id, email, machine_id, listening_at, listen_room) VALUES ('s_old', ?, 'm1', ?, 'b1')`, [EMAIL, was]);
  sql.run(
    `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, on_, switched_at, runner_at, started_at) VALUES ('ra1', ?, 'b1', 'm1', 'a_1', 'claude', 'claude', 1, ?, ?, ?)`,
    [EMAIL, was - 21 * H, was - 21 * H, was - 21 * H],
  );
  const db = {
    prepare: (q: string) => {
      const st = sql.prepare(q);
      const bound = (vals: unknown[]) => ({
        bind: (...more: unknown[]) => bound([...vals, ...more]),
        all: async () => ({ results: st.all(...(vals as never[])) }),
        first: async () => st.get(...(vals as never[])) ?? null,
        run: async () => ({ meta: { changes: st.run(...(vals as never[])).changes } }),
      });
      return bound([]);
    },
    batch: async (stmts: { run(): Promise<unknown> }[]) => Promise.all(stmts.map((s) => s.run())),
  };
  const row = () => sql.query(`SELECT on_, retries, off_reason, switched_at FROM room_agents WHERE id = 'ra1'`).get() as { on_: number; retries: number; off_reason: string | null; switched_at: number };
  const desired = (t: number) => desiredFor(db as unknown as DesiredDb, EMAIL, "m1", t);
  // Its Claude died: the hub reports no live session, and the settle runs.
  const crash = async (t: number) => {
    sql.run(`UPDATE agents SET state = 'live', conn_id = 's_new', started_at = ? WHERE id = 'a_1'`, [t - 1]);
    await applyLiveSessions(db as never, EMAIL, "m1", [], t);
    return settleSwitches(db as unknown as SettleDb, { email: EMAIL, machine: "m1" }, t, { via: "hub" });
  };
  return { sql, db, row, desired, crash };
}

test("a Mac that wakes and finds its Claudes gone keeps the switch on and the agent desired", async () => {
  const now = Date.now();
  const { db, row, desired } = setup(now);
  await applyLiveSessions(db as never, EMAIL, "m1", [], now);
  await settleSwitches(db as unknown as SettleDb, { email: EMAIL, machine: "m1" }, now, { via: "hub" });
  expect(row().on_).toBe(1);
  expect(row().off_reason).toBe("ended");
  expect((await desired(now)).map((d) => d.agent_id)).toEqual(["a_1"]);
});

test("a Claude that crashes at each start is opened again with a growing wait, then parked, and stays on", async () => {
  let t = Date.now();
  const s = setup(t);
  for (let n = 0; n < RELAUNCH_MAX; n++) {
    await s.crash(t);
    expect(s.row().on_).toBe(1);
    expect(s.row().switched_at - t).toBe(relaunchDelay(n));
    // Not desired during its wait; desired when it ends.
    if (relaunchDelay(n)) expect(await s.desired(t + relaunchDelay(n) - 1)).toEqual([]);
    t += relaunchDelay(n);
    expect((await s.desired(t)).length).toBe(1);
    t += 1000;
  }
  await s.crash(t);
  expect(s.row().on_).toBe(1);
  expect(await s.desired(t + 24 * H)).toEqual([]);
  // Its person turns it on again (off, then on): its relaunches start over.
  await seatSwitch.row(s.db as unknown as SeatDb, EMAIL, "a_1", "b1", false);
  await seatSwitch.row(s.db as unknown as SeatDb, EMAIL, "a_1", "b1", true);
  expect(s.row().retries).toBe(0);
});

test("a runner that reopens a Claude that exits at once gets the growing wait too, not a reopen each pass", async () => {
  // 22 Dec 2026: a Mac's runner reopened 25 Claudes that exited at once every ~17 s; each `opening` only moved the
  // start, so the settle never saw a failed stage and the loop never slowed.
  let t = Date.now();
  const s = setup(t);
  s.sql.run(`ALTER TABLE machines ADD COLUMN runner_acks INTEGER`);
  s.sql.run(`ALTER TABLE machines ADD COLUMN usage TEXT`);
  const opening = (at: number) =>
    applyRunnerReport(s.db as unknown as DesiredDb, EMAIL, "m1", { v: "1.10.188", agents: [{ agent_id: "a_1", epoch: 6, state: "opening" }] }, at);
  const started = () => (s.sql.query(`SELECT started_at FROM room_agents WHERE id = 'ra1'`).get() as { started_at: number | null }).started_at;
  // Switched on now: the first open is a start, not a relaunch.
  s.sql.run(`UPDATE room_agents SET switched_at = ?, runner_at = NULL, started_at = NULL, retries = 0`, [t]);
  await opening(t);
  expect(s.row().retries).toBe(0);
  expect(started()).toBe(t);
  for (let n = 0; n < RELAUNCH_MAX; n++) {
    // Its Claude exited; the runner's next pass opens it again.
    t += 17_000;
    await opening(t);
    expect(s.row().retries).toBe(n + 1);
    expect(s.row().switched_at - t).toBe(relaunchDelay(n));
    expect(s.row().on_).toBe(1);
    if (relaunchDelay(n)) {
      // Out of the desired list while it waits: the runner closes it and does not open it each pass.
      expect(started()).toBeNull();
      expect(await s.desired(t + relaunchDelay(n) - 1)).toEqual([]);
      t += relaunchDelay(n);
      await opening(t);
      expect(started()).toBe(t);
    } else expect(started()).toBe(t);
    expect((await s.desired(t)).length).toBe(1);
  }
  // Past RELAUNCH_MAX it is parked: on, not desired.
  t += 17_000;
  await opening(t);
  expect(s.row().on_).toBe(1);
  expect(await s.desired(t + 24 * 3600_000)).toEqual([]);
});
