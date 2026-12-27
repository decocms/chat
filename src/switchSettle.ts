// A switch (room_agents.on_) goes off only when its person turns it off (Gui, Dec 2026, deco.chat thread 377b385d: "quando
// um agent foi ligado numa sala, ele fica ligado até ser desligado"). A Claude that crashed, a Mac that slept, an app or
// runner restart, a missed check-in: none of them turns it off. Before, this file wrote on_ = 0 when a stage failed, and
// one wake or one app update turned off ~26 agents at once (runner.log 20/12 13:54:14 and 21/12 02:10:27).
//
// While on, the agent listens, works, or is in a stage with a time limit (shared/agentStage.ts). When a stage of a runner's
// agent fails (its Claude exited, did not take its agent, did not listen, the runner did not open it), settleSwitches
// opens it again: its stages start over after relaunchDelay(retries), and it leaves its machine's desired list until then
// (src/desiredState.ts), so its runner closes what is left and opens it again after the wait. After RELAUNCH_MAX
// relaunches in a row it stays on and nothing opens it until its person turns it on again, its machine comes back
// (machineBack), or it listens (retries back to 0). The reason of the last failure stays (off_reason, off_at).
// A machine that is offline or a runner too old: nothing to do, the switch waits. A session opened by hand: it comes back
// when it calls again.
//
// It runs where the state is read or changes: the app's list of the room's agents (GET /api/books/:id/agents), the
// machine's desired list (its hub socket, and claude_rooms), and the hub's reports (sessions, a socket that closed).
// Each relaunch is an `agent_relaunch` event (src/track.ts) with the reason, who ran the settle (`via`), and how old
// each stage was.

import { agentStage, RELAUNCH_MAX, relaunchDelaySql, type AgentStageReason } from "../shared/agentStage";
import { agentListens, agentWorking, SESSION_FRESH } from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import { opensKind } from "./desiredState";
import { LIVE_SEAT } from "./liveSeat";
import { relaunch, type SeatDb } from "./seatSwitch";
import { track } from "./track";

type Stmt = { bind(...values: unknown[]): Stmt; all<T = unknown>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type SettleDb = { prepare(sql: string): Stmt };

/** The agents to look at: one person's in one room, or on one machine. */
export type SettleScope = { email: string; book: string } | { email: string; machine: string };

export type SettleRow = {
  ra_id: string;
  agent_id: string;
  book: string;
  machine: string | null;
  switched_at: number | null;
  runner_at: number | null;
  started_at: number | null;
  managed: number;
  state: string | null;
  end_reason: string | null;
  bound_at: number | null;
  ended_at: number | null;
  bound: number;
  machine_seen: number | null;
  runner_v: string | null;
  kind: string | null;
  listening: number;
  working: number;
  retries: number;
};

/** The SQL of the switches that are on in the scope (binds: email, book or machine, since). */
const settleSql = (scope: SettleScope) => `SELECT ra.id AS ra_id, ra.agent_id, ra.book_id AS book, coalesce(e.machine_id, ra.machine_id) AS machine, ra.switched_at, ra.runner_at, ra.started_at,
    coalesce(e.managed, 0) AS managed, e.state, e.end_reason, e.started_at AS bound_at, e.ended_at, (e.state = 'live' AND e.conn_id IS NOT NULL) AS bound,
    x.seen_at AS machine_seen, x.runner_v, coalesce(e.kind, ra.kind) AS kind, ${agentListens("e", "ra.book_id", "?3")} AS listening, ${agentWorking("e", "?3")} AS working, coalesce(ra.retries, 0) AS retries
  FROM room_agents ra JOIN agents e ON e.id = ra.agent_id LEFT JOIN machines x ON x.id = coalesce(e.machine_id, ra.machine_id)
  WHERE ra.email = ?1 AND ra.on_ = 1 AND coalesce(ra.kind, '') != 'sandbox' AND coalesce(e.state, '') != 'removed' AND ${LIVE_SEAT("ra")}
    AND ${"book" in scope ? "ra.book_id = ?2" : "coalesce(e.machine_id, ra.machine_id) = ?2"}`;

/** Why this switch must go off now, or null while it holds. Pure (tested). `downSince`: since when its machine's hub
 *  stopped answering pings (the app's list knows the sockets), when it did. */
export function settleReason(r: SettleRow, now: number, downSince?: number | null): AgentStageReason | null {
  const sw = r.switched_at ?? 0;
  const ran = !!r.bound_at && r.bound_at >= sw;
  const s = agentStage(
    {
      on: true,
      online: !!r.machine_seen && now - r.machine_seen < MACHINE_FRESH && !downSince,
      // A hub that stopped answering pings: its sessions do not count as listening (as in the app's list).
      listening: r.listening === 1 && !downSince,
      working: r.working === 1 && !downSince,
      managed: r.managed === 1,
      bound: r.bound === 1,
      cli_old: r.managed === 1 && !opensKind(r.kind, r.runner_v),
      ran,
      ended: r.state === "ended" || (r.state === "idle" && !!r.ended_at),
      down_at: r.state === "down" ? (r.ended_at ?? now) : (downSince ?? null),
      switched_at: r.switched_at,
      runner_at: r.runner_at,
      started_at: r.started_at,
    },
    now,
  );
  return s.stage === "failed" ? (s.reason ?? "runner") : null;
}

/** Who ran the settle: the app's list of the room's agents, the runner's check-in (claude_rooms), or the hub socket. */
export type SettleVia = "app" | "checkin" | "hub";

/** Seconds from `t` to `now`, when `t` is known. */
const ageS = (now: number, t: number | null) => (t ? Math.round((now - t) / 1000) : undefined);

/** The dims of an `agent_relaunch` event: the reason, and how old each stage of the switch was when it failed. Pure. */
export function offDims(r: SettleRow, reason: AgentStageReason, now: number, o: { via?: SettleVia; down: boolean; batch: number }) {
  return {
    reason,
    via: o.via,
    book: r.book,
    agent: r.agent_id,
    machine: r.machine ?? undefined,
    managed: r.managed === 1,
    // The agent's session: live, down (its hub's socket closed), ended (its Claude exited or went quiet), idle.
    state: r.state ?? undefined,
    // Why its session ended (exited: the hub's list of live sessions left it out; socket: the hub's socket closed).
    end_reason: r.end_reason ?? undefined,
    on_s: ageS(now, r.switched_at),
    runner_s: ageS(now, r.runner_at),
    started_s: ageS(now, r.started_at),
    bound_s: ageS(now, r.bound_at),
    ended_s: ageS(now, r.ended_at),
    seen_s: ageS(now, r.machine_seen),
    down: o.down,
    runner_v: r.runner_v ?? undefined,
    // How many agents this settle opened again: one machine-wide event fails many at once.
    batch: o.batch,
    retries: r.retries,
  };
}

/** Open again the runner's agents in `scope` whose stage failed (never turns a switch off). Returns how many it touched
 *  (the caller pokes the apps and the machine's runner when any). Each relaunch is an `agent_relaunch` event. */
export async function settleSwitches(
  db: SettleDb,
  scope: SettleScope,
  now = Date.now(),
  opts: { downSince?: (machine: string) => number | null; via?: SettleVia } = {},
): Promise<number> {
  const where = "book" in scope ? scope.book : scope.machine;
  const rows = (await db.prepare(settleSql(scope)).bind(scope.email, where, now - SESSION_FRESH).all<SettleRow>()).results;
  let n = 0;
  const again: { r: SettleRow; reason: AgentStageReason; down: boolean }[] = [];
  for (const r of rows) {
    const downSince = r.machine ? opts.downSince?.(r.machine) : null;
    const reason = settleReason(r, now, downSince);
    if (!reason) {
      // It listens: its relaunches start over.
      if (r.retries && r.listening === 1)
        n += (await db.prepare(`UPDATE room_agents SET retries = 0 WHERE id = ?1 AND retries > 0`).bind(r.ra_id).run()).meta.changes;
      continue;
    }
    // A session opened by hand that went quiet (no call in SESSION_FRESH, no hub that says it lives) ended; its switch
    // stays on, and it listens again when it calls again (src/agentEntity.ts refresh).
    if (r.managed !== 1) {
      if (r.state === "live" && r.working !== 1)
        await db.prepare(`UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'quiet' WHERE id = ?2 AND state = 'live'`).bind(now, r.agent_id).run();
      continue;
    }
    // Its machine is away (asleep) or its runner too old: nothing can open it now. machineBack starts it again.
    if (reason === "offline" || reason === "cli") continue;
    // Only this turn on (switched_at did not move meanwhile). Past RELAUNCH_MAX it is parked: on, not desired.
    const done = await db
      .prepare(
        `UPDATE room_agents SET switched_at = ?2 + ${relaunchDelaySql("retries")}, runner_at = NULL, started_at = NULL,
           off_reason = ?1, off_at = ?2, off_detail = NULL, retries = coalesce(retries, 0) + 1
         WHERE id = ?3 AND on_ = 1 AND coalesce(switched_at, 0) = ?4 AND coalesce(retries, 0) <= ?5`,
      )
      .bind(reason, now, r.ra_id, r.switched_at ?? 0, RELAUNCH_MAX)
      .run();
    if (!done.meta.changes) continue;
    n++;
    again.push({ r, reason, down: !!downSince });
  }
  // A relaunch after a wait is a new launch (token, epoch): the runner's count of failed starts is per launch. The first
  // one keeps it: the runner reopens a Claude that exited in its launch at once, and a new epoch would close that one.
  await relaunch(
    db as unknown as SeatDb,
    again.filter((o) => o.r.retries > 0).map((o) => o.r.agent_id),
  );
  await Promise.all(
    again.map((o) => track({ DB: db }, "agent_relaunch", { user: scope.email, dims: offDims(o.r, o.reason, now, { via: opts.via, down: o.down, batch: again.length }) })),
  );
  return n;
}

/** The reasons the server gave a runner's switch it turned off while its machine was away (asleep), before it stopped
 *  turning switches off: such a switch still comes back on. Not `cli` (an old runner) and not `session` (by hand). */
const AWAY_REASONS = ["offline", "runner", "bind", "listen", "ended"] as const satisfies readonly AgentStageReason[];

/** A machine's runner or hub is here again (its check-in, or its hub socket that asks for the desired list). When it was
 *  last seen more than MACHINE_FRESH ago (a laptop that slept), it is seen now, and each switch of its runner's agents
 *  that is on starts its stages and its relaunches again, so the settle that follows does not fail them on timers from
 *  before the sleep (Gui, thread 69562be2). A switch an older server turned off while it was away is on again. A switch its person turned off (off_reason NULL) stays
 *  off. The launch (token, epoch) stays: a Claude that slept in its terminal listens again as the same session, and the
 *  runner reopens only a terminal that is gone (no duplicate). Call it before settleSwitches. Returns how many switches
 *  it touched. */
export async function machineBack(db: SettleDb, email: string, machine: string, now = Date.now()): Promise<number> {
  const [m] = (await db.prepare(`SELECT seen_at FROM machines WHERE id = ?1 AND email = ?2`).bind(machine, email).all<{ seen_at: number | null }>()).results;
  const since = m?.seen_at;
  if (!since || now - since <= MACHINE_FRESH) return 0;
  // Only one caller rearms for one return (the check-in and the hub socket can come at the same time).
  const won = await db.prepare(`UPDATE machines SET seen_at = ?1 WHERE id = ?2 AND email = ?3 AND seen_at = ?4`).bind(now, machine, email, since).run();
  if (!won.meta.changes) return 0;
  const r = await db
    .prepare(
      `UPDATE room_agents SET on_ = 1, switched_at = ?3, runner_at = NULL, started_at = NULL, off_reason = NULL, off_at = NULL, retries = 0
       WHERE email = ?1 AND ${LIVE_SEAT()} AND coalesce(kind, '') != 'sandbox'
         AND (on_ = 1 OR (off_reason IN (${AWAY_REASONS.map((x) => `'${x}'`).join(",")}) AND off_at >= ?4))
         AND agent_id IN (SELECT e.id FROM agents e WHERE e.email = ?1 AND e.managed = 1 AND coalesce(e.state, '') != 'removed'
           AND coalesce(e.machine_id, room_agents.machine_id) = ?2)`,
    )
    .bind(email, machine, now, since)
    .run();
  const n = r.meta.changes;
  if (n) await track({ DB: db }, "agent_rearm", { user: email, dims: { machine, n, away_s: ageS(now, since) } });
  return n;
}
