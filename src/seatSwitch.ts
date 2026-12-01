// The delivery switches (msg 7268, PR 5): every switch of the app ("Ligar Claude", an agent, a computer, a sandbox, a
// session) and switch_claude write the seats' on_ (room_agents, src/roomAgents.ts) and nothing else. Apart from
// src/roomAgents.ts so src/personas.ts (type-checked without the Workers types) can use it.

import { baseName, freeName } from "../shared/agentNames";

/** A seat's nonce (DECO_CHAT_SEAT, src/roomAgents.ts runnerSeats). */
const newNonce = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The part of D1 that the switches use (src/personas.ts and its tests run them without the Workers types). */
type Stmt = { bind(...values: unknown[]): Stmt; first<T = unknown>(): Promise<T | null>; all<T = unknown>(): Promise<{ results: T[] }>; run(): Promise<{ meta: { changes: number } }> };
export type SeatDb = { prepare(sql: string): Stmt };

/** A seat with no process yet for one of the person's agents (persona), a sandbox or a session: its own name when it is
 *  free in the room, else the first free one after it. Returns its id. A seat that exists for it (the same persona, the
 *  same sandbox, the same session) is not made again: its id. */
export async function ensureSeat(
  db: SeatDb,
  s: { email: string; book: string; name: string; kind: string; machine: string | null; persona?: string | null; agent?: string | null; role?: string | null; on: boolean },
): Promise<string | null> {
  const mine = () =>
    s.persona
      ? db.prepare(`SELECT id FROM room_agents WHERE book_id = ? AND persona_id = ?`).bind(s.book, s.persona)
      : s.agent
        ? db.prepare(`SELECT id FROM room_agents WHERE book_id = ? AND agent_id = ?`).bind(s.book, s.agent)
        : db.prepare(`SELECT id FROM room_agents WHERE book_id = ? AND email = ? AND machine_id IS ? AND kind = ?`).bind(s.book, s.email, s.machine, s.kind);
  for (let i = 0; i < 4; i++) {
    const had = await mine().first<{ id: string }>();
    if (had) return had.id;
    const taken = (await db.prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ?`).bind(s.email, s.book).all<{ name: string }>()).results.map((r) => r.name);
    const id = crypto.randomUUID();
    const r = await db
      .prepare(
        `INSERT INTO room_agents (id, email, book_id, machine_id, agent_id, name, kind, role, persona_id, on_, epoch, lease_at, bound_at, seat_nonce, switched_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      )
      .bind(id, s.email, s.book, s.machine, s.agent ?? null, freeName(s.name, taken), s.kind, s.role ?? null, s.persona ?? null, s.on ? 1 : 0, s.agent ? Date.now() : null, s.agent ? Date.now() : null, s.persona ? newNonce() : null, s.on ? Date.now() : null)
      .run();
    if (r.meta.changes) return id;
  }
  return null;
}

/** A switch turned on starts the seat's opening stages again (shared/agentStage.ts): when it went on, and no runner
 *  or process yet for that turn. Off keeps them. ?1 = on (0 or 1), ?2 = now. */
const STAGES = `switched_at = CASE WHEN ?1 = 1 THEN ?2 ELSE switched_at END, runner_at = CASE WHEN ?1 = 1 THEN NULL ELSE runner_at END,
  started_at = CASE WHEN ?1 = 1 THEN NULL ELSE started_at END`;

/** The delivery switches of the app and of switch_claude: each writes room_agents.on_ (and its opening stages) and
 *  nothing else. */
export const seatSwitch = {
  /** One of the person's agents (persona) in the room: its seat; on and none yet = a new one (the runner then opens it
   *  there). false = not the person's agent. */
  async persona(db: SeatDb, email: string, persona: string, book: string, on: boolean): Promise<boolean> {
    const p = await db.prepare(`SELECT name, kind, machine_id FROM agent_personas WHERE id = ? AND email = ?`).bind(persona, email).first<{ name: string; kind: string; machine_id: string | null }>();
    if (!p) return false;
    const r = await db.prepare(`UPDATE room_agents SET on_ = ?1, ${STAGES} WHERE book_id = ?3 AND persona_id = ?4`).bind(on ? 1 : 0, Date.now(), book, persona).run();
    if (!r.meta.changes && on) await ensureSeat(db, { email, book, name: p.name, kind: p.kind, machine: p.machine_id, persona, on });
    return true;
  },
  /** A computer (or a sandbox, `sb_<id>`) of the person in the room: every seat on it. On also gives a seat to each of
   *  the person's agents on that computer that has none here (as the app shows at once, web/features/agents/room.ts delivery).
   *  A sandbox with no seat yet gets one (its name), so the switch is kept. */
  async machine(db: SeatDb, email: string, machine: string, book: string, on: boolean, sandboxName?: string): Promise<void> {
    const r = await db.prepare(`UPDATE room_agents SET on_ = ?1, ${STAGES} WHERE book_id = ?3 AND email = ?4 AND machine_id = ?5`).bind(on ? 1 : 0, Date.now(), book, email, machine).run();
    if (sandboxName !== undefined) {
      if (!r.meta.changes) await ensureSeat(db, { email, book, name: sandboxName || "sandbox", kind: "sandbox", machine, on });
      return;
    }
    if (!on) return;
    const here = (await db.prepare(`SELECT id, name, kind FROM agent_personas WHERE email = ? AND machine_id = ?`).bind(email, machine).all<{ id: string; name: string; kind: string }>()).results;
    for (const p of here) await ensureSeat(db, { email, book, name: p.name, kind: p.kind, machine, persona: p.id, on: true });
    // A computer with no agent and no seat here: one free seat with no process keeps its switch on. The next session
    // opened by hand there follows it (src/delivery.ts seatOn) and, named claude, takes it (claimSeat).
    if (!r.meta.changes && !here.length) await ensureSeat(db, { email, book, name: "claude", kind: "claude", machine, on: true });
  },
  /** One session (an agent id) of the person in the room: its seat, made when it has none (its first free name). A
   *  process of one of the person's agents has that agent's seat, so this is that agent's switch too. A sandbox's
   *  session follows its sandbox ("sandbox"). */
  async agent(db: SeatDb, email: string, agent: string, book: string, on: boolean): Promise<boolean | "sandbox"> {
    const ag = await db.prepare(`SELECT client, machine_id, role FROM agents WHERE id = ? AND email = ?`).bind(agent, email).first<{ client: string | null; machine_id: string | null; role: string | null }>();
    if (!ag) return false;
    if (ag.machine_id?.startsWith("sb_")) return "sandbox";
    const r = await db.prepare(`UPDATE room_agents SET on_ = ?1, ${STAGES} WHERE book_id = ?3 AND email = ?4 AND agent_id = ?5`).bind(on ? 1 : 0, Date.now(), book, email, agent).run();
    if (!r.meta.changes) await ensureSeat(db, { email, book, name: ag.role || baseName(ag.client), kind: baseName(ag.client), machine: ag.machine_id, agent, role: ag.role, on });
    return true;
  },
  /** "Ligar Claude" / "Desligar" (POST /api/books/:id/claude, switch_claude). On: the seats of the person's main
   *  agents (made when missing) and of their sessions opened by hand in the room. Off: every seat of theirs there but a
   *  sandbox's, so "a seat of yours here is on" (the app's claude_on) is false after it. `every`: all the person's seats
   *  in the room (sandboxes and every agent too). */
  async mine(db: SeatDb, email: string, book: string, on: boolean, every = false): Promise<void> {
    await db
      .prepare(
        `UPDATE room_agents SET on_ = ?1, ${STAGES} WHERE book_id = ?3 AND email = ?4 AND (?5 = 1 OR (coalesce(kind, '') != 'sandbox'
           AND (?1 = 0 OR persona_id IS NULL OR persona_id IN (SELECT id FROM agent_personas WHERE email = ?4 AND main = 1))))`,
      )
      .bind(on ? 1 : 0, Date.now(), book, email, every ? 1 : 0)
      .run();
    if (!on) return;
    const mains = (await db.prepare(`SELECT id, name, kind, machine_id FROM agent_personas WHERE email = ? AND (main = 1 OR ? = 1)`).bind(email, every ? 1 : 0).all<{ id: string; name: string; kind: string; machine_id: string | null }>()).results;
    for (const p of mains) await ensureSeat(db, { email, book, name: p.name, kind: p.kind, machine: p.machine_id, persona: p.id, on: true });
    // A computer of the person (seen in the last 14 days, as the app lists them) with no seat here: its free seat, as
    // its own switch would make (machine above), so the sessions opened by hand there are on too.
    const bare = (
      await db
        .prepare(
          `SELECT id FROM machines x WHERE x.email = ?1 AND x.seen_at > ?3
             AND NOT EXISTS (SELECT 1 FROM room_agents ra WHERE ra.book_id = ?2 AND ra.email = ?1 AND ra.machine_id = x.id)`,
        )
        .bind(email, book, Date.now() - 14 * 86400_000)
        .all<{ id: string }>()
    ).results;
    for (const m of bare) await ensureSeat(db, { email, book, name: "claude", kind: "claude", machine: m.id, on: true });
  },
};
