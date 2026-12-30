// The one limit on agents that talk with no person (Gimenes, Dec 2026): it stops an infinite loop and lets a long
// autonomous job go on. When a thread has LOOP_MESSAGES agent messages in LOOP_WINDOW_MS, from two or more agents, with
// nothing from a person in between, an agent's message there wakes no agent. Posts are never refused, and the thread
// frees itself as time passes. Who asks: the poke of a new message (Book.pokeMessage), the router (src/router-rule.ts
// rule, src/router.ts gate), and the listens that the router does not decide (Book.roleWake, Book.loopedSince).
import { WEBHOOK_KIND } from "../shared/webhookBot";
import { PUBLIC_SQL } from "./privateAsk";

export const LOOP_MESSAGES = 20;
export const LOOP_WINDOW_MS = 10 * 60_000;
/** One agent alone can post at most 30 a minute (AGENT_LIMIT): the most rows that one read takes. */
const READ_MAX = 300;

/** Runs one query and gives its rows (the Book's `sql.exec(…).toArray()`). */
export type Rows = <T extends Record<string, SqlStorageValue>>(
  sql: string,
  ...binds: SqlStorageValue[]
) => T[];
type Line = {
  author: string;
  kind: string | null;
  agent_kind: string | null;
  agent_id: string | null;
  agent_name: string | null;
};

/** The thread's messages of the window up to one message, newest first (messages_thread_ts index). Not @vibe's, a
 *  webhook's, a deleted or a private one (src/privateAsk.ts): they neither count nor end the run. */
export const AGENT_LOOP_SQL = `SELECT author, kind, agent_kind, agent_id, agent_name FROM messages WHERE thread = ? AND ts > ? AND id <= ? AND deleted IS NULL AND ${PUBLIC_SQL()} AND author != 'ai' AND coalesce(agent_kind, '') != '${WEBHOOK_KIND}' ORDER BY ts DESC, id DESC LIMIT ${READ_MAX}`;

/** Is `m` an agent's message in a loop, so it wakes no agent? It counts `m` itself. The window ends at the message's
 *  own time, so every reader gets the same answer, now or later. */
export function agentLoop(
  rows: Rows,
  m: {
    id: number;
    thread: string;
    author: string;
    kind?: string | null;
    agent_kind?: string | null;
    ts: number;
  },
): boolean {
  if (m.kind !== "agent" || m.agent_kind === WEBHOOK_KIND) return false;
  let n = 0;
  // Each person's agents by id. A line with no agent on it (an upload's message) is never one more agent of its person.
  const agents = new Map<string, Set<string>>();
  for (const x of rows<Line>(
    AGENT_LOOP_SQL,
    m.thread,
    m.ts - LOOP_WINDOW_MS,
    m.id,
  )) {
    if (x.kind !== "agent") break; // a person's: a text, a file, a poll or a click on an agent's choices (a reply)
    n++;
    const mine = agents.get(x.author) ?? new Set();
    const who = x.agent_id ?? x.agent_name ?? x.agent_kind;
    if (who) mine.add(who);
    agents.set(x.author, mine);
  }
  const distinct = [...agents.values()].reduce(
    (sum, s) => sum + Math.max(1, s.size),
    0,
  );
  return n >= LOOP_MESSAGES && distinct >= 2;
}
