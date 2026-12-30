// Your agents in a room, as the app changes them (owner, Dec 2026): add one for a machine, rename it, remove it. An agent
// lives in one room (src/agentEntity.ts): these act on that one agent. Every agent of the list can be renamed and removed,
// the ones a runner opens (managed) and the ones a session opened by hand (standalone), while they run or while their
// machine is offline. The machine applies it through its desired list (src/desiredState.ts): a removed agent leaves the
// list and its runner closes its terminal; its Claude is refused at its next call ("@name was removed"). A renamed agent
// keeps running: its next read_room says its new name (you_are).

import { isKind, machineKinds } from "../shared/agentKinds";
import { freeName } from "../shared/agentNames";
import { agentClashes } from "../shared/refs";
import { createRoomAgent, type AgentDb } from "./agentEntity";
import { namesRoom, type NamesDb } from "./refsNames";
import { LIVE_SEAT } from "./liveSeat";
import { AGENT_NAME_REMEMBER } from "./roomAgents";
import { avatarProblem, putAvatar, type PictureStore } from "./avatarStore";

type Stmt = {
  bind(...values: unknown[]): Stmt;
  first<T = unknown>(): Promise<T | null>;
  all<T = unknown>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta: { changes: number } }>;
};
export type AdminDb = { prepare(sql: string): Stmt; batch(statements: Stmt[]): Promise<unknown> };

/** An agent's name: its @ in the room. Lowercase, starts with a letter, up to 24 characters. */
export const AGENT_NAME = /^[a-z][a-z0-9-]{0,23}$/;
export type AdminError = { error: string; status: 400 | 404 | 409 };

const nameError = { error: "a name is lowercase letters, digits and -", status: 400 } as const;
const takenError = { error: "you already have an agent with this name in this room", status: 409 } as const;
const notYours = { error: "not your agent", status: 404 } as const;
/** Refs plan PR 3, checks 1 and 2: `@<name>-<your handle>` would read as a member's @handle or another agent here. */
const clashError = { error: "this name would read like another person or agent in this room", status: 409 } as const;

/** Add an agent in a room for one of your machines: a kind that machine has (machines.kinds; an older CLI sent none,
 *  then only claude) and a name free for you in the room (none = the kind, then kind-2…). It is on: the machine's runner
 *  opens it. */
export async function addAgent(
  db: AdminDb,
  email: string,
  input: { book: string; machine: string; kind: string; name?: string },
): Promise<{ id: string; name: string } | AdminError> {
  const m = await db.prepare(`SELECT kinds FROM machines WHERE id = ? AND email = ?`).bind(input.machine, email).first<{ kinds: string | null }>();
  if (!m) return { error: "not your machine", status: 404 };
  if (!isKind(input.kind)) return { error: "unknown kind", status: 400 };
  let kinds: ReturnType<typeof machineKinds> = null;
  try {
    kinds = m.kinds ? machineKinds(JSON.parse(m.kinds)) : null;
  } catch {}
  if (!(kinds ? input.kind in kinds : input.kind === "claude")) return { error: "that machine does not have this agent", status: 400 };
  const taken = (await db.prepare(`SELECT name FROM room_agents WHERE email = ? AND book_id = ? AND ${LIVE_SEAT()}`).bind(email, input.book).all<{ name: string }>()).results.map((r) => r.name);
  const asked = (input.name ?? "").trim().toLowerCase();
  const names = await namesRoom(db as unknown as NamesDb, input.book);
  const clashes = (n: string) => agentClashes(names, { email, name: n }).length > 0;
  const name = asked || freeName(input.kind, taken, clashes);
  if (!AGENT_NAME.test(name)) return nameError;
  if (taken.includes(name)) return takenError;
  if (clashes(name)) return clashError;
  const made = await createRoomAgent(db as unknown as AgentDb, { email, book: input.book, name, kind: input.kind, machine: input.machine, on: true, managed: true, exact: true });
  if (!made) return takenError;
  return { id: made.id, name: made.name };
}

/** One of your agents in the room, by its id (`a_…`). Not a sandbox's (its sandbox names and removes it). */
const agentIn = (db: AdminDb, email: string, book: string, id: string) =>
  db
    .prepare(`SELECT ra.id AS row_id, ra.name, ra.kind FROM room_agents ra WHERE ra.agent_id = ? AND ra.email = ? AND ra.book_id = ? AND coalesce(ra.kind, '') != 'sandbox' AND ${LIVE_SEAT("ra")}`)
    .bind(id, email, book)
    .first<{ row_id: string; name: string; kind: string | null }>();

/** Rename one of your agents in the room: the name must be free for you there. Its process keeps running; the route
 *  wakes its listen, which says it was renamed, and its next read_room has the new name and `you_are.renamed_from`
 *  (Gimenes #9182). Also while it runs or its machine is offline. */
export async function renameAgent(db: AdminDb, email: string, book: string, id: string, raw: string): Promise<{ ok: true; name: string } | AdminError> {
  const name = raw.trim().toLowerCase().replace(/^@/, "");
  if (!AGENT_NAME.test(name)) return nameError;
  const a = await agentIn(db, email, book, id);
  if (!a) return notYours;
  if (a.name === name) return { ok: true, name };
  const clash = await db.prepare(`SELECT 1 AS x FROM room_agents WHERE email = ? AND book_id = ? AND name = ? AND id != ? AND ${LIVE_SEAT()}`).bind(email, book, name, a.row_id).first();
  if (clash) return takenError;
  if (agentClashes(await namesRoom(db as unknown as NamesDb, book), { id: a.row_id, email, name }).length) return clashError;
  try {
    await db.prepare(`UPDATE room_agents SET name = ? WHERE id = ?`).bind(name, a.row_id).run();
    // Both names stay the agent's (src/roomAgents.ts agent_names): a tag with the old one still links to it. Never fails the rename.
    const now = Date.now();
    await db
      .batch([
        db.prepare(AGENT_NAME_REMEMBER).bind(id, book, email, a.name, now),
        db.prepare(AGENT_NAME_REMEMBER).bind(id, book, email, name, now),
      ])
      .catch((e) => console.error("agent_names", String(e)));
  } catch {
    return takenError; // the unique index (room_agents_name) lost a race
  }
  return { ok: true, name };
}

/** Remove one of your agents from the room. Its agent row stays as `removed` with its room, so the Claude that runs it is
 *  told so and stops (src/agentEntity.ts removedIn). Its room row stays too, removed (soft delete, refs plan PR 4b:
 *  removed_at, off): it keeps the agent's name and owner for old messages and the stop text, and every reader of the
 *  live seats leaves it out (src/liveSeat.ts), so it leaves its machine's desired list at once and its name is free. One that a runner opens (managed) enters its kill list (src/desiredState.ts killFor: the runner
 *  kills its process tree; a session opened by hand stops at its next call instead). The app shows the managed one as stopping until the runner reports it killed, or why the kill failed (src/api.ts `stopping`). Also
 *  while it runs or its machine is offline. */
export async function removeAgent(db: AdminDb, email: string, book: string, id: string, now = Date.now()): Promise<{ ok: true } | AdminError> {
  const a = await agentIn(db, email, book, id);
  if (!a) return notYours;
  await db.batch([
    db
      .prepare(`UPDATE agents SET state = 'removed', ended_at = ?1, end_reason = 'removed', end_error = NULL, book_id = ?2 WHERE id = ?3 AND email = ?4`)
      .bind(now, book, id, email),
    db.prepare(`UPDATE room_agents SET removed_at = ?1, on_ = 0 WHERE id = ?2 AND ${LIVE_SEAT()}`).bind(now, a.row_id),
  ]);
  return { ok: true };
}

/** The R2 key of an agent's picture (one per agent, `a_…`, which lives in one room). */
export const agentAvatarKey = (agent: string) => `agent-avatars/${agent}`;
/** Set (or, with null, clear) the picture of one of your agents. It goes in R2 and its version in the seat's `avatar`
 *  column, which the room's roster and "your agents" carry; the picture is served by the room's GET route. */
export async function setAgentAvatar(
  db: AdminDb,
  files: PictureStore,
  email: string,
  book: string,
  id: string,
  img: { type: string; body: ArrayBuffer } | null,
): Promise<{ ok: true; avatar: number | null } | { error: string; status: 404 | 413 | 415 }> {
  const a = await agentIn(db, email, book, id);
  if (!a) return notYours;
  let avatar: number | null = null;
  if (img) {
    const bad = avatarProblem(img);
    if (bad) return bad;
    avatar = await putAvatar(files, agentAvatarKey(id), img);
  } else await files.delete(agentAvatarKey(id));
  await db.prepare(`UPDATE room_agents SET avatar = ? WHERE id = ?`).bind(avatar, a.row_id).run();
  return { ok: true, avatar };
}
