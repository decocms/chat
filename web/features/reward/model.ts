// The inbox-zero reward (InboxZeroReward): the threads you closed today, who they unblocked and your streak of days at
// zero. The server keeps no time of completion, so this browser keeps the day's log itself, per person (localStorage):
// AppShell records each thread of your Inbox (the state module's thread rows, shared/state/select.ts threadRows) that
// was open and is done or dismissed now, wherever you closed it (the Inbox, its room, another device). The streak is
// the days this browser showed you the reward.
import type { Facts } from "../../../shared/state/types";
import { threadRows } from "../../../shared/state/select";

/** Someone you unblocked: a person (email) or an agent (its name and kind, for AgentMark). */
export type Unblocked =
  | { kind: "person"; email: string; name: string }
  | { kind: "agent"; name: string; via: string | null };
/** One thread you closed today (`${room}/${thread}`), and who was waiting in it. */
export type Closed = { key: string; room: string; who: Unblocked[] };
export type RewardLog = {
  /** The local day of `closed` (YYYY-MM-DD). */
  day: string;
  closed: Closed[];
  /** The days this browser showed you the reward, oldest first (at most 400). */
  zero: string[];
};

/** The local day of a time: "today" is the person's day, not UTC's. */
export function localDay(now: number) {
  const d = new Date(now);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
const previousDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return localDay(new Date(y!, m! - 1, d! - 1, 12).getTime());
};

export const emptyLog = (day: string): RewardLog => ({
  day,
  closed: [],
  zero: [],
});
/** The log as of `day`: yesterday's closed threads are gone, the streak's days stay. */
export const logOn = (log: RewardLog, day: string): RewardLog =>
  log.day === day ? log : { ...log, day, closed: [] };
/** Add what was closed (each key once). */
export function withClosed(
  log: RewardLog,
  day: string,
  items: readonly Closed[],
): RewardLog {
  const now = logOn(log, day);
  const known = new Set(now.closed.map((item) => item.key));
  const fresh = items.filter(
    (item) => !known.has(item.key) && (known.add(item.key), true),
  );
  return fresh.length ? { ...now, closed: [...now.closed, ...fresh] } : now;
}
/** Mark the day as a day at zero. */
export function withZero(log: RewardLog, day: string): RewardLog {
  const now = logOn(log, day);
  return now.zero.includes(day)
    ? now
    : { ...now, zero: [...now.zero, day].slice(-400) };
}
/** Days at zero in a row, up to today (0 when today is not one). */
export function streak(zero: readonly string[], today: string) {
  const days = new Set(zero);
  let n = 0;
  for (let day = today; days.has(day); day = previousDay(day)) n++;
  return n;
}

/** What the reward shows: the threads closed today (in one room, or all) and who they unblocked. */
export function rewardSummary(log: RewardLog, day: string, room?: string) {
  const items = logOn(log, day).closed.filter(
    (item) => !room || item.room === room,
  );
  const who = new Map<string, Unblocked>();
  for (const item of items)
    for (const one of item.who)
      who.set(one.kind === "person" ? `p:${one.email}` : `a:${one.name}`, one);
  return { threads: items.length, who: [...who.values()] };
}
export type RewardSummary = ReturnType<typeof rewardSummary>;
/** The reward replaces an empty list only when you emptied it today: an already-empty list gets nothing. */
export const rewardShows = (openForYou: number, closedToday: number) =>
  openForYou === 0 && closedToday > 0;

type Head = {
  creator: string | null;
  creator_agent: { via: string | null } | null;
  last: {
    author: string;
    author_name: string | null;
    kind: string | null;
    name: string | null;
    via: string | null;
  } | null;
};
/** Who a thread you closed unblocked: who opened it and who wrote last, not you. An agent's line (kind "agent", or
 *  `ai`, @vibe) is the agent, not its owner. `nameOf`: a person's name when the app knows it. */
export function threadWho(
  head: Head,
  me: string,
  nameOf?: (email: string) => string | null | undefined,
): Unblocked[] {
  const who = new Map<string, Unblocked>();
  const person = (email: string | null, name?: string | null) => {
    if (email && email !== me && email !== "ai" && !who.has(`p:${email}`))
      who.set(`p:${email}`, {
        kind: "person",
        email,
        name: name || nameOf?.(email) || email.split("@")[0] || email,
      });
  };
  const agent = (name: string, via: string | null) => {
    if (!who.has(`a:${name}`))
      who.set(`a:${name}`, { kind: "agent", name, via });
  };
  if (head.creator_agent) agent("agent", head.creator_agent.via);
  else person(head.creator);
  const last = head.last;
  if (last?.author === "ai") agent("vibe", null);
  else if (last?.kind === "agent") agent(last.name || "agent", last.via);
  else if (last) person(last.author, last.author_name);
  return [...who.values()];
}

/** The Inbox's open threads now, as what you can close: `${room}/${thread}` → who is in it. */
export function openThreads(
  facts: Facts,
  me: string,
  nameOf?: (email: string) => string | null | undefined,
): Map<string, Closed> {
  return new Map(
    threadRows(facts, "threads").map((row) => [
      row.key,
      {
        key: row.key,
        room: row.head.book_id,
        who: threadWho(row.head, me, nameOf),
      },
    ]),
  );
}
/** The threads that were open (`before`) and are done or dismissed now: you closed them. A thread that the state no
 *  longer has (another account, a room you left) is not one. */
export function closedSince(
  before: ReadonlyMap<string, Closed>,
  facts: Facts,
): Closed[] {
  return [...before.values()].filter((item) => {
    const now = facts.conversations.get(item.key);
    return !!now && (now.done || now.dismissed);
  });
}

const KEY = (me: string) => `vb:reward:${me}`;
/** This person's log in this browser (localStorage; none or broken = an empty log). */
export function loadLog(
  me: string,
  day: string,
  storage: Pick<Storage, "getItem"> | null = globalThis.localStorage ?? null,
): RewardLog {
  try {
    const raw = storage?.getItem(KEY(me));
    const log = raw ? (JSON.parse(raw) as Partial<RewardLog>) : null;
    if (
      log &&
      typeof log.day === "string" &&
      Array.isArray(log.closed) &&
      Array.isArray(log.zero)
    )
      return logOn({ day: log.day, closed: log.closed, zero: log.zero }, day);
  } catch {
    /* Disabled or full storage: start empty. */
  }
  return emptyLog(day);
}
export function saveLog(
  me: string,
  log: RewardLog,
  storage: Pick<Storage, "setItem"> | null = globalThis.localStorage ?? null,
) {
  try {
    storage?.setItem(KEY(me), JSON.stringify(log));
  } catch {
    /* Disabled or full storage: the reward lasts this page. */
  }
}
// The views that show a reward redraw when the log changes in this page (AppShell records, the lists show).
const listeners = new Set<() => void>();
/** Read, change and write the log in one step. */
export function updateLog(
  me: string,
  day: string,
  change: (log: RewardLog) => RewardLog,
) {
  const before = loadLog(me, day);
  const next = change(before);
  if (next === before) return before;
  saveLog(me, next);
  listeners.forEach((listener) => listener());
  return next;
}
export function onLogChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
