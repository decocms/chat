// The delivery switches (msg 7268, PR 5): every switch of the app (an agent, a computer, a sandbox, "Ligar Claude") and
// switch_claude write the agents' on_ (room_agents, src/roomAgents.ts) and nothing else. The machine's desired list
// (src/desiredState.ts) reads them: an agent that a runner opens and that is on runs on its machine.
//
// A switch that turns an agent on (it was off) starts a new launch: its opening stages start again, and the agent gets
// a new launch token and launch epoch, so its runner opens it fresh and a Claude of an older launch cannot bind it.

import { baseName } from "../shared/agentNames";
import { createRoomAgent, type AgentDb } from "./agentEntity";
import { NEW_NONCE_SQL } from "./desiredState";
import { LIVE_SEAT } from "./liveSeat";

/** The part of D1 that the switches use (their tests run them without the Workers types). */
type Stmt = { bind(...values: unknown[]): Stmt; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type SeatDb = { prepare(sql: string): Stmt };

/** An agent (and its room row, src/agentEntity.ts) with no session yet, for a sandbox, a connection, or a machine's
 *  runner (managed): its own name when it is free for the person in the room, else the first free one after it. Returns
 *  its room row id. One that exists for it (the same connection; the same machine and kind) is not made again. */
export async function ensureSeat(
  db: SeatDb,
  s: { email: string; book: string; name: string; kind: string; machine: string | null; agent?: string | null; role?: string | null; managed?: boolean; on: boolean },
): Promise<string | null> {
  const mine = () =>
    s.agent
      ? db.prepare(`SELECT ra.id FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ? AND e.conn_id = ? AND ${LIVE_SEAT("ra")}`).bind(s.book, s.agent)
      : db
          .prepare(`SELECT ra.id FROM room_agents ra JOIN agents e ON e.id = ra.agent_id WHERE ra.book_id = ? AND ra.email = ? AND ra.machine_id IS ? AND ra.kind = ? AND coalesce(e.managed, 0) = ? AND ${LIVE_SEAT("ra")}`)
          .bind(s.book, s.email, s.machine, s.kind, s.managed ? 1 : 0);
  const had = await mine().first<{ id: string }>();
  if (had) return had.id;
  const made = await createRoomAgent(db as unknown as AgentDb, {
    email: s.email,
    book: s.book,
    name: s.name,
    kind: s.kind,
    machine: s.machine,
    role: s.role ?? null,
    on: s.on,
    managed: !!s.managed,
    conn: s.agent ?? null,
    existing: async () => ((await mine().first<{ id: string }>()) ? ({} as never) : null),
  });
  return made?.room_agent_id ?? (await mine().first<{ id: string }>())?.id ?? null;
}

/** Turn the room rows that `where` picks on or off (binds after ?2: `binds`). On: each one that was off starts its
 *  opening stages again and gets a new launch (token and epoch). Its person's switch clears the status and the retries
 *  (src/switchSettle.ts). Only this writes on_: the server never turns a switch off by itself. Returns how many rows
 *  matched. */
async function flip(db: SeatDb, where0: string, binds: unknown[], on: boolean, now = Date.now()): Promise<number> {
  // On: only an agent that a runner opens, or one opened by hand whose session lives (owner, msg 7481: the on switch only works for
  // managed agents). A session opened by hand that is down cannot be turned on: it is reopened in its terminal.
  // Correlated on the seat's own agent (the agents primary key): `agent_id IN (SELECT id FROM agents WHERE …)` read every
  // agents row on each run (~12.6k rows read in production; D1 bills rows read). scripts/seat-switch.test.ts checks it.
  const live = `(${where0}) AND ${LIVE_SEAT()}`;
  const where = on ? `${live} AND EXISTS (SELECT 1 FROM agents a WHERE a.id = room_agents.agent_id AND (${CAN_TURN_ON}))` : live;
  const turned = on
    ? (await db.prepare(`SELECT agent_id FROM room_agents WHERE (${where}) AND on_ = 0`).bind(1, now, ...binds).all<{ agent_id: string }>()).results.map((r) => r.agent_id)
    : [];
  const r = await db
    .prepare(
      `UPDATE room_agents SET on_ = ?1, switched_at = CASE WHEN ?1 = 1 AND on_ = 0 THEN ?2 ELSE switched_at END,
         runner_at = CASE WHEN ?1 = 1 AND on_ = 0 THEN NULL ELSE runner_at END, started_at = CASE WHEN ?1 = 1 AND on_ = 0 THEN NULL ELSE started_at END,
         off_reason = NULL, off_at = NULL, off_detail = NULL, status_reason = NULL, status_at = NULL, status_detail = NULL, attempts = 0, retry_at = NULL
       WHERE ${where}`,
    )
    .bind(on ? 1 : 0, now, ...binds)
    .run();
  if (turned.length) await relaunch(db, turned);
  return r.meta.changes;
}

/** A new launch of these agents (managed ones only): a new token and the next epoch. The runner reopens them. */
export async function relaunch(db: SeatDb, agents: string[]): Promise<void> {
  for (let i = 0; i < agents.length; i += 50) {
    const part = agents.slice(i, i + 50);
    await db
      .prepare(`UPDATE agents SET launch_epoch = coalesce(launch_epoch, 0) + 1, nonce = ${NEW_NONCE_SQL} WHERE managed = 1 AND id IN (${part.map(() => "?").join(",")})`)
      .bind(...part)
      .run();
  }
}

/** The SQL condition on `agents` for an agent that a switch may turn on: a runner opens it (managed), or it was opened by
 *  hand and its session lives (the sandbox's agents follow their sandbox, never refused here). Its columns are bare: use
 *  it only where `agents` is the innermost table (its `kind` is the agent's, not the room row's). */
export const CAN_TURN_ON = `coalesce(managed, 0) = 1 OR (state = 'live' AND conn_id IS NOT NULL) OR coalesce(kind, '') = 'sandbox'`;

/** The delivery switches of the app and of switch_claude: each writes room_agents.on_ (and its opening stages). */
export const seatSwitch = {
  /** One agent of the person in the room, by its id (`a_…`): false = not theirs; "down" = opened by hand and its session
   *  does not run (it cannot be turned on: its person reopens it in its terminal, or removes it). */
  async row(db: SeatDb, email: string, agent: string, book: string, on: boolean): Promise<boolean | "down"> {
    const where = `agent_id = ?3 AND email = ?4 AND book_id = ?5 AND coalesce(kind, '') != 'sandbox'`;
    if ((await flip(db, where, [agent, email, book], on)) > 0) return true;
    if (!on) return false;
    const mine = await db.prepare(`SELECT 1 AS x FROM room_agents WHERE agent_id = ? AND email = ? AND book_id = ? AND ${LIVE_SEAT()}`).bind(agent, email, book).first();
    return mine ? "down" : false;
  },
  /** A computer (or a sandbox, `sb_<id>`) of the person in the room: every agent on it. On with none: a new agent of
   *  that computer (claude), which its runner opens. A sandbox with no row yet gets one (its name), so its switch is kept. */
  async machine(db: SeatDb, email: string, machine: string, book: string, on: boolean, sandboxName?: string): Promise<void> {
    const n = await flip(db, `book_id = ?3 AND email = ?4 AND machine_id = ?5`, [book, email, machine], on);
    if (n || !on) return;
    if (sandboxName !== undefined) await ensureSeat(db, { email, book, name: sandboxName || "sandbox", kind: "sandbox", machine, on });
    else await ensureSeat(db, { email, book, name: "claude", kind: "claude", machine, managed: true, on: true });
  },
  /** One session (a connection id) of the person in the room: the agent it runs there, made when it has none (its first
   *  free name). A sandbox's session follows its sandbox ("sandbox"). */
  async agent(db: SeatDb, email: string, agent: string, book: string, on: boolean): Promise<boolean | "sandbox" | "down"> {
    if (agent.startsWith("a_")) return seatSwitch.row(db, email, agent, book, on);
    const ag = await db.prepare(`SELECT client, machine_id, role FROM agents WHERE id = ? AND email = ?`).bind(agent, email).first<{ client: string | null; machine_id: string | null; role: string | null }>();
    if (!ag) return false;
    if (ag.machine_id?.startsWith("sb_")) return "sandbox";
    const n = await flip(db, `book_id = ?3 AND email = ?4 AND agent_id IN (SELECT id FROM agents WHERE conn_id = ?5)`, [book, email, agent], on);
    // Its agent here was opened by hand and its session does not run (it keeps its conn_id): it is not turned on, and
    // ensureSeat would find it and say it worked.
    if (!n && on) {
      const down = await db
        .prepare(`SELECT 1 AS x FROM room_agents WHERE book_id = ? AND email = ? AND ${LIVE_SEAT()} AND agent_id IN (SELECT id FROM agents WHERE conn_id = ? AND NOT (${CAN_TURN_ON}))`)
        .bind(book, email, agent)
        .first();
      if (down) return "down";
    }
    if (!n) await ensureSeat(db, { email, book, name: ag.role || baseName(ag.client), kind: baseName(ag.client), machine: ag.machine_id, agent, role: ag.role, on });
    return true;
  },
  /** "Ligar Claude" / "Desligar" (POST /api/books/:id/claude, switch_claude): every agent of the person in the room but
   *  a sandbox (`every`: the sandboxes too). On with no agent here: a new agent (claude) on the person's computer whose
   *  runner checked in last, which that runner opens. */
  async mine(db: SeatDb, email: string, book: string, on: boolean, every = false): Promise<void> {
    const n = await flip(db, `book_id = ?3 AND email = ?4 AND (?5 = 1 OR coalesce(kind, '') != 'sandbox')`, [book, email, every ? 1 : 0], on);
    if (n || !on) return;
    const m = await db
      .prepare(`SELECT id FROM machines WHERE email = ? AND seen_at > ? AND coalesce(kind, '') != 'cli' ORDER BY seen_at DESC LIMIT 1`)
      .bind(email, Date.now() - 14 * 86400_000)
      .first<{ id: string }>();
    if (m) await ensureSeat(db, { email, book, name: "claude", kind: "claude", machine: m.id, managed: true, on: true });
  },
};
