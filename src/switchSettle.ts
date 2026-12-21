// The switch (room_agents.on_) is the person's intent: "I want this agent to listen here". Only the person changes it
// (Pamela, deco.chat thread 7320b629, Dec 2026; before, the server turned it off when the agent fell, and the app said
// "desligado" when nobody had turned it off). While it is on, the agent listens, works, or is in a stage with a time
// limit (shared/agentStage.ts). When a stage fails (its machine is offline, the runner did not open it, its Claude did
// not take its agent or did not listen, its session ended or went quiet, a session opened by hand did not come back),
// settleSwitches keeps the switch on and writes the status next to it: the reason (status_reason, status_at) and, for a
// runner's agent that the runner can open again, when to relaunch it (retry_at). Then:
//   - the agent stays in its machine's desired list (src/desiredState.ts);
//   - at retry_at, the settle relaunches it (a new token and epoch, its stages start again) and counts it (attempts). The
//     waits grow (shared/agentStatus.ts RETRY_BACKOFF); after RETRY_STUCK the app says "não conseguiu reconectar" with
//     "Tentar de novo" (POST /api/books/:id/room-agents/:aid/retry), and the settle keeps relaunching it;
//   - an offline machine is not relaunched: its stages start again when it is back (machineBack);
//   - when it listens again, the settle clears the status.
// The app shows the status with shared/agentStatus.ts agentStatus().
//
// It runs where the state is read or changes: the app's list of the room's agents (GET /api/books/:id/agents), the
// machine's desired list (its hub socket, and claude_rooms), and the hub's reports (sessions, a socket that closed).
//
// Each new status reason is an `agent_status` event (src/track.ts): the reason, who ran the settle (`via`), how old each
// stage was, and the attempts. Each automatic relaunch is an `agent_retry` event.

import { agentStage, type AgentStage, type AgentStageReason } from "../shared/agentStage";
import { retryWait } from "../shared/agentStatus";
import { agentListens, agentWorking, SESSION_FRESH } from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import { reconciles } from "./desiredState";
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
  listening: number;
  working: number;
  status_reason: string | null;
  attempts: number;
  retry_at: number | null;
};

/** The SQL of the switches that are on in the scope (binds: email, book or machine, since). */
const settleSql = (scope: SettleScope) => `SELECT ra.id AS ra_id, ra.agent_id, ra.book_id AS book, coalesce(e.machine_id, ra.machine_id) AS machine, ra.switched_at, ra.runner_at, ra.started_at,
    coalesce(e.managed, 0) AS managed, e.state, e.end_reason, e.started_at AS bound_at, e.ended_at, (e.state = 'live' AND e.conn_id IS NOT NULL) AS bound,
    x.seen_at AS machine_seen, x.runner_v, ${agentListens("e", "ra.book_id", "?3")} AS listening, ${agentWorking("e", "?3")} AS working,
    ra.status_reason, coalesce(ra.attempts, 0) AS attempts, ra.retry_at
  FROM room_agents ra JOIN agents e ON e.id = ra.agent_id LEFT JOIN machines x ON x.id = coalesce(e.machine_id, ra.machine_id)
  WHERE ra.email = ?1 AND ra.on_ = 1 AND coalesce(ra.kind, '') != 'sandbox' AND coalesce(e.state, '') != 'removed' AND ${LIVE_SEAT("ra")}
    AND ${"book" in scope ? "ra.book_id = ?2" : "coalesce(e.machine_id, ra.machine_id) = ?2"}`;

/** The stage of a switch that is on, as the settle sees it. Pure (tested). `downSince`: since when its machine's hub
 *  stopped answering pings (the app's list knows the sockets), when it did. */
export function settleStage(r: SettleRow, now: number, downSince?: number | null): { stage: AgentStage; reason?: AgentStageReason } {
  const sw = r.switched_at ?? 0;
  const ran = !!r.bound_at && r.bound_at >= sw;
  return agentStage(
    {
      on: true,
      online: !!r.machine_seen && now - r.machine_seen < MACHINE_FRESH && !downSince,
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
}

/** Why this switch's agent does not listen past its time limit, or null while it holds. Pure (tested). */
export function settleReason(r: SettleRow, now: number, downSince?: number | null): AgentStageReason | null {
  const s = settleStage(r, now, downSince);
  return s.stage === "failed" ? (s.reason ?? "runner") : null;
}

/** The reasons after which the settle relaunches a runner's agent by itself: its runner, its Claude or its session
 *  failed, or its client was missing (installed since, it opens). Not offline (machineBack starts its stages again when
 *  the machine is back), not cli (the runner opens nothing until it is updated; then the stage fails as runner). */
const RETRY_REASONS: readonly AgentStageReason[] = ["runner", "bind", "listen", "ended", "missing"];

/** What the settle does to one switch that is on. Pure (tested).
 *  - clear: it listens (or works) again: its status goes.
 *  - note: a new reason (and, for one it relaunches, when: retry_at).
 *  - retry: it is past retry_at: relaunch it now.
 *  - null: nothing changes. */
export type SettleStep = { do: "clear" } | { do: "note"; reason: AgentStageReason; retry_at: number | null } | { do: "retry"; reason: AgentStageReason } | null;
export function settleStep(r: SettleRow, now: number, downSince?: number | null): SettleStep {
  const s = settleStage(r, now, downSince);
  if (s.stage === "listening" || s.stage === "working")
    return r.status_reason || r.attempts || r.retry_at ? { do: "clear" } : null;
  if (s.stage !== "failed") return null;
  // A runner's `missing` report holds over the stage's own reason (its terminal never opened).
  const reason: AgentStageReason = r.status_reason === "missing" && s.reason !== "offline" && s.reason !== "cli" ? "missing" : (s.reason ?? "runner");
  const retries = r.managed === 1 && RETRY_REASONS.includes(reason);
  if (retries && r.retry_at && now >= r.retry_at) return { do: "retry", reason };
  if (reason !== r.status_reason || (retries && !r.retry_at)) return { do: "note", reason, retry_at: retries ? (r.retry_at ?? now + retryWait(r.attempts)) : null };
  return null;
}

/** Who ran the settle: the app's list of the room's agents, the runner's check-in (claude_rooms), or the hub socket. */
export type SettleVia = "app" | "checkin" | "hub";

/** Seconds from `t` to `now`, when `t` is known. */
const ageS = (now: number, t: number | null) => (t ? Math.round((now - t) / 1000) : undefined);

/** The dims of an `agent_status` event: the reason, and how old each stage of the switch was. Pure (tested). */
export function statusDims(r: SettleRow, reason: AgentStageReason, now: number, o: { via?: SettleVia; down: boolean; batch: number }) {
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
    attempts: r.attempts,
    // How many switches this settle looked at with a new status: one machine-wide event touches many at once.
    batch: o.batch,
  };
}

/** Write the status of the switches in `scope` whose agent does not listen past its time limit, relaunch the ones past
 *  their retry_at, and clear the status of the ones that listen again. The switch stays as its person set it. Returns
 *  how many rows changed (the caller pokes the apps and the machine's runner when any). */
export async function settleSwitches(
  db: SettleDb,
  scope: SettleScope,
  now = Date.now(),
  opts: { downSince?: (machine: string) => number | null; via?: SettleVia } = {},
): Promise<number> {
  const where = "book" in scope ? scope.book : scope.machine;
  const rows = (await db.prepare(settleSql(scope)).bind(scope.email, where, now - SESSION_FRESH).all<SettleRow>()).results;
  let n = 0;
  const noted: { r: SettleRow; reason: AgentStageReason; down: boolean }[] = [];
  const retried: SettleRow[] = [];
  for (const r of rows) {
    const downSince = r.machine ? opts.downSince?.(r.machine) : null;
    const step = settleStep(r, now, downSince);
    if (!step) continue;
    // Only this turn on: a switch turned on again (or relaunched) meanwhile (switched_at moved) is not touched.
    const same = `id = ?1 AND on_ = 1 AND coalesce(switched_at, 0) = ?2`;
    if (step.do === "clear") {
      const done = await db
        .prepare(`UPDATE room_agents SET status_reason = NULL, status_at = NULL, status_detail = NULL, attempts = 0, retry_at = NULL WHERE ${same}`)
        .bind(r.ra_id, r.switched_at ?? 0)
        .run();
      n += done.meta.changes;
      continue;
    }
    if (step.do === "retry") {
      // A new launch: its stages start again, a new token and epoch (src/seatSwitch.ts relaunch). The reason stays, so
      // the app says "reconectando sozinho…" until it listens.
      const done = await db
        .prepare(
          `UPDATE room_agents SET switched_at = ?3, runner_at = NULL, started_at = NULL, retry_at = NULL, attempts = coalesce(attempts, 0) + 1
           WHERE ${same} AND retry_at <= ?3`,
        )
        .bind(r.ra_id, r.switched_at ?? 0, now)
        .run();
      if (!done.meta.changes) continue;
      await relaunch(db as unknown as SeatDb, [r.agent_id]);
      n++;
      retried.push(r);
      continue;
    }
    const done = await db
      .prepare(`UPDATE room_agents SET status_reason = ?3, status_at = ?4, retry_at = ?5 WHERE ${same}`)
      .bind(r.ra_id, r.switched_at ?? 0, step.reason, now, step.retry_at)
      .run();
    if (!done.meta.changes) continue;
    n++;
    if (step.reason !== r.status_reason) noted.push({ r, reason: step.reason, down: !!downSince });
    // A session opened by hand that went quiet (no call in SESSION_FRESH, no hub that says it lives) ended: when it calls
    // again it is live again and listens (its switch is still on).
    if (r.managed !== 1 && r.state === "live" && r.working !== 1)
      await db.prepare(`UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'quiet' WHERE id = ?2 AND state = 'live'`).bind(now, r.agent_id).run();
  }
  await Promise.all([
    ...noted.map((o) => track({ DB: db }, "agent_status", { user: scope.email, dims: statusDims(o.r, o.reason, now, { via: opts.via, down: o.down, batch: noted.length }) })),
    ...retried.map((r) =>
      track({ DB: db }, "agent_retry", { user: scope.email, dims: { book: r.book, agent: r.agent_id, machine: r.machine ?? undefined, reason: r.status_reason ?? undefined, attempts: r.attempts + 1, via: opts.via } }),
    ),
  ]);
  return n;
}

/** A machine's runner or hub is here again (its check-in, or its hub socket that asks for the desired list). When it was
 *  last seen more than MACHINE_FRESH ago (a laptop that slept), it is seen now, and each switch of its runner's agents
 *  that is on starts its stages again, so the settle that follows does not fail them on timers from before the sleep.
 *  The switches stay as their person set them (the server never turns one off). The launch (token, epoch) stays: a
 *  Claude that slept in its terminal listens again as the same session, and the runner reopens only a terminal that is
 *  gone (no duplicate). Call it before settleSwitches. Returns how many switches it touched. */
export async function machineBack(db: SettleDb, email: string, machine: string, now = Date.now()): Promise<number> {
  const [m] = (await db.prepare(`SELECT seen_at FROM machines WHERE id = ?1 AND email = ?2`).bind(machine, email).all<{ seen_at: number | null }>()).results;
  const since = m?.seen_at;
  if (!since || now - since <= MACHINE_FRESH) return 0;
  // Only one caller resets the stages for one return (the check-in and the hub socket can come at the same time).
  const won = await db.prepare(`UPDATE machines SET seen_at = ?1 WHERE id = ?2 AND email = ?3 AND seen_at = ?4`).bind(now, machine, email, since).run();
  if (!won.meta.changes) return 0;
  const r = await db
    .prepare(
      `UPDATE room_agents SET switched_at = ?3, runner_at = NULL, started_at = NULL, status_reason = NULL, status_at = NULL, status_detail = NULL, attempts = 0, retry_at = NULL
       WHERE email = ?1 AND on_ = 1 AND ${LIVE_SEAT()} AND coalesce(kind, '') != 'sandbox'
         AND agent_id IN (SELECT e.id FROM agents e WHERE e.email = ?1 AND e.managed = 1 AND coalesce(e.state, '') != 'removed'
           AND coalesce(e.machine_id, room_agents.machine_id) = ?2)`,
    )
    .bind(email, machine, now)
    .run();
  const n = r.meta.changes;
  if (n) await track({ DB: db }, "agent_rearm", { user: email, dims: { machine, n, away_s: ageS(now, since) } });
  return n;
}

/** "Tentar de novo" (POST /api/books/:id/room-agents/:aid/retry): relaunch one of the person's runner agents in the room
 *  now, as a new launch, without touching its switch. Its attempts start again. Returns false when it is not theirs, not
 *  on, or not one a runner opens. */
export async function retryAgent(db: SettleDb, email: string, book: string, agent: string, now = Date.now()): Promise<boolean> {
  const done = await db
    .prepare(
      `UPDATE room_agents SET switched_at = ?4, runner_at = NULL, started_at = NULL, status_reason = NULL, status_at = NULL, status_detail = NULL, attempts = 0, retry_at = NULL
       WHERE agent_id = ?1 AND email = ?2 AND book_id = ?3 AND on_ = 1 AND ${LIVE_SEAT()}
         AND agent_id IN (SELECT id FROM agents WHERE id = ?1 AND managed = 1 AND coalesce(state, '') != 'removed')`,
    )
    .bind(agent, email, book, now)
    .run();
  if (!done.meta.changes) return false;
  await relaunch(db as unknown as SeatDb, [agent]);
  return true;
}
