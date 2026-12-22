// How many agent posts in a row a thread ends with, read from the room's own storage: the router's loop limit
// (src/router-rule.ts AGENT_RUN) and the room's pause (Book.agentStreak). Both read a few rows first, and up to the
// limit only when all of those are agents' (almost never). No query returns a message's text.
import { WEBHOOK_KIND } from "../shared/webhookBot";
import { PUBLIC_SQL } from "./privateAsk";
import { AGENT_RUN, agentsBefore } from "./router-rule";

/** Runs one query and gives its rows (the Book's `sql.exec(…).toArray()`). */
export type Rows = <T extends Record<string, SqlStorageValue>>(
  sql: string,
  ...binds: SqlStorageValue[]
) => T[];

/** Agents can't talk among themselves forever: after this many messages in a row with no human, the thread pauses
 *  (Gimenes, Dec 2026: 100, high but still a limit). */
export const AGENT_STREAK_MAX = 100;
/** The first read of agentStreak: most threads have a person's message in it. */
const STREAK_FIRST = 6;

/** The messages that both limits read: a text, a poll, or a file that is not an agent's (a person's file with no text
 *  ends the run). An agent's file with no text is left out: routerInput's `before` has only texts, so a run that ends
 *  inside it is never longer than it shows. Not a deleted message, and not a private one (src/privateAsk.ts). */
const COUNTED_SQL = `deleted IS NULL AND (coalesce(text, '') != '' OR poll IS NOT NULL OR (files IS NOT NULL AND kind IS NOT 'agent')) AND ${PUBLIC_SQL()}`;
/** The messages that end before `id` in the thread, newest first (messages_thread index). */
export const AGENT_RUN_SQL = `SELECT kind FROM messages WHERE thread = ? AND id < ? AND ${COUNTED_SQL} ORDER BY id DESC LIMIT ?`;
export const AGENT_STREAK_SQL = `SELECT author, kind FROM messages WHERE thread = ? AND ${COUNTED_SQL} AND coalesce(agent_kind, '') != ? ORDER BY id DESC LIMIT ?`;

/** The agent posts right before message `id`, back to the last message that is not an agent's, at most AGENT_RUN - 1
 *  (all that the rule needs). `before`: the newest of them, that the caller already has. */
export function agentRun(
  rows: Rows,
  thread: string,
  id: number,
  before: readonly { kind: string | null }[],
) {
  const run = agentsBefore(before);
  if (!before.length || run < before.length) return run;
  return agentsBefore(
    rows<{ kind: string | null }>(AGENT_RUN_SQL, thread, id, AGENT_RUN - 1),
  );
}

/** Agents talking to each other with no human: the run of agent/@vibe messages since a person's message, however
 *  long it took (at most AGENT_STREAK_MAX), counted only when at least two people's agents take part, else 0. */
export function agentStreak(rows: Rows, thread: string) {
  let n = 0;
  const authors = new Set<string>();
  for (const limit of [STREAK_FIRST, AGENT_STREAK_MAX]) {
    n = 0;
    authors.clear();
    for (const m of rows<{ author: string; kind: string | null }>(
      AGENT_STREAK_SQL,
      thread,
      WEBHOOK_KIND,
      limit,
    )) {
      if (m.kind !== "agent" && m.author !== "ai") break;
      if (m.kind === "agent") authors.add(m.author);
      n++;
    }
    if (n < limit) break; // the run ended inside this read
  }
  return authors.size >= 2 ? n : 0;
}
