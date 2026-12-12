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
//
// Each switch it turns off is an `agent_off` event (src/track.ts): the reason, who ran the settle (`via`), and how old
// each stage was. The row keeps only the last reason, and a switch turned on again clears it, so the events are the
// history of why agents stop during the day (Dec 2026).

import { agentStage, type AgentStageReason } from "../shared/agentStage";
import { agentListens, agentWorking, SESSION_FRESH } from "./agentEntity";
import { MACHINE_FRESH } from "./delivery";
import { reconciles } from "./desiredState";
import { LIVE_SEAT } from "./liveSeat";
import { relaunch, type SeatDb } from "./seatSwitch";
import { track } from "./track";

// A managed agent (its machine's runner opens it) that ran and whose session ended cleanly while its machine is online
// used to go off with reason 'ended' and stay off until a person flipped its switch (src/agentEntity.ts rearm only
// re-arms agents opened by hand, managed = 0). An always-on managed Codex ("codex resume") that is meant to keep
// listening was turned off the moment it finished a turn-batch (Codex exits → the hub reports it ended, src/agentPresence.ts
// applyLiveSessions). Instead of switching it off, settleSwitches now relaunches it in place (epoch + 1 and a new nonce,
// the same new launch a switch makes, src/seatSwitch.ts relaunch): its switch stays on, so it stays in the machine's
// desired list and the runner reopens it with `codex resume`/`claude --resume`. The offline/sleep path ('offline',
// 'reconnecting') and an agent opened by hand are untouched (epics c8e35912, 182962fb).
//
// Anti-thrash: a clean end that relaunches can loop (resume → concludes at once → exits → ended → relaunch → …). A
// managed agent is relaunched at most REARM_MAX times per REARM_WINDOW (room_agents.rearm_at, rearm_n; a person turning
// the switch on clears them, src/seatSwitch.ts flip). Past that it falls back to the old behavior — the switch goes off —
// but with the distinct reason 'ended_thrash', so a spinning agent is diagnosable and does not loop forever.

/** At most this many clean-end relaunches of a managed agent per REARM_WINDOW before it is left off ('ended_thrash'). */
export const REARM_MAX = 3;
/** The window the re-arm count is measured in. */
export const REARM_WINDOW = 10 * 60_000;
/** The off reason when the re-arm budget is spent: a free-text reason (like 'channel_failing'), not an AgentStageReason,
 *  so it shows the switch off with no specific text (src/api.ts) and never loops. */
export const REARM_THRASH_REASON = "ended_thrash";

/** The reason a settle writes to room_agents.off_reason: a stage reason, or the thrash fallback. */
export type SettleOffReason = AgentStageReason | typeof REARM_THRASH_REASON;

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
  rearm_at: number | null;
  rearm_n: number | null;
};

/** The SQL of the switches that are on in the scope (binds: email, book or machine, since). */
const settleSql = (scope: SettleScope) => `SELECT ra.id AS ra_id, ra.agent_id, ra.book_id AS book, coalesce(e.machine_id, ra.machine_id) AS machine, ra.switched_at, ra.runner_at, ra.started_at,
    ra.rearm_at, ra.rearm_n, coalesce(e.managed, 0) AS managed, e.state, e.end_reason, e.started_at AS bound_at, e.ended_at, (e.state = 'live' AND e.conn_id IS NOT NULL) AS bound,
    x.seen_at AS machine_seen, x.runner_v, ${agentListens("e", "ra.book_id", "?3")} AS listening, ${agentWorking("e", "?3")} AS working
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

/** Who ran the settle: the app's list of the room's agents, the runner's check-in (claude_rooms), or the hub socket. */
export type SettleVia = "app" | "checkin" | "hub";

/** Seconds from `t` to `now`, when `t` is known. */
const ageS = (now: number, t: number | null) => (t ? Math.round((now - t) / 1000) : undefined);

/** The dims of an `agent_off` event: the reason, and how old each stage of the switch was when it went off. Pure (tested). */
export function offDims(r: SettleRow, reason: SettleOffReason, now: number, o: { via?: SettleVia; down: boolean; batch: number }) {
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
    // How many switches this settle turned off: one machine-wide event turns off many at once.
    batch: o.batch,
  };
}

/** Turn off the switches in `scope` whose agent does not listen and is past its time limit, with the reason. Returns how
 *  many it turned off (the caller pokes the apps and the machine's runner when any). Each one is an `agent_off` event. */
export async function settleSwitches(
  db: SettleDb,
  scope: SettleScope,
  now = Date.now(),
  opts: { downSince?: (machine: string) => number | null; via?: SettleVia } = {},
): Promise<number> {
  const where = "book" in scope ? scope.book : scope.machine;
  const rows = (await db.prepare(settleSql(scope)).bind(scope.email, where, now - SESSION_FRESH).all<SettleRow>()).results;
  let n = 0;
  const off: { r: SettleRow; reason: SettleOffReason; down: boolean }[] = [];
  const rearmed: { r: SettleRow; count: number }[] = [];
  for (const r of rows) {
    const downSince = r.machine ? opts.downSince?.(r.machine) : null;
    const reason = settleReason(r, now, downSince);
    if (!reason) continue;
    // A managed agent that ran and whose session ended cleanly while its machine is online: relaunch it in place
    // (codex resume) instead of switching it off, so an always-on agent keeps listening. The offline/sleep path
    // ('offline', 'reconnecting') never reaches here as 'ended'. Bounded against a resume→end→resume loop.
    const online = !!r.machine_seen && now - r.machine_seen < MACHINE_FRESH && !downSince;
    if (reason === "ended" && r.managed === 1 && online) {
      const inWindow = !!r.rearm_at && now - r.rearm_at <= REARM_WINDOW;
      const count = (inWindow ? (r.rearm_n ?? 0) : 0) + 1;
      if (count <= REARM_MAX) {
        // Keep the switch on (it stays in the machine's desired list) and start a new launch: epoch + 1 and a new nonce
        // (relaunch), the opening stages reset, so the runner reopens its terminal and resumes the conversation. The
        // switched_at guard makes this act only on the turn on we read (a switch flip meanwhile is not touched).
        const done = await db
          .prepare(
            `UPDATE room_agents SET switched_at = ?1, runner_at = NULL, started_at = NULL, off_reason = NULL, off_at = NULL,
               rearm_at = ?2, rearm_n = ?3 WHERE id = ?4 AND on_ = 1 AND coalesce(switched_at, 0) = ?5`,
          )
          .bind(now, inWindow ? r.rearm_at : now, count, r.ra_id, r.switched_at ?? 0)
          .run();
        if (!done.meta.changes) continue;
        await relaunch(db as unknown as SeatDb, [r.agent_id]);
        n++;
        rearmed.push({ r, count });
        continue;
      }
      // The re-arm budget is spent: fall back to switching off, with a distinct reason so it is diagnosable.
    }
    const offReason: SettleOffReason = reason === "ended" && r.managed === 1 && online ? REARM_THRASH_REASON : reason;
    // Only this turn on: a switch turned on again meanwhile (switched_at moved) is not touched.
    const done = await db
      .prepare(`UPDATE room_agents SET on_ = 0, off_reason = ?1, off_at = ?2 WHERE id = ?3 AND on_ = 1 AND coalesce(switched_at, 0) = ?4`)
      .bind(offReason, now, r.ra_id, r.switched_at ?? 0)
      .run();
    if (!done.meta.changes) continue;
    n++;
    off.push({ r, reason: offReason, down: !!downSince });
    // A session opened by hand that went quiet (no call in SESSION_FRESH, no hub that says it lives) ended: when it calls
    // again it is live again and its switch comes back on (src/agentEntity.ts refresh, rearm).
    if (r.managed !== 1 && r.state === "live" && r.working !== 1)
      await db.prepare(`UPDATE agents SET state = 'ended', ended_at = ?1, end_reason = 'quiet' WHERE id = ?2 AND state = 'live'`).bind(now, r.agent_id).run();
  }
  await Promise.all([
    ...off.map((o) => track({ DB: db }, "agent_off", { user: scope.email, dims: offDims(o.r, o.reason, now, { via: opts.via, down: o.down, batch: off.length }) })),
    // A relaunch keeps the switch on: it is an `agent_rearm` event (not `agent_off`), so a loop is visible in the data.
    ...rearmed.map(({ r, count }) =>
      track({ DB: db }, "agent_rearm", {
        user: scope.email,
        dims: { via: opts.via, book: r.book, agent: r.agent_id, machine: r.machine ?? undefined, state: r.state ?? undefined, end_reason: r.end_reason ?? undefined, count, ended_s: ageS(now, r.ended_at) },
      }),
    ),
  ]);
  return n;
}
