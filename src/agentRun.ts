// The one limit on agents that talk with no person (Gimenes, Dec 2026): it stops an infinite loop and lets a long
// autonomous job go on. When a thread has LOOP_MESSAGES agent messages in LOOP_WINDOW_MS, from two or more agents, with
// nothing from a person in between, an agent's message there wakes no agent. Posts are never refused, and the thread
// frees itself as time passes. Who asks: the poke of a new message (Book.pokeMessage), the router (src/router-rule.ts
// rule, src/router.ts gate), and the listens that the router does not decide (Book.roleWake, Book.loopedSince).
// One exception (Gui, Jan 2027): a thread with an open debate ("Liberar conversa", docs/architecture.md "Agent debate").
// There the debate's own limits apply instead, until it ends; then this rule is back.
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
  /** The thread's debate (Book.debateOf), if it has one. */
  debate?: Debate | null,
): boolean {
  if (m.kind !== "agent" || m.agent_kind === WEBHOOK_KIND) return false;
  if (debate && debateCovers(rows, debate, m)) return false;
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

// ---- "Liberar conversa" (Gui, Jan 2027): a person opens a debate of agents on a thread, with a goal and limits in
// messages and minutes. It is stored on the thread (epics.debate, JSON). Pure here, so the test runs it on SQLite. ----

export const DEBATE_MESSAGES = 40;
export const DEBATE_MINUTES = 30;
/** The most that one debate can ask for: a cap on what the loop rule gives up. */
export const DEBATE_MAX_MESSAGES = 200;
export const DEBATE_MAX_MINUTES = 240;
export const DEBATE_GOAL_MAX = 500;
/** Why a debate ended: every participant agreed, the judge ended it, a limit, or someone pressed Stop. */
export type DebateEnd = "agreed" | "judge" | "messages" | "minutes" | "stop";
export type Debate = {
  goal: string;
  /** The participants, by agent (`a_` id). */
  agents: string[];
  /** The agent that can end it (`a_` id), or null. */
  judge: string | null;
  /** The limits: agent messages, and minutes from `at`. */
  messages: number;
  minutes: number;
  /** Who opened it (an email), and when. */
  by: string;
  at: number;
  /** The thread's newest message id when it opened: only later messages count. */
  from: number;
  /** The participants that agreed the goal is reached (`a_` ids). A post of theirs in the thread takes it back. */
  agreed: string[];
  /** Set when it ended: the newest message id then, so a message keeps its answer when it is read later. */
  end?: { why: DebateEnd; at: number; id: number; by?: string; note?: string };
  /** The agent that writes the conclusion into the thread's doc (`a_` id), and whether it did. */
  writer?: string;
  concluded?: boolean;
};

/** The debate's agent messages (as the loop rule counts them) after it opened, up to and with message `upTo`. */
export const DEBATE_USED_SQL = `SELECT count(*) AS n FROM messages WHERE thread = ? AND id > ? AND id <= ? AND kind = 'agent' AND deleted IS NULL AND ${PUBLIC_SQL()} AND coalesce(agent_kind, '') != '${WEBHOOK_KIND}'`;
export const debateUsed = (
  rows: Rows,
  thread: string,
  d: Debate,
  upTo: number,
): number =>
  Number(rows<{ n: number }>(DEBATE_USED_SQL, thread, d.from, upTo)[0]?.n ?? 0);
const deadline = (d: Debate) => d.at + d.minutes * 60_000;

/** Is message `m` inside the debate, so the loop rule does not apply to it? Only while the debate was open when it
 *  came (after `from`, not after its end), before the time limit, and while the agent messages, with `m`, are under
 *  the message limit: the message that reaches it is the last one and ends the debate (debateLimit). */
export function debateCovers(
  rows: Rows,
  d: Debate,
  m: { id: number; thread: string; ts: number },
): boolean {
  if (m.id <= d.from || (d.end && m.id > d.end.id)) return false;
  if (m.ts >= deadline(d)) return false;
  return debateUsed(rows, m.thread, d, m.id) < d.messages;
}

/** The limit that an open debate reached at `now`, with the messages up to `upTo`: null = none yet. */
export function debateLimit(
  rows: Rows,
  thread: string,
  d: Debate,
  now: number,
  upTo: number,
): "messages" | "minutes" | null {
  if (d.end) return null;
  if (debateUsed(rows, thread, d, upTo) >= d.messages) return "messages";
  return now >= deadline(d) ? "minutes" : null;
}

/** Every participant agreed. */
export const debateAgreed = (d: Debate) =>
  d.agents.length > 0 && d.agents.every((a) => d.agreed.includes(a));

/** A stored debate (epics.debate), or null when there is none or it does not read. */
export function parseDebate(stored: string | null | undefined): Debate | null {
  if (!stored) return null;
  try {
    const d = JSON.parse(stored) as Debate;
    return typeof d?.goal === "string" && Array.isArray(d.agents) ? d : null;
  } catch {
    return null;
  }
}

/** What happens to an open debate. `upTo`: the thread's newest message id now. */
export type DebateEvent =
  | { t: "post"; agent?: string | null }
  | { t: "agree"; agent: string }
  | { t: "judge"; agent: string; note?: string }
  | { t: "stop"; by: string }
  | { t: "tick" };

/** One step of a debate: the debate after `e`, and an error when `e` is not allowed. An end sets `end` and `writer`
 *  (the judge, else the agent that ended it when it takes part, else the first participant). */
export function debateStep(
  rows: Rows,
  thread: string,
  d: Debate,
  e: DebateEvent,
  now: number,
  upTo: number,
): { debate: Debate; error?: string } {
  if (d.end) return { debate: d, error: "the debate already ended" };
  const end = (
    base: Debate,
    why: DebateEnd,
    agent?: string | null,
    extra: { by?: string; note?: string } = {},
  ): { debate: Debate } => ({
    debate: {
      ...base,
      end: { why, at: now, id: upTo, ...extra },
      writer:
        base.judge ??
        (agent && base.agents.includes(agent) ? agent : base.agents[0]),
    },
  });
  switch (e.t) {
    case "agree": {
      if (!d.agents.includes(e.agent))
        return {
          debate: d,
          error: "only a participant of the debate can agree",
        };
      const next = { ...d, agreed: [...new Set([...d.agreed, e.agent])] };
      return debateAgreed(next)
        ? end(next, "agreed", e.agent)
        : { debate: next };
    }
    case "judge":
      if (e.agent !== d.judge)
        return { debate: d, error: "only the debate's judge can end it" };
      return end(d, "judge", e.agent, e.note ? { note: e.note } : {});
    case "stop":
      return end(d, "stop", null, { by: e.by });
    case "post": {
      // A participant that posts again is still debating: its agreement goes.
      const next =
        e.agent && d.agreed.includes(e.agent)
          ? { ...d, agreed: d.agreed.filter((a) => a !== e.agent) }
          : d;
      const limit = debateLimit(rows, thread, next, now, upTo);
      return limit ? end(next, limit, e.agent) : { debate: next };
    }
    case "tick": {
      const limit = debateLimit(rows, thread, d, now, upTo);
      return limit ? end(d, limit) : { debate: d };
    }
  }
}
