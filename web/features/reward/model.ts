// The inbox-zero reward (InboxZeroReward): what you closed today, who you unblocked and your streak of days at zero.
// The server keeps no time of completion, so this browser keeps the day's log itself, per person (localStorage): it
// records what it saw leave your "Pra você" (a room's sidebar) and your Inbox while it was open. Another device's
// work shows only when this browser saw it leave. The streak is the days this browser saw you at zero.

/** Someone you unblocked: a person (email) or an agent (its name and kind, for AgentMark). */
export type Unblocked =
  | { kind: "person"; email: string; name: string }
  | { kind: "agent"; name: string; via: string | null };
/** One thing you closed today: a thread, a task or an ask (a wait on you), in a room. */
export type Closed = {
  key: string;
  room: string;
  kind: "thread" | "task" | "ask";
  who: Unblocked[];
};
export type RewardLog = {
  /** The local day of `closed` (YYYY-MM-DD). */
  day: string;
  closed: Closed[];
  /** The days this browser showed you at zero, oldest first (at most 400). */
  zero: string[];
  /** The day the Inbox showed its large reward (once a day). */
  large: string | null;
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
  large: null,
});
/** The log as of `day`: yesterday's closed items are gone, the streak's days stay. */
export function logOn(log: RewardLog, day: string): RewardLog {
  return log.day === day ? log : { ...log, day, closed: [] };
}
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

/** What the reward shows: the threads, tasks and asks closed (in one room, or all) and who they unblocked. */
export function rewardSummary(log: RewardLog, day: string, room?: string) {
  const items = logOn(log, day).closed.filter(
    (item) => !room || item.room === room,
  );
  const who = new Map<string, Unblocked>();
  for (const item of items)
    for (const one of item.who)
      who.set(one.kind === "person" ? `p:${one.email}` : `a:${one.name}`, one);
  return {
    threads: items.filter((item) => item.kind === "thread").length,
    tasks: items.filter((item) => item.kind === "task").length,
    asks: items.filter((item) => item.kind === "ask").length,
    who: [...who.values()],
  };
}
/** A room's "Pra você" shows the reward only when it is empty now and you closed at least one of its threads today:
 *  an already-empty list gets nothing. */
export const roomRewardShows = (openForYou: number, threadsToday: number) =>
  openForYou === 0 && threadsToday > 0;
/** The Inbox shows it when it is at zero and you closed something today (any room). */
export const inboxRewardShows = (zero: boolean, closedToday: number) =>
  zero && closedToday > 0;

/** The threads that left "Pra você" because they are done: they were open for you before, and are done now. */
export function doneSince(
  before: ReadonlySet<string>,
  rows: readonly { epic: { id: string }; done: boolean }[],
): string[] {
  return rows
    .filter((row) => row.done && before.has(row.epic.id))
    .map((row) => row.epic.id);
}

/** The Inbox's items that left it since the last read: each is something you closed (a reply, ✓, done). */
export function leftInbox<T extends { key: string }>(
  before: readonly T[],
  now: readonly T[],
): T[] {
  const still = new Set(now.map((item) => item.key));
  return before.filter((item) => !still.has(item.key));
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
      return logOn(
        {
          day: log.day,
          closed: log.closed,
          zero: log.zero,
          large: log.large ?? null,
        },
        day,
      );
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
/** Read, change and write the log in one step. */
export function updateLog(
  me: string,
  day: string,
  change: (log: RewardLog) => RewardLog,
) {
  const next = change(loadLog(me, day));
  saveLog(me, next);
  notify();
  return next;
}
// The views that show a reward redraw when the log changes in this page (the sidebar records, the Inbox shows).
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
export function onLogChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

type Line = {
  author: string;
  kind?: string | null;
  agent_name?: string | null;
  agent_kind?: string | null;
  via?: string | null;
  deleted?: boolean | number | null;
};
/** Who a thread you closed unblocked: the people and agents who wrote in it, not you (and not your own agent's lines
 *  as you). @vibe is the agent "vibe". */
export function threadWho(
  lines: readonly Line[],
  me: string,
  name: (email: string) => string,
): Unblocked[] {
  const who = new Map<string, Unblocked>();
  for (const line of lines) {
    if (line.deleted) continue;
    if (line.kind === "agent" || line.author === "ai") {
      const agent = line.author === "ai" ? "vibe" : line.agent_name || "agent";
      if (!who.has(`a:${agent}`))
        who.set(`a:${agent}`, {
          kind: "agent",
          name: agent,
          via:
            line.author === "ai" ? null : line.agent_kind || line.via || null,
        });
    } else if (
      line.author &&
      line.author !== me &&
      !who.has(`p:${line.author}`)
    )
      who.set(`p:${line.author}`, {
        kind: "person",
        email: line.author,
        name: name(line.author),
      });
  }
  return [...who.values()];
}

type Wait = {
  book_id: string;
  ref: string;
  thread: string;
  author: string;
  author_name?: string | null;
  via?: string | null;
};
const waitWho = (
  wait: Pick<Wait, "author" | "author_name" | "via" | "ref">,
  me: string,
): Unblocked[] =>
  wait.author === "ai"
    ? [{ kind: "agent", name: "vibe", via: null }]
    : /^[ab]/.test(wait.ref)
      ? [
          {
            kind: "agent",
            name: wait.author_name || "Claude",
            via: wait.via ?? null,
          },
        ]
      : wait.author && wait.author !== me
        ? [
            {
              kind: "person",
              email: wait.author,
              name: wait.author_name || wait.author,
            },
          ]
        : [];
/** The Inbox's items as things you can close (leftInbox): an open thread of yours (e), a task (yours, or one in
 *  review), an ask (a question, an @, your Claude's question, an answer). Unread news (u) is not one. */
export function inboxItems(
  data: {
    waits: readonly Wait[];
    mentions: readonly {
      book_id: string;
      msg_id: number;
      author: string;
      author_name?: string | null;
    }[];
    tasks: readonly { book_id: string; task_id: string }[];
    threads?: readonly Wait[];
  },
  me: string,
): Closed[] {
  const out = new Map<string, Closed>();
  for (const wait of [...data.waits, ...(data.threads ?? [])]) {
    const kind = wait.ref[0];
    if (kind === "e")
      out.set(`${wait.book_id}/${wait.ref.slice(1)}`, {
        key: `${wait.book_id}/${wait.ref.slice(1)}`,
        room: wait.book_id,
        kind: "thread",
        who: waitWho(wait, me).filter((one) => one.kind === "agent"),
      });
    else if (kind === "t")
      out.set(`${wait.book_id}/${wait.ref}`, {
        key: `${wait.book_id}/${wait.ref}`,
        room: wait.book_id,
        kind: "task",
        who: waitWho(wait, me),
      });
    else if (kind && "mabr".includes(kind))
      out.set(`${wait.book_id}/${wait.ref}`, {
        key: `${wait.book_id}/${wait.ref}`,
        room: wait.book_id,
        kind: "ask",
        who: waitWho(wait, me),
      });
  }
  for (const m of data.mentions)
    out.set(`${m.book_id}/d${m.msg_id}`, {
      key: `${m.book_id}/d${m.msg_id}`,
      room: m.book_id,
      kind: "ask",
      who: waitWho({ ...m, ref: "m", via: null }, me),
    });
  for (const task of data.tasks)
    if (!out.has(`${task.book_id}/t${task.task_id}`))
      out.set(`${task.book_id}/t${task.task_id}`, {
        key: `${task.book_id}/t${task.task_id}`,
        room: task.book_id,
        kind: "task",
        who: [],
      });
  return [...out.values()];
}
