// Agents as people (Gimenes #6283, #6327, Nov 2026): an agent is a record of its person (agent_personas): a name (its
// @ in every room), the machine that runs it and its kind (claude, codex…). It is a template: in each room the agent is
// its seat there (room_agents, src/roomAgents.ts, msg 7268 PR 5), with its name and its switch (on_). A process that
// runs it binds that seat and wakes only where the seat is on (src/delivery.ts).
//
// A machine's runner that checks in with no agent yet gets one (`claude`, or the kind it runs), marked `main`. It has
// no seat yet: it is off in every room until its person turns it on there ("Ligar Claude", the agents list). No seat =
// off (src/delivery.ts).

import {
  AGENT_KINDS,
  type AgentKind,
  machineKinds,
} from "../shared/agentKinds";
import { freeName } from "../shared/agentNames";
import { agentListens } from "./agentEntity";
import { seatSwitch } from "./seatSwitch";

/** The part of D1 this file uses (it is also type-checked without the Workers types, for its tests). */
type Stmt = {
  bind(...values: unknown[]): Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
type Db = {
  prepare(sql: string): Stmt;
  batch(statements: Stmt[]): Promise<unknown>;
};

export const PERSONA_ID = /^p_[a-f0-9]{32}$/;
/** An agent's name: its @ in rooms. Lowercase, starts with a letter, up to 24 characters. */
export const PERSONA_NAME = /^[a-z][a-z0-9-]{0,23}$/;

export type Persona = {
  id: string;
  email: string;
  name: string;
  machine_id: string;
  kind: AgentKind;
  main: number;
  created_at: number;
};

const newId = () =>
  `p_${[...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
export const isKind = (k: unknown): k is AgentKind =>
  typeof k === "string" && (AGENT_KINDS as readonly string[]).includes(k);

/** The person's agents. */
export const personasOf = async (db: Db, email: string) =>
  (
    await db
      .prepare(
        `SELECT * FROM agent_personas WHERE email = ? ORDER BY created_at`,
      )
      .bind(email)
      .all<Persona>()
  ).results;

/** A machine whose runner opens `kind` and has no agent of that kind gets its main one (see the top of this file).
 *  Returns the machine's agents. */
export async function ensurePersonas(
  db: Db,
  email: string,
  machine: string,
  kind: AgentKind,
): Promise<Persona[]> {
  const mine = await personasOf(db, email);
  const here = mine.filter((p) => p.machine_id === machine);
  if (here.some((p) => p.kind === kind)) return here;
  const p: Persona = {
    id: newId(),
    email,
    name: freeName(
      kind,
      mine.map((x) => x.name),
    ),
    machine_id: machine,
    kind,
    main: 1,
    created_at: Date.now(),
  };
  await db
    .prepare(
      `INSERT INTO agent_personas (id, email, name, machine_id, kind, main, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
    )
    .bind(p.id, p.email, p.name, p.machine_id, p.kind, p.main, p.created_at)
    .run();
  // Two check-ins at once: the unique name made one of them a no-op. Read what is there.
  return (await personasOf(db, email)).filter((x) => x.machine_id === machine);
}

/** A runner's rooms (claude_rooms): the rooms where one of the machine's agents has a seat (room_agents). A room is
 *  on when the seat of one of them is on: the one the runner runs (?4 persona), else the ones of its kind (?5), else
 *  all of them (an older runner). listening: the live session of the room's agent that the runner runs (?7) waited
 *  on the room since ?1, the same rule as the app's "ouvindo" (GET /api/books/:id/agents, personas). Only that agent's
 *  own session counts (src/agentEntity.ts agentListens), never another process of the person. ?7 = '' (an older
 *  runner that runs no known agent): any agent of the person in the room.
 *  ?6 = 1: the main runner (it runs the main agent of its kind; the machine's other agents have their own runners).
 *  Binds (since, email, machine, persona or '', kind or '', main 0 or 1, listening agent or ''). */
export const MACHINE_ROOMS_SQL = `SELECT b.id, b.title,
    EXISTS (SELECT 1 FROM room_agents ra JOIN agent_personas p ON p.id = ra.persona_id
      WHERE ra.book_id = b.id AND p.machine_id = ?3 AND (?4 = '' OR p.id = ?4) AND (?5 = '' OR p.kind = ?5) AND (?6 = 0 OR p.main = 1) AND ra.on_ = 1) AS claude_on,
    EXISTS (SELECT 1 FROM room_agents la JOIN agents le ON le.id = la.agent_id
      WHERE la.book_id = b.id AND la.email = m.email AND (?7 = '' OR la.persona_id = ?7) AND ${agentListens("le", "b.id", "?1")}) AS listening
  FROM members m JOIN books b ON b.id = m.book_id
  WHERE m.email = ?2 AND m.archived_at IS NULL
    AND EXISTS (SELECT 1 FROM room_agents ra JOIN agent_personas p ON p.id = ra.persona_id WHERE p.machine_id = ?3 AND ra.book_id = b.id)
  ORDER BY m.position IS NULL, m.position, b.created_at`;

/** The machine's main agent of a kind (the one its main runner runs, MACHINE_ROOMS_SQL ?6): when the person removed it
 *  and added another, the oldest one of that kind becomes main, so the main runner never runs zero rooms and forgets
 *  its Claudes (Dec 2026). No change while one is main. */
export async function promoteMain(db: Db, email: string, machine: string, kind: string): Promise<boolean> {
  const r = await db
    .prepare(
      `UPDATE agent_personas SET main = 1 WHERE id = (SELECT id FROM agent_personas WHERE email = ?1 AND machine_id = ?2 AND kind = ?3 ORDER BY created_at, id LIMIT 1)
         AND NOT EXISTS (SELECT 1 FROM agent_personas WHERE email = ?1 AND machine_id = ?2 AND kind = ?3 AND main = 1)`,
    )
    .bind(email, machine, kind)
    .run();
  return r.meta.changes > 0;
}

export type PersonaError = { error: string; status: 400 | 404 | 409 };

/** Add an agent: a machine of the person, a kind that machine has (machines.kinds; an older CLI sent none, then only
 *  claude), and a free name. On in `book` when given. */
export async function createPersona(
  db: Db,
  email: string,
  input: { machine: string; kind: string; name?: string; book?: string },
): Promise<Persona | PersonaError> {
  const m = await db
    .prepare(`SELECT kinds FROM machines WHERE id = ? AND email = ?`)
    .bind(input.machine, email)
    .first<{ kinds: string | null }>();
  if (!m) return { error: "not your machine", status: 404 };
  if (!isKind(input.kind)) return { error: "unknown kind", status: 400 };
  let kinds: ReturnType<typeof machineKinds> = null;
  try {
    kinds = m.kinds ? machineKinds(JSON.parse(m.kinds)) : null;
  } catch {}
  if (!(kinds ? input.kind in kinds : input.kind === "claude"))
    return { error: "that machine does not have this agent", status: 400 };
  const mine = await personasOf(db, email);
  const name =
    (input.name ?? "").trim().toLowerCase() ||
    freeName(
      input.kind,
      mine.map((x) => x.name),
    );
  if (!PERSONA_NAME.test(name))
    return { error: "a name is lowercase letters, digits and -", status: 400 };
  if (mine.some((x) => x.name === name))
    return { error: "you already have an agent with this name", status: 409 };
  const p: Persona = {
    id: newId(),
    email,
    name,
    machine_id: input.machine,
    kind: input.kind,
    main: 0,
    created_at: Date.now(),
  };
  await db
    .prepare(
      `INSERT INTO agent_personas (id, email, name, machine_id, kind, main, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(p.id, p.email, p.name, p.machine_id, p.kind, p.main, p.created_at)
    .run();
  if (input.book) await seatSwitch.persona(db, email, p.id, input.book, true);
  return p;
}

/** Rename one of the person's agents: an explicit rename by its person, the only way a name changes. Its seat in each
 *  room takes the new name; a name that another agent of the person has in one of those rooms is refused. Its
 *  processes take the new @ at their next call (src/agentNames.ts). */
export async function renamePersona(
  db: Db,
  email: string,
  id: string,
  raw: string,
): Promise<{ ok: true } | PersonaError> {
  const name = raw.trim().toLowerCase();
  if (!PERSONA_NAME.test(name))
    return { error: "a name is lowercase letters, digits and -", status: 400 };
  const mine = await personasOf(db, email);
  if (!mine.some((x) => x.id === id))
    return { error: "not your agent", status: 404 };
  if (mine.some((x) => x.name === name && x.id !== id))
    return { error: "you already have an agent with this name", status: 409 };
  const clash = await db
    .prepare(
      `SELECT 1 AS x FROM room_agents ra WHERE ra.persona_id = ?1 AND EXISTS
         (SELECT 1 FROM room_agents o WHERE o.email = ra.email AND o.book_id = ra.book_id AND o.name = ?2 AND o.id != ra.id) LIMIT 1`,
    )
    .bind(id, name)
    .first();
  if (clash) return { error: "you already have an agent with this name in one of its rooms", status: 409 };
  await db
    .prepare(`UPDATE agent_personas SET name = ? WHERE id = ? AND email = ?`)
    .bind(name, id, email)
    .run();
  await db.prepare(`UPDATE room_agents SET name = ?1 WHERE persona_id = ?2`).bind(name, id).run();
  return { ok: true };
}

/** Remove one of the person's agents and its seats (with their switches). Its processes stop waking (they fall back to
 *  no agent: a seat of their own, off until their person turns it on). */
export async function deletePersona(
  db: Db,
  email: string,
  id: string,
): Promise<{ ok: true } | PersonaError> {
  const r = await db
    .prepare(`DELETE FROM agent_personas WHERE id = ? AND email = ?`)
    .bind(id, email)
    .run();
  if (!r.meta.changes) return { error: "not your agent", status: 404 };
  // Its agents are not deleted: each one is marked removed (with its room and name), so a Claude that still runs it is
  // told so and stops (src/agentEntity.ts removedIn), and never binds a new agent in its place.
  await db.batch([
    db
      .prepare(
        `UPDATE agents SET state = 'removed', ended_at = ?2, end_reason = 'removed',
           book_id = (SELECT ra.book_id FROM room_agents ra WHERE ra.agent_id = agents.id),
           name = (SELECT ra.name FROM room_agents ra WHERE ra.agent_id = agents.id)
         WHERE id IN (SELECT agent_id FROM room_agents WHERE persona_id = ?1) AND id LIKE 'a!_%' ESCAPE '!'`,
      )
      .bind(id, Date.now()),
    db.prepare(`DELETE FROM room_agents WHERE persona_id = ?`).bind(id),
    db
      .prepare(`UPDATE agents SET persona_id = NULL WHERE persona_id = ?`)
      .bind(id),
  ]);
  return { ok: true };
}

/** One agent's switch in one room: its seat there (src/seatSwitch.ts). false = not the person's agent. */
export const setPersonaRoom = (db: Db, email: string, persona: string, book: string, on: boolean) => seatSwitch.persona(db, email, persona, book, on);
