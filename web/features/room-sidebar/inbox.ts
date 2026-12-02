// The room sidebar as an in-room inbox (flag sidebarInbox, src/flags.ts): one row per thread (thread = epic), with the
// chips "Pra você" / "Todas" / "Done". Pure: it reads the room the app already has (epics, loaded messages, receipts,
// unread ids) and the waits on you (with the optimistic overlay), nothing from the server of its own.
import type { Epic, EpicStatus, Message, Room } from "../../../shared/room";
import { epicStatus } from "./model";

export type InboxFilter = "you" | "all" | "done";
export type InboxSignal =
  | { kind: "need" }
  | { kind: "mention" }
  | { kind: "unread"; n: number }
  /** Only an agent wrote since you read (a DM). */
  | { kind: "dot" }
  | null;
export type InboxRow = {
  epic: Epic;
  status: Exclude<EpicStatus, "dismissed">;
  done: boolean;
  /** Why it is "for you": I wrote, I was mentioned, my agent wrote or reacted, my agent waits on me. */
  forYou: boolean;
  need: boolean;
  mentioned: boolean;
  unread: number;
  last: Pick<
    Message,
    "author" | "text" | "kind" | "agent_name" | "via" | "agent_kind"
  > | null;
  /** Who made the thread (the row's avatar, stable): its first message's author, an agent when an agent posted it. */
  creator: {
    author: string | null;
    agent: Pick<Message, "agent_kind" | "via"> | null;
  };
  /** Last interaction: the thread's last message, else its `last`, else when it was made. */
  at: number;
  progress: { done: number; total: number; width: number };
  signal: InboxSignal;
  /** Messages the thread has that the app has not loaded (0 when one is loaded): the preview says how many. */
  unloaded: number;
  /** Why it is for you (empty: it isn't), in this order. */
  why: InboxReason[];
};
export type InboxReason = "need" | "mentioned" | "wrote" | "agent";
type RoomPart = Pick<Room, "me" | "epics" | "messages"> &
  Partial<
    Pick<
      Room,
      "unread" | "receipts" | "handles" | "origins" | "counts" | "at" | "rev"
    >
  >;
/** The room's threads are not here yet (a room shown before its first state): the list is a skeleton, never empty. */
export const inboxLoading = (room: RoomPart) =>
  !room.epics.length &&
  !room.messages.length &&
  room.at == null &&
  room.rev == null;

const MENTION = /(?:^|[\s(])@([\p{L}\p{N}._-]+)/gu;
/** Does this text @mention me (my @handle, or my email's local part)? */
export function mentionsMe(text: string, me: string, handle?: string) {
  const names = new Set(
    [handle, me.split("@")[0]].filter(Boolean).map((x) => x!.toLowerCase()),
  );
  for (const match of text.matchAll(MENTION))
    if (names.has(match[1]!.toLowerCase())) return true;
  return false;
}
const isAgent = (message: Pick<Message, "kind" | "author">) =>
  message.kind === "agent" || message.author === "ai";
/** I wrote it (a person's message), or my agent did. */
export const mine = (message: Pick<Message, "kind" | "author">, me: string) =>
  message.author === me && !isAgent(message);
export const myAgents = (
  message: Pick<Message, "kind" | "author">,
  me: string,
) => message.author === me && isAgent(message);

/** Tasks done / total; no tasks = the bar is full. */
export function inboxProgress(epic: Pick<Epic, "tasks">) {
  const total = epic.tasks.length;
  const done = epic.tasks.filter(
    (task) => task.done || task.status === "done",
  ).length;
  return { done, total, width: total ? done / total : 1 };
}
/** One signal at the end of the row: needs you > @ > unread. A done thread shows none. */
export function inboxSignal(row: {
  done: boolean;
  need: boolean;
  mentioned: boolean;
  unread: number;
}): InboxSignal {
  if (row.done) return null;
  if (row.need) return { kind: "need" };
  if (row.mentioned) return { kind: "mention" };
  if (row.unread > 0) return { kind: "unread", n: row.unread };
  return null;
}
/** The For-you rule. Done threads are only in Done. */
export function forYou(row: {
  done: boolean;
  wrote: boolean;
  mentioned: boolean;
  agentWrote: boolean;
  need: boolean;
}) {
  return (
    !row.done && (row.wrote || row.mentioned || row.agentWrote || row.need)
  );
}
/** Needs me (and not done) pinned on top, then the latest interaction first. */
export function inboxOrder(
  a: Pick<InboxRow, "need" | "done" | "at">,
  b: Pick<InboxRow, "need" | "done" | "at">,
) {
  const pin = (row: Pick<InboxRow, "need" | "done">) =>
    row.need && !row.done ? 1 : 0;
  return pin(b) - pin(a) || b.at - a.at;
}

/** Every thread's row. `waiting(id)` = something waits on me there (the waits store with its optimistic overlay). */
export function inboxRows(
  room: RoomPart,
  waiting: (thread: string) => boolean,
): InboxRow[] {
  const me = room.me,
    handle = room.handles?.[me];
  const read =
    room.receipts?.find((r) => r.email === me && r.person && !r.agent)?.read ??
    room.receipts?.find((r) => r.email === me && !r.agent)?.read ??
    0;
  const unreadIds = new Set(room.unread ?? []);
  const byThread = new Map<string, Message[]>();
  for (const message of room.messages) {
    const list = byThread.get(message.thread);
    if (list) list.push(message);
    else byThread.set(message.thread, [message]);
  }
  const byId = new Map(room.messages.map((m) => [m.id, m]));
  return room.epics.map((epic) => {
    const messages = (byThread.get(epic.id) ?? []).filter((m) => !m.deleted);
    let wrote = false,
      agentWrote = false,
      mentioned = false,
      unread = 0;
    for (const message of messages) {
      if (mine(message, me)) wrote = true;
      else if (myAgents(message, me)) agentWrote = true;
      else if (mentionsMe(message.text, me, handle)) mentioned = true;
      if (
        Object.values(message.reactions ?? {}).some((who) =>
          who.includes(`${me}#agent`),
        )
      )
        agentWrote = true;
      if (message.author !== me && message.id > read && unreadIds.has(epic.id))
        unread++;
    }
    if (!unread && unreadIds.has(epic.id)) unread = 1;
    const status = epicStatus(epic) as InboxRow["status"];
    const done = !!epic.done || status === "done";
    const need = waiting(epic.id);
    // A mention I already read no longer shows its @ (it stays "for you").
    const mentionedNow = mentioned && unreadIds.has(epic.id);
    const last = messages[messages.length - 1] ?? null;
    const origin =
      epic.from_msg == null
        ? undefined
        : (byId.get(epic.from_msg) ??
          room.origins?.find((m) => m.id === epic.from_msg));
    const first = origin ?? messages[0];
    const creator = {
      author: epic.owner ?? first?.author ?? null,
      agent: first && isAgent(first) ? first : null,
    };
    const row = {
      epic,
      status,
      done,
      need,
      mentioned: mentionedNow,
      unread,
      last,
      creator,
      at: last?.ts ?? epic.last ?? epic.created ?? 0,
      progress: inboxProgress(epic),
      forYou: forYou({ done, wrote, mentioned, agentWrote, need }),
      why: (
        [
          need && "need",
          mentioned && "mentioned",
          wrote && "wrote",
          agentWrote && "agent",
        ] as const
      ).filter((x): x is InboxReason => !!x),
    };
    return {
      ...row,
      signal: inboxSignal(row),
      // Its messages are not loaded (a done thread, or one the room open did not send): the row shows what the epic
      // has and how many replies, never a skeleton that waits for a fetch that may never come.
      unloaded: last ? 0 : (room.counts?.[epic.id] ?? 0),
    };
  });
}
export function inboxView(rows: InboxRow[], filter: InboxFilter) {
  const counts = {
    you: rows.filter((row) => row.forYou).length,
    all: rows.length,
    done: rows.filter((row) => row.done).length,
  };
  const pass = (row: InboxRow) =>
    filter === "all" ? true : filter === "done" ? row.done : row.forYou;
  return { counts, rows: rows.filter(pass).sort(inboxOrder) };
}

/** A short "when" for a row: agora, 5 min, 3 h, ontem, 4 d. */
export function shortAgo(ts: number, now: number, en = false) {
  const ms = ts < 1e12 ? ts * 1000 : ts;
  const min = Math.max(0, Math.round((now - ms) / 60000));
  if (min < 1) return en ? "now" : "agora";
  if (min < 60) return `${min} min`;
  if (min < 1440) return `${Math.round(min / 60)} h`;
  if (min < 2880) return en ? "yesterday" : "ontem";
  return `${Math.round(min / 1440)} d`;
}
/** A DM's row (DmNav with sidebarInbox): who wrote last and its one signal, from the room's summary in /api/me. */
export function dmInbox(
  room: {
    last_by?: string | null;
    last_by_name?: string | null;
    last_text?: string | null;
    last_agent?: number | null;
    last_agent_name?: string | null;
  },
  me: string,
  _peerName: string,
  waits: readonly { ref: string }[],
  unread: number | "dot" | null,
) {
  const text = room.last_text ?? "";
  const by = room.last_by ?? "";
  const who: InboxPreviewWho = !text
    ? null
    : room.last_agent
      ? { kind: "agent", name: room.last_agent_name || "agent" }
      : by === "ai"
        ? { kind: "agent", name: "vibe" }
        : by === me
          ? { kind: "you" }
          : // A DM's other person is implied: their line is the text alone.
            null;
  const signal: InboxSignal = waits.some((wait) => wait.ref.startsWith("m"))
    ? { kind: "mention" }
    : waits.length
      ? { kind: "need" }
      : unread === "dot"
        ? { kind: "dot" }
        : unread
          ? { kind: "unread", n: unread }
          : null;
  return { preview: text ? { text, who } : null, signal };
}
export type InboxPreviewWho =
  | { kind: "you" }
  | { kind: "agent"; name: string; via?: string | null }
  | { kind: "person"; name: string }
  | null;

/** The list as drawn while rows leave: the current rows, with each leaving row kept at the place it had. */
export function withLeaving<T extends { epic: { id: string } }>(
  rows: readonly T[],
  leaving: ReadonlyMap<string, { row: T; index: number }>,
) {
  const out = rows.filter((row) => !leaving.has(row.epic.id));
  for (const { row, index } of [...leaving.values()].sort(
    (a, b) => a.index - b.index,
  ))
    out.splice(Math.min(index, out.length), 0, row);
  return out;
}
/** What changed between two draws of the same filter: the ids that came in and the ones that went out. */
export function inboxDiff(before: readonly string[], after: readonly string[]) {
  const was = new Set(before),
    now = new Set(after);
  return {
    entered: after.filter((id) => !was.has(id)),
    left: before.filter((id) => !now.has(id)),
  };
}

/** "For you" is worked out from the messages the app has loaded, and opening a thread can load or drop other threads'
 *  messages: a thread that was for you stays for you in this room (until it is done), so selecting a row never makes
 *  others leave and come back. `kept` holds the ids seen as for you; it is updated in place. */
export function keepForYou<
  T extends { epic: { id: string }; forYou: boolean; done: boolean },
>(rows: readonly T[], kept: Set<string>): T[] {
  return rows.map((row) => {
    if (row.done) {
      kept.delete(row.epic.id);
      return row;
    }
    if (row.forYou) {
      kept.add(row.epic.id);
      return row;
    }
    return kept.has(row.epic.id) ? { ...row, forYou: true } : row;
  });
}

export type WaitKind = "question" | "review" | "agent" | "thread" | "answer";
/** What a wait on you is, from its ref (MeWait.ref): m an ask, t a task in review, a/b your agent waiting, e your open
 *  thread, r an answer to your ask. Each kind once. */
export function waitKinds(waits: readonly { ref: string }[]): WaitKind[] {
  const kind: Record<string, WaitKind> = {
    m: "question",
    t: "review",
    a: "agent",
    b: "agent",
    e: "thread",
    r: "answer",
  };
  return [
    ...new Set(waits.map((w) => kind[w.ref[0] ?? ""]).filter((k) => !!k)),
  ] as WaitKind[];
}
/** The thread's next open task: the first not done, in its order. */
export const nextTask = (epic: Pick<Epic, "tasks">) =>
  epic.tasks.find((task) => !task.done && task.status !== "done") ?? null;

/** The chips shown (v7): "Pra você" and "Done" only when they have threads, "Todas" always. A chip that went away
 *  hands its place to "Pra você", then "Todas". */
export function inboxChips(
  counts: { you: number; all: number; done: number },
  selected: InboxFilter,
): { chips: InboxFilter[]; selected: InboxFilter } {
  const chips: InboxFilter[] = [
    ...(counts.you ? (["you"] as const) : []),
    "all",
    ...(counts.done ? (["done"] as const) : []),
  ];
  return {
    chips,
    selected: chips.includes(selected)
      ? selected
      : chips.includes("you")
        ? "you"
        : "all",
  };
}
/** The search's words in a line, marked (accents and case ignored, like roomSearch's matchesQuery). */
export function markParts(value: string, query: string) {
  const fold = (s: string) =>
    s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const words = fold(query)
    .split(/\s+/)
    .filter((w) => w.length > 1);
  if (!words.length) return [{ text: value, hit: false }];
  // Fold keeps one char per char only when no accent: map folded positions back through the per-char fold.
  const folded = [...value].map((c) => fold(c));
  const flat = folded.join("");
  const hit = new Array<boolean>(flat.length).fill(false);
  for (const word of words)
    for (let i = flat.indexOf(word); i >= 0; i = flat.indexOf(word, i + 1))
      hit.fill(true, i, i + word.length);
  const parts: { text: string; hit: boolean }[] = [];
  let at = 0;
  [...value].forEach((char, index) => {
    const on = folded[index]!.length > 0 && hit[at]!;
    at += folded[index]!.length;
    const last = parts[parts.length - 1];
    if (last && last.hit === on) last.text += char;
    else parts.push({ text: char, hit: on });
  });
  return parts;
}
