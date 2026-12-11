// The server turns off a switch whose agent does not listen (Gimenes, Dec 2026: an on switch with an agent that
// is not listening is an impossible state). The switch (room_agents.on_) means "I want this agent to listen here". While it is on, the
// agent listens, works, or is in a stage with a time limit (shared/agentStage.ts). When a stage fails (its machine is
// offline, the runner did not open it, its Claude did not take its agent or did not listen, its session ended or went
// quiet, a session opened by hand did not come back), settleSwitches writes on_ = 0 with the reason (off_reason, off_at).
// Then:
//   - the agent leaves its machine's desired list (src/desiredState.ts): its runner closes its terminal;
//   - every room tool of its session refuses it there (src/delivery.ts offIn), as for any switch that is off;
//   - the app shows the switch off with the reason.
// Turning it on again is a new launch (src/seatSwitch.ts flip, relaunch): the runner opens it again with a new token,
// and a live session that waits on its switch listens at once (the delivery switch pokes the room's listeners). An agent
// opened by hand comes back on by itself when its session binds it or calls again (src/agentEntity.ts rearm), unless its
// person turned it off.
//
// It runs where the state is read or changes: the app's list of the room's agents (GET /api/books/:id/agents), the
// machine's desired list (its hub socket, and claude_rooms), and the hub's reports (sessions, a socket that closed).

import { agentStage, STAGE_WAIT, type AgentStageReason } from "../shared/agentStage";
import { agentListens, agentWorking, SESSION_FRESH } from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import { reconciles } from "./desiredState";
import { LIVE_SEAT } from "./liveSeat";

type Stmt = { bind(...values: unknown[]): Stmt; all<T = unknown>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type SettleDb = { prepare(sql: string): Stmt };

/** The agents to look at: one person's in one room, or on one machine. */
export type SettleScope = { email: string; book: string } | { email: string; machine: string };

type Row = {
  ra_id: string;
  agent_id: string;
  machine: string | null;
  switched_at: number | null;
  runner_at: number | null;
  started_at: number | null;
  managed: number;
  state: string | null;
  bound_at: number | null;
  ended_at: number | null;
  bound: number;
  machine_seen: number | null;
  runner_v: string | null;
  listening: number;
  working: number;
};

/** The SQL of the switches that are on in the scope (binds: email, book or machine, since). */
const settleSql = (scope: SettleScope) => `SELECT ra.id AS ra_id, ra.agent_id, coalesce(e.machine_id, ra.machine_id) AS machine, ra.switched_at, ra.runner_at, ra.started_at,
    coalesce(e.managed, 0) AS managed, e.state, e.started_at AS bound_at, e.ended_at, (e.state = 'live' AND e.conn_id IS NOT NULL) AS bound,
    x.seen_at AS machine_seen, x.runner_v, ${agentListens("e", "ra.book_id", "?3")} AS listening, ${agentWorking("e", "?3")} AS working
  FROM room_agents ra JOIN agents e ON e.id = ra.agent_id LEFT JOIN machines x ON x.id = coalesce(e.machine_id, ra.machine_id)
  WHERE ra.email = ?1 AND ra.on_ = 1 AND coalesce(ra.kind, '') != 'sandbox' AND coalesce(e.state, '') != 'removed' AND ${LIVE_SEAT("ra")}
    AND ${"book" in scope ? "ra.book_id = ?2" : "coalesce(e.machine_id, ra.machine_id) = ?2"}`;

/** Why this switch must go off now, or null while it holds. Pure (tested). `downSince`: since when its machine's hub
 *  stopped answering pings (the app's list knows the sockets), when it did. */
export function settleReason(r: Row, now: number, downSince?: number | null): AgentStageReason | null {
  const sw = r.switched_at ?? 0;
  const ran = !!r.bound_at && r.bound_at >= sw;
  const online = !!r.machine_seen && now - r.machine_seen < MACHINE_FRESH && !downSince;
  // Allow the runner to reopen a terminal before removing the agent from its desired list.
  if (r.managed === 1 && online && r.state === "ended" && r.ended_at != null &&
      r.ended_at >= sw && now - r.ended_at <= STAGE_WAIT.starting) return null;
  const s = agentStage(
    {
      on: true,
      online,
      // A hub that stopped answering pings: its sessions do not count as listening (as in the app's list).
      listening: r.listening === 1 && !downSince,
      working: r.working === 1 && !downSince,
      managed: r.managed === 1,
      bound: r.bound === 1,
      cli_old: r.managed === 1 && !reconciles(r.runner_v),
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

/** Turn off the switches in `scope` whose agent does not listen and is past its time limit, with the reason. Returns how
 *  many it turned off (the caller pokes the apps and the machine's runner when any). */
export async function settleSwitches(db: SettleDb, scope: SettleScope, now = Date.now(), opts: { downSince?: (machine: string) => number | null } = {}): Promise<number> {
  const where = "book" in scope ? scope.book : scope.machine;
  const rows = (await db.prepare(settleSql(scope)).bind(scope.email, where, now - SESSION_FRESH).all<Row>()).results;
  let n = 0;
  for (const r of rows) {
    const reason = settleReason(r, now, r.machine ? opts.downSince?.(r.machine) : null);
    if (!reason) continue;
    // Only this turn on: a switch turned on again meanwhile (switched_at moved) is not touched.
    const done = await db
      .prepare(`UPDATE room_agents SET on_ = 0, off_reason = ?1, off_at = ?2 WHERE id = ?3 AND on_ = 1 AND coalesce(switched_at, 0) = ?4`)
      .bind(reason, now, r.ra_id, r.switched_at ?? 0)
      .run();
    if (!done.meta.changes) continue;
    n++;
    // A session opened by hand that went quiet (no call in SESSION_FRESH, no hub that says it lives) ended: when it calls
    // again it is live again and its switch comes back on (src/agentEntity.ts refresh, rearm).
    if (r.managed !== 1 && r.state === "live" && r.working !== 1)
      await db.prepare(`UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'quiet' WHERE id = ?2 AND state = 'live'`).bind(now, r.agent_id).run();
  }
  return n;
}
