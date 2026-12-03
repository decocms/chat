// The names of a room as the collision checks read them (shared/refs/collide.ts, refs plan PR 3): its members with
// their @handle, and its agents (room_agents) with their name and human. Read from D1 when an agent is made or
// renamed, a handle changes or a person joins: never on a message's path.
import { roomClashes, type NamesRoom } from "../shared/refs";
import { LIVE_SEAT } from "./liveSeat";

type Stmt = { bind(...values: unknown[]): Stmt; all<T = unknown>(): Promise<{ results: T[] }> };
export type NamesDb = { prepare(sql: string): Stmt };

type PersonRow = { book_id: string; email: string; handle: string | null };
type AgentRow = { book_id: string; id: string; email: string; name: string };

const group = (people: PersonRow[], agents: AgentRow[]) => {
  const rooms = new Map<string, NamesRoom>();
  const room = (id: string) => rooms.get(id) ?? rooms.set(id, { people: [], agents: [] }).get(id)!;
  for (const p of people) room(p.book_id).people.push({ email: p.email, handle: p.handle });
  for (const a of agents) room(a.book_id).agents.push({ id: a.id, email: a.email, name: a.name });
  return rooms;
};

/** One room's names. */
export async function namesRoom(db: NamesDb, book: string): Promise<NamesRoom> {
  const [people, agents] = await Promise.all([
    db.prepare(`SELECT m.book_id, m.email, u.handle FROM members m LEFT JOIN users u ON u.email = m.email WHERE m.book_id = ?`).bind(book).all<PersonRow>(),
    db.prepare(`SELECT book_id, id, email, name FROM room_agents WHERE book_id = ? AND ${LIVE_SEAT()}`).bind(book).all<AgentRow>(),
  ]);
  return group(people.results, agents.results).get(book) ?? { people: [], agents: [] };
}

/** The names of every room `email` is a member of, by room id (check 3: a handle change). */
export async function namesRoomsOf(db: NamesDb, email: string): Promise<Map<string, NamesRoom>> {
  const mine = `SELECT book_id FROM members WHERE email = ?`;
  const [people, agents] = await Promise.all([
    db.prepare(`SELECT m.book_id, m.email, u.handle FROM members m LEFT JOIN users u ON u.email = m.email WHERE m.book_id IN (${mine})`).bind(email).all<PersonRow>(),
    db.prepare(`SELECT book_id, id, email, name FROM room_agents WHERE book_id IN (${mine}) AND ${LIVE_SEAT()}`).bind(email).all<AgentRow>(),
  ]);
  return group(people.results, agents.results);
}

/** The clashes a room has (a person joined: their @handle may be an agent's full form there). The person wins (their
 *  @handle is theirs); the agent's full form is ambiguous until it is renamed. Counted, never shown with names. */
export async function roomClashCount(db: NamesDb, book: string) {
  return roomClashes(await namesRoom(db, book)).length;
}
